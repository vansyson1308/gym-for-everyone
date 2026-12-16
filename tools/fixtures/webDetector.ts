/**
 * R12 part D (MS-7, report only): the web demo's detector (MediaPipe Tasks
 * Vision web, the app's pose_landmarker_full.task, CPU delegate, headless
 * Chromium in CI) on the replay clips of the core group and the negative
 * clips (the R11 `dark` set), clean and `dark`. The web run writes
 * `<exercise>/<clip>.mp-web.landmarks.json` and `.mp-web-deg-dark` plus
 * `light-<shard>.jsonl` (apps/web-demo/scripts/measure-clips.ts).
 *
 * Reference: the app's `mp-full` landmarks of the same clip bytes, from the
 * same workflow run's device-replay (`<ref>`: replay-fixtures); the committed
 * fixture when the run has none for a clip (clean only).
 *
 * Reports:
 * - deviation of mp-web from mp-full per clip: mean distance of the body
 *   joints both see (11–28, v ≥ 0.5), noise (degrade.ts clipNoise: std of
 *   the difference), frames where only one side sees a person, left/right
 *   swaps; p50 / p90 over clips;
 * - G1 on both detectors over the same clips (engine as eval:fixtures);
 * - frame brightness and key-joint visibility, clean vs dark, and the
 *   pre-check threshold LUMA_MIN by the rule written in docs/DESIGN.md §4
 *   before the numbers (lumaThreshold).
 *
 *   yarn tsx tools/fixtures/webDetector.ts <web dir> [<ref dir>]
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import { clipNoise, MATCH_TOL_MS, quantileOf, seesPerson } from './degrade';
import {
  applyWindow,
  evaluateAll,
  loadClips,
  loadDefs,
  readJsonMaybeGz,
  readManifestViews,
  type Clip,
} from './evalLib';
import { g1Verdict, scoreRun, type RunScore } from './gates';

const ROOT = path.resolve(__dirname, '../..');
const MIN_VIS = 0.5;
const KEY = Array.from({ length: 18 }, (_, i) => i + 11);

export type LightLine = {
  clipId: string;
  exercise: string;
  variant: 'clean' | 'dark';
  frames: number;
  withPerson: number;
  meanLuma: number;
  meanKeyVisibility: number | null;
  delegate: string;
  wallMs: number;
  fps: number;
};

export type Threshold = {
  value: number;
  rule: 'midpoint' | 'balanced';
  darkP90: number;
  cleanP10: number;
  /** Share of dark clips under the value, of clean clips at or above it. */
  darkWarned: number;
  cleanPassed: number;
};

/** docs/DESIGN.md §4: LUMA_MIN from clip mean luma, clean vs dark. */
export function lumaThreshold(
  clean: readonly number[],
  dark: readonly number[]
): Threshold {
  if (!clean.length || !dark.length) throw new Error('no luma measured');
  const darkP90 = quantileOf(dark, 0.9);
  const cleanP10 = quantileOf(clean, 0.1);
  const rates = (t: number) => ({
    darkWarned: dark.filter((x) => x < t).length / dark.length,
    cleanPassed: clean.filter((x) => x >= t).length / clean.length,
  });
  if (darkP90 < cleanP10) {
    const value = Math.round((darkP90 + cleanP10) / 2);
    return { value, rule: 'midpoint', darkP90, cleanP10, ...rates(value) };
  }
  let best = 0;
  let bestAcc = -1;
  for (let t = 0; t <= 255; t++) {
    const r = rates(t);
    const acc = (r.darkWarned + r.cleanPassed) / 2;
    if (acc > bestAcc) {
      best = t;
      bestAcc = acc;
    }
  }
  return { value: best, rule: 'balanced', darkP90, cleanP10, ...rates(best) };
}

/**
 * Mean distance of the key joints both detectors see, per paired frame
 * (nearest timestamp within MATCH_TOL_MS), averaged over frames.
 */
export function meanDistance(
  a: readonly PoseFrame[],
  b: readonly PoseFrame[]
): { pairs: number; mean: number } {
  const sorted = [...b].sort((x, y) => x.t - y.t);
  let k = 0;
  let sum = 0;
  let pairs = 0;
  for (const f of [...a].sort((x, y) => x.t - y.t)) {
    while (
      k + 1 < sorted.length &&
      Math.abs(sorted[k + 1]!.t - f.t) <= Math.abs(sorted[k]!.t - f.t)
    )
      k++;
    const g = sorted[k];
    if (!g || Math.abs(g.t - f.t) > MATCH_TOL_MS) continue;
    if (!seesPerson(f) || !seesPerson(g)) continue;
    const ds = KEY.flatMap((j) => {
      const p = f.lm[j];
      const q = g.lm[j];
      return p && q && p.v >= MIN_VIS && q.v >= MIN_VIS
        ? [Math.hypot(p.x - q.x, p.y - q.y)]
        : [];
    });
    if (!ds.length) continue;
    sum += ds.reduce((x, y) => x + y, 0) / ds.length;
    pairs++;
  }
  return { pairs, mean: pairs ? sum / pairs : Number.NaN };
}

