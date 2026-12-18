/**
 * C2 parity study (diagnostic, docs/parity/C2.md): the report of one
 * `Parity` workflow run. Reads the app's landmarks of every Android variant
 * (replay.sh output, run-1/landmarks-<id>.json) and the browser's
 * (web.ts), scores them with the engine as `eval:fixtures` does, and prints
 *
 *   1. core clips counted exactly per runtime, variant and profile;
 *   2. how far the landmark streams are from each other (same frames);
 *   3. how the browser's frame differs from the app's conversion.
 *
 *   yarn tsx tools/device/parity/report.ts <plans dir> <android dir> <web dir>
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import type { PoseFrame } from '@gfe/core';
import {
  applyWindow,
  evaluateAll,
  loadClips,
  loadDefs,
  readManifestViews,
  type Clip,
} from '../../fixtures/evalLib';
import { scoreRun } from '../../fixtures/gates';
import type { ParityRun } from './plan';

const ROOT = path.resolve(__dirname, '../../..');
const KEY = Array.from({ length: 18 }, (_, i) => i + 11);
const MIN_VIS = 0.5;
const sees = (f: PoseFrame) => f.lm.some((l) => !!l && l.v > 0);

function walk(dir: string, hit: (file: string, name: string) => void): void {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, hit);
    else hit(full, e.name);
  }
}

const quantile = (xs: readonly number[], q: number): number => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return Number.NaN;
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const f4 = (x: number) => (Number.isFinite(x) ? x.toFixed(4) : '—');

/** Mean key-joint distance over frames both streams see, and frame counts. */
export function compare(a: readonly PoseFrame[], b: readonly PoseFrame[]) {
  const byT = new Map(b.map((f) => [f.t, f]));
  let sum = 0;
  let n = 0;
  let paired = 0;
  let identical = 0;
  let onlyA = 0;
  let onlyB = 0;
  for (const f of a) {
    const g = byT.get(f.t);
    if (!g) continue;
    paired++;
    if (
      KEY.every(
        (j) =>
          f.lm[j]!.x === g.lm[j]!.x &&
          f.lm[j]!.y === g.lm[j]!.y &&
          f.lm[j]!.v === g.lm[j]!.v
      )
    ) {
      identical++;
    }
    const sa = sees(f);
    const sb = sees(g);
    if (sa && !sb) onlyA++;
    if (!sa && sb) onlyB++;
    if (!sa || !sb) continue;
    const ds = KEY.flatMap((j) => {
      const p = f.lm[j]!;
      const q = g.lm[j]!;
      return p.v >= MIN_VIS && q.v >= MIN_VIS
        ? [Math.hypot(p.x - q.x, p.y - q.y)]
        : [];
    });
    if (!ds.length) continue;
    sum += ds.reduce((x, y) => x + y, 0) / ds.length;
    n++;
  }
  return { mean: n ? sum / n : Number.NaN, paired, identical, onlyA, onlyB };
}

type Streams = Map<string, Map<string, PoseFrame[]>>; // stream name -> clip id -> frames