function findLandmarks(dir: string, detector: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = new RegExp(
    `^(.+)\\.${detector.replace(/[-.]/g, '\\$&')}\\.landmarks\\.json(\\.gz)?$`
  );
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else {
        const m = e.name.match(re);
        if (m) out.set(m[1]!, full);
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

export function readLight(dir: string): LightLine[] {
  const out: LightLine[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (/^light.*\.jsonl$/.test(e.name)) {
        for (const l of readFileSync(full, 'utf8').split('\n')) {
          if (l.trim()) out.push(JSON.parse(l) as LightLine);
        }
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

const frames = (f: string) =>
  (readJsonMaybeGz(f) as { frames: PoseFrame[] }).frames;
const f4 = (x: number) => (Number.isFinite(x) ? x.toFixed(4) : '—');
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const pq = (xs: readonly number[], fmt = f4) =>
  `${fmt(quantileOf(xs, 0.5))} / ${fmt(quantileOf(xs, 0.9))}`;
const pct = (a: number, b: number) =>
  b ? `${((100 * a) / b).toFixed(1)}%` : '—';
export const g1Row = (name: string, s: RunScore): string => {
  const v = g1Verdict(s);
  const misses = Object.entries(s.coreMisses)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, [label, got]]) => `${id} ${label} → ${got}`);
  return `| ${name} | ${s.coreExact}/${s.coreRuns} | ${s.coreAbsError}/${s.coreLabelReps} | ${s.phantomReps} | ${s.maxHoldErrorMs === null ? '—' : `${(s.maxHoldErrorMs / 1000).toFixed(1)} s`} | ${v.pass ? 'đạt' : `trượt (${v.why.join('; ')})`} | ${misses.join('; ') || '—'} |`;
};

export function webDetectorReport(webDir: string, refDir?: string): string {
  const committed = new Map(
    loadClips(path.join(ROOT, 'fixtures'), 'mp-full')
      .filter((c) => !c.synthetic && c.labels.split === 'dev')
      .map((c) => [c.id, c])
  );
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const out = [
    '### Bộ nhận dạng trên web (R12 phần D, MS-7, chỉ báo cáo)',
    '',
    'Trang web (MediaPipe Tasks Vision web, cùng `pose_landmarker_full.task` với app, delegate CPU, Chromium headless trên runner CI) chạy trên clip phát lại của nhóm lõi và clip âm (bộ `dark` của R11), bản sạch và bản `dark`, từng khung theo mốc thời gian của nó. Mốc so: `mp-full` của app trên emulator, cùng byte clip, cùng run (`replay-fixtures`); thiếu thì fixture đã commit (chỉ bản sạch). Không video trong artifact.',
    '',
  ];
  // MS-7 names the committed mp-full fixtures; the same run's replay (same
  // clip bytes) is the like-for-like reference (R12: the landmarks follow
  // the clip bytes, docs/rounds/R12.md).
  const variants = [
    { name: 'sạch', web: 'mp-web', ref: 'mp-full', committedOnly: false },
    {
      name: 'sạch, so với fixture đã commit',
      web: 'mp-web',
      ref: 'mp-full',
      committedOnly: true,
    },
    {
      name: 'dark',
      web: 'mp-web-deg-dark',
      ref: 'mp-full-deg-dark',
      committedOnly: false,
    },
  ];
  const devRows: string[] = [];
  const g1Rows: string[] = [];
  for (const v of variants) {
    const web = findLandmarks(webDir, v.web);
    const ref = refDir ? findLandmarks(refDir, v.ref) : new Map();
    const dists: number[] = [];
    const noise: number[] = [];
    let refFrames = 0;
    let webLost = 0;
    let swaps = 0;
    let unmatched = 0;
    let fromCommitted = 0;
    const webClips: Clip[] = [];
    const refClips: Clip[] = [];
    for (const [id, file] of [...web].sort()) {
      const c = committed.get(id);
      if (!c) continue;
      let r: PoseFrame[] | null = null;
      if (!v.committedOnly && ref.has(id))
        r = applyWindow(frames(ref.get(id)!), c.labels.window);
      else if (v.ref === 'mp-full') {
        r = c.frames;
        fromCommitted++;
      }
      if (!r) continue;
      const w = applyWindow(frames(file), c.labels.window);
      const d = meanDistance(w, r);
      if (Number.isFinite(d.mean)) dists.push(d.mean);
      const n = clipNoise(w, r);
      noise.push(n.all);
      refFrames += n.frames;
      webLost += n.lost;
      swaps += n.swaps;
      unmatched += n.unmatched;
      webClips.push({ ...c, frames: w });
      refClips.push({ ...c, frames: r });
    }
    devRows.push(
      `| ${v.name} | ${webClips.length}${fromCommitted && !v.committedOnly ? ` (${fromCommitted} so với fixture đã commit)` : ''} | ${pq(dists)} | ${pq(noise)} | ${pct(webLost, refFrames)} (${webLost}/${refFrames}) | ${pct(swaps, refFrames)} (${swaps}) | ${unmatched} |`
    );
    if (webClips.length) {
      g1Rows.push(
        g1Row(
          v.committedOnly
            ? 'mp-full, fixture đã commit'
            : `${v.ref} (${v.name})`,
          scoreRun(evaluateAll(refClips, defs, views))
        )
      );
      if (!v.committedOnly) {
        g1Rows.push(
          g1Row(
            `${v.web} (${v.name})`,
            scoreRun(evaluateAll(webClips, defs, views))
          )
        );
      }
    }
  }
  out.push(
    '| Bản | Clip | Khoảng cách khớp chính p50 / p90 | Nhiễu (độ lệch chuẩn hiệu) p50 / p90 | Web mất người (app thấy) | Đổi trái/phải | Khung không ghép được |',
    '|---|---|---|---|---|---|---|',
    ...devRows,
    '',
    'G1 trên cùng các clip (engine chấm như `eval:fixtures`; ngưỡng G1 áp cho 48 lượt lõi, chỉ báo cáo):',
    '',
    '| Bộ nhận dạng | Lõi đúng | Sai số lõi | Rep ảo | Giữ lệch lớn nhất | Luật G1 | Lượt lõi sai (nhãn → đếm) |',
    '|---|---|---|---|---|---|---|',
    ...g1Rows,
    ''
  );
  const light = readLight(webDir);
  const by = (variant: 'clean' | 'dark') =>
    light.filter((l) => l.variant === variant);
  const lumas = (ls: LightLine[]) => ls.map((l) => l.meanLuma);
  const vis = (ls: LightLine[]) =>
    ls.flatMap((l) =>
      l.meanKeyVisibility === null ? [] : [l.meanKeyVisibility]
    );
  const q3 = (xs: number[], fmt: (x: number) => string) =>
    `${fmt(quantileOf(xs, 0.1))} / ${fmt(quantileOf(xs, 0.5))} / ${fmt(quantileOf(xs, 0.9))}`;
  out.push(
    'Độ sáng khung (luma BT.601, 0–255, hàm `sampleLuma` của trang) và độ tin cậy khớp chính (vai, hông, gối, cổ chân) theo clip:',
    '',
    '| Bản | Clip | Độ sáng p10 / p50 / p90 | Độ tin cậy khớp chính p10 / p50 / p90 | Khung thấy người | Tốc độ xử lý (khung/s) p50 | Delegate |',
    '|---|---|---|---|---|---|---|'
  );
  for (const [name, ls] of [
    ['sạch', by('clean')],
    ['dark', by('dark')],
  ] as const) {
    const fr = ls.reduce((a, l) => a + l.frames, 0);
    const wp = ls.reduce((a, l) => a + l.withPerson, 0);
    out.push(
      `| ${name} | ${ls.length} | ${q3(lumas(ls), f1)} | ${q3(vis(ls), (x) => x.toFixed(3))} | ${pct(wp, fr)} | ${f1(
        quantileOf(
          ls.map((l) => l.fps),
          0.5
        )
      )} | ${[...new Set(ls.map((l) => l.delegate))].join(', ') || '—'} |`
    );
  }
  out.push('');
  if (by('clean').length && by('dark').length) {
    const t = lumaThreshold(lumas(by('clean')), lumas(by('dark')));
    const visDrop =
      quantileOf(vis(by('dark')), 0.5) < quantileOf(vis(by('clean')), 0.5);
    out.push(
      `**Ngưỡng ánh sáng (luật DESIGN.md §4):** L_tối (p90 dark) = ${f1(t.darkP90)}, L_sáng (p10 sạch) = ${f1(t.cleanP10)} → ${t.rule === 'midpoint' ? 'tách được, lấy trung điểm' : 'không tách được, lấy độ chính xác cân bằng lớn nhất'}: **LUMA_MIN = ${t.value}** (cảnh báo ${pct(t.darkWarned * 100, 100)} clip dark, không cảnh báo ${pct(t.cleanPassed * 100, 100)} clip sạch). Độ tin cậy khớp chính trung vị: dark ${visDrop ? 'thấp hơn' : '**không thấp hơn**'} sạch.`,
      ''
    );
  }
  return out.join('\n');
}

if (require.main === module) {
  const [webDir, refDir] = process.argv.slice(2);
  if (!webDir) {
    console.error('usage: webDetector.ts <web dir> [<ref dir>]');
    process.exit(2);
  }
  process.stdout.write(webDetectorReport(webDir, refDir));
}