export function parityReport(
  plansDir: string,
  androidDir: string,
  webDir: string
): string {
  const android = JSON.parse(
    readFileSync(path.join(plansDir, 'android.json'), 'utf8')
  ) as ParityRun[];
  const committed = new Map(
    loadClips(path.join(ROOT, 'fixtures'), 'mp-full')
      .filter((c) => !c.synthetic && c.labels.split === 'dev')
      .map((c) => [c.id, c])
  );
  const defs = loadDefs(path.join(ROOT, 'content/exercises'));
  const views = readManifestViews(
    path.join(ROOT, 'tools/fixtures/manifest.yaml')
  );
  const streams: Record<string, Streams> = {
    clean: new Map(),
    dark: new Map(),
  };
  const put = (
    profile: string,
    name: string,
    clipId: string,
    frames: PoseFrame[]
  ) => {
    const c = committed.get(clipId);
    if (!c) return;
    const s = streams[profile]!;
    if (!s.has(name)) s.set(name, new Map());
    s.get(name)!.set(clipId, applyWindow(frames, c.labels.window));
  };
  // Android: landmarks-<id>.json, video time; + offsetMs = fixture time.
  const runs = new Map(android.map((r) => [r.id, r]));
  const yuvMs: Record<string, number[]> = {};
  walk(androidDir, (file, name) => {
    const lm = name.match(/^landmarks-(.+)\.json$/);
    if (lm) {
      const r = runs.get(lm[1]!);
      if (!r) return;
      const doc = JSON.parse(readFileSync(file, 'utf8')) as {
        frames: PoseFrame[];
      };
      put(
        r.profile,
        `app-${r.variant}`,
        r.clipId,
        doc.frames.map((f) => ({ ...f, t: f.t + r.offsetMs }))
      );
      return;
    }
    const rep = name.match(/^replay-(.+)\.json$/);
    if (rep && runs.has(rep[1]!)) {
      const r = runs.get(rep[1]!)!;
      const doc = JSON.parse(readFileSync(file, 'utf8')) as {
        perf?: { steps?: Record<string, { p50: number | null }> };
      };
      const p50 = doc.perf?.steps?.yuv?.p50;
      if (typeof p50 === 'number') (yuvMs[r.variant] ??= []).push(p50);
    }
  });
  walk(webDir, (file, name) => {
    const m = name.match(
      /^(.+)\.pw-([a-z0-9]+?)(-deg-dark)?\.landmarks\.json$/
    );
    if (!m) return;
    const doc = JSON.parse(readFileSync(file, 'utf8')) as {
      frames: PoseFrame[];
    };
    put(m[3] ? 'dark' : 'clean', `web-${m[2]}`, m[1]!, doc.frames);
  });

  const out: string[] = [
    '### C2: app và web khi tối — thí nghiệm đối chiếu (chỉ chẩn đoán)',
    '',
  ];
  for (const profile of ['clean', 'dark']) {
    const s = streams[profile]!;
    const names = [...s.keys()].sort();
    out.push(
      `**Hồ sơ ${profile}.** Lượt lõi đếm đúng (engine chấm như \`eval:fixtures\`):`,
      '',
      '| Luồng | Clip | Đúng | Sai số | Lượt sai (nhãn → đếm) | Khung mất người |',
      '|---|---|---|---|---|---|'
    );
    for (const name of names) {
      const clips: Clip[] = [];
      let lost = 0;
      let frames = 0;
      for (const [id, fr] of [...s.get(name)!].sort()) {
        clips.push({ ...committed.get(id)!, frames: fr });
        lost += fr.filter((f) => !sees(f)).length;
        frames += fr.length;
      }
      const sc = scoreRun(evaluateAll(clips, defs, views));
      const misses = Object.entries(sc.coreMisses)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, [label, got]]) => `${id} ${label} → ${got}`);
      out.push(
        `| ${name} | ${clips.length} | ${sc.coreExact}/${sc.coreRuns} | ${sc.coreAbsError}/${sc.coreLabelReps} | ${misses.join('; ') || '—'} | ${lost}/${frames} |`
      );
    }
    out.push(
      '',
      'Khoảng cách khớp chính giữa hai luồng (trung bình mỗi clip, rồi p50 / p90 qua các clip cả hai cùng có; đơn vị ảnh chuẩn hoá), số clip, và tỉ lệ khung giống hệt:',
      '',
      '| Luồng A | Luồng B | Clip | p50 / p90 | Khung giống hệt | Chỉ A thấy người | Chỉ B thấy người |',
      '|---|---|---|---|---|---|---|'
    );
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const A = s.get(names[i]!)!;
        const B = s.get(names[j]!)!;
        const ds: number[] = [];
        let paired = 0;
        let identical = 0;
        let onlyA = 0;
        let onlyB = 0;
        let n = 0;
        for (const [id, fa] of A) {
          const fb = B.get(id);
          if (!fb) continue;
          const c = compare(fa, fb);
          n++;
          ds.push(c.mean);
          paired += c.paired;
          identical += c.identical;
          onlyA += c.onlyA;
          onlyB += c.onlyB;
        }
        if (!n) continue;
        out.push(
          `| ${names[i]} | ${names[j]} | ${n} | ${f4(quantile(ds, 0.5))} / ${f4(quantile(ds, 0.9))} | ${paired ? ((100 * identical) / paired).toFixed(1) : '—'}% | ${onlyA} | ${onlyB} |`
        );
      }
    }
    out.push('');
  }
  // Pixels.
  type Acc = {
    sum: number[];
    max: number;
    far: number;
    same: number;
    n: number;
  };
  const groups = new Map<string, Record<string, Acc>>();
  walk(webDir, (file, name) => {
    if (!/^pixels-\d+\.jsonl$/.test(name)) return;
    for (const l of readFileSync(file, 'utf8').split('\n')) {
      if (!l.trim()) continue;
      const d = JSON.parse(l) as {
        clipId: string;
        profile: string;
        range: string | null;
        pix?: Record<string, Acc>;
      };
      if (!d.pix) continue;
      const src = d.clipId.includes('-mendeley-') ? 'Mendeley' : 'MM-Fit w20';
      const g = `${src} · ${d.profile} · range ${d.range}`;
      const acc = groups.get(g) ?? {};
      for (const [k, a] of Object.entries(d.pix)) {
        const t = (acc[k] ??= {
          sum: [0, 0, 0],
          max: 0,
          far: 0,
          same: 0,
          n: 0,
        });
        a.sum.forEach((x, i) => (t.sum[i]! += x));
        t.max = Math.max(t.max, a.max);
        t.far += a.far;
        t.same += a.same;
        t.n += a.n;
      }
      groups.set(g, acc);
    }
  });
  if (groups.size) {
    out.push(
      '**Điểm ảnh.** Khung của trình duyệt (`d2` = vẽ ra canvas 2D, `gl` = nạp vào texture WebGL như MediaPipe Tasks làm với `<video>`) so với giải mã tham chiếu đổi bằng công thức của app, mẫu màu gần nhất (`Nearest`, bitmap app hiện tại) hoặc nội suy song tuyến 9:3:3:1 (`Bilinear`). Mỗi khung thứ 5:',
      '',
      '| Nhóm | So sánh | Lệch TB R / G / B (mức) | Lệch lớn nhất | Điểm lệch > 2 mức | Điểm giống hệt |',
      '|---|---|---|---|---|---|'
    );
    for (const [g, acc] of [...groups].sort()) {
      for (const [k, a] of Object.entries(acc).sort()) {
        out.push(
          `| ${g} | ${k} | ${a.sum.map((x) => (x / a.n).toFixed(3)).join(' / ')} | ${a.max} | ${((100 * a.far) / a.n).toFixed(2)}% | ${((100 * a.same) / a.n).toFixed(1)}% |`
        );
      }
    }
    out.push('');
  }
  const steps = Object.entries(yuvMs).sort();
  if (steps.length) {
    out.push(
      `**Thời gian đổi màu trên emulator** (bước \`yuv\`, trung vị của p50 mỗi clip, ms): ${steps.map(([v, xs]) => `${v} ${quantile(xs, 0.5).toFixed(2)}`).join('; ')}.`,
      ''
    );
  }
  return out.join('\n');
}

if (require.main === module) {
  const [plans, androidDir, webDir] = process.argv.slice(2);
  if (!plans || !androidDir || !webDir) {
    console.error('usage: report.ts <plans dir> <android dir> <web dir>');
    process.exit(2);
  }
  console.log(parityReport(plans, androidDir, webDir));
}
