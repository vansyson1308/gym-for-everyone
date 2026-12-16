/**
 * R12 part D (QC-R11 "Còn hở" 1): the two landmark versions of the
 * native-rate replay between CI runs.
 *
 * compare: two sets of `<clip>.mp-full.landmarks.json(.gz)` (a device-replay
 * run's `replay-fixtures`, or the committed `fixtures/`), frame by frame:
 * per clip, identical or not, the first frame that differs, how many differ
 * and by how much (largest body-joint distance in a frame, normalized image
 * units; face points are zeroed in fixtures and left out). Grouped by
 * source family (Mendeley, MM-Fit, other).
 *
 * env: what ran a device-replay run: the runner of every shard
 * (`shard-*\/runner.json`, runner-info.sh), the clip set (sha256 of every
 * clip, `clips.sha256` of the clip cache) and the encoder build that cut it
 * (`cut-tools.txt`, prepare-clips.sh).
 *
 *   yarn tsx tools/device/landmarkVersions.ts compare <a> <b> [labelA] [labelB]
 *   yarn tsx tools/device/landmarkVersions.ts env <device-replay dir>
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { gunzipSync } from 'node:zlib';

type Lm = { x: number; y: number; v: number };
export type VFrame = { t: number; lm: Lm[] };

/** Body joints (MediaPipe 11–32); 0–10 are face points, zeroed in fixtures. */
const BODY = Array.from({ length: 22 }, (_, i) => i + 11);

export type ClipDiff = {
  frames: number;
  /** Frames whose timestamps differ (paired by index). */
  timeDiffs: number;
  identical: boolean;
  /** Index and time of the first differing frame, -1 when identical. */
  first: number;
  firstT: number | null;
  differing: number;
  /** Largest body-joint distance (or visibility change) per frame. */
  p50: number;
  p90: number;
  max: number;
};

export function frameDistance(a: VFrame, b: VFrame): number {
  let m = 0;
  for (const j of BODY) {
    const p = a.lm[j];
    const q = b.lm[j];
    if (!p || !q) continue;
    m = Math.max(m, Math.hypot(p.x - q.x, p.y - q.y), Math.abs(p.v - q.v));
  }
  return m;
}

const quantile = (sorted: readonly number[], q: number) =>
  sorted.length ? sorted[Math.floor((sorted.length - 1) * q)]! : 0;

/** Frames paired by index: the replay exports one frame per decoded frame. */
export function compareFrames(
  a: readonly VFrame[],
  b: readonly VFrame[]
): ClipDiff {
  const n = Math.min(a.length, b.length);
  const ds: number[] = [];
  let first = -1;
  let timeDiffs = 0;
  for (let i = 0; i < n; i++) {
    if (a[i]!.t !== b[i]!.t) timeDiffs++;
    const d = frameDistance(a[i]!, b[i]!);
    if (d > 0 && first < 0) first = i;
    ds.push(d);
  }
  const sorted = [...ds].sort((x, y) => x - y);
  const differing = ds.filter((d) => d > 0).length;
  return {
    frames: n,
    timeDiffs,
    identical: a.length === b.length && differing === 0 && timeDiffs === 0,
    first,
    firstT: first < 0 ? null : a[first]!.t,
    differing,
    p50: quantile(sorted, 0.5),
    p90: quantile(sorted, 0.9),
    max: sorted[sorted.length - 1] ?? 0,
  };
}

export const family = (id: string): string =>
  id.includes('mendeley')
    ? 'Mendeley'
    : id.includes('mmfit')
      ? 'MM-Fit'
      : 'khác';

const RE = /^(.+)\.mp-full\.landmarks\.json(\.gz)?$/;

function findClean(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) {
        if (e.name !== '__tests__') walk(full);
      } else {
        const m = e.name.match(RE);
        if (m) out.set(m[1]!, full);
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

const readFrames = (f: string): VFrame[] => {
  const b = readFileSync(f);
  return (
    JSON.parse((f.endsWith('.gz') ? gunzipSync(b) : b).toString('utf8')) as {
      frames: VFrame[];
    }
  ).frames;
};

const f4 = (x: number) => x.toFixed(4);
const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)]! : NaN;
};

export function compareDirs(
  a: string,
  b: string,
  labelA = 'A',
  labelB = 'B'
): { markdown: string; identical: number; compared: number } {
  const fa = findClean(a);
  const fb = findClean(b);
  const rows: Array<{ id: string; d: ClipDiff }> = [];
  for (const [id, file] of [...fa].sort()) {
    const other = fb.get(id);
    if (!other) continue;
    rows.push({ id, d: compareFrames(readFrames(file), readFrames(other)) });
  }
  const out = [
    `### Phiên bản landmark tốc độ gốc: ${labelA} so với ${labelB} (mp-full)`,
    '',
    'Ghép khung theo thứ tự; độ lệch một khung = khoảng cách lớn nhất của một khớp thân (11–32) giữa hai bản, đơn vị ảnh chuẩn hoá (hoặc thay đổi độ tin cậy v nếu lớn hơn). Trung vị và p90 tính trên mọi khung của clip khác nhau.',
    '',
    '| Nguồn | Clip | Giống hệt | Khác | Khung đầu tiên khác (trung vị) | Tỉ lệ khung khác (trung vị) | Độ lệch p50 / p90 (trung vị clip) | Độ lệch lớn nhất |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const fam of ['Mendeley', 'MM-Fit', 'khác']) {
    const rs = rows.filter((r) => family(r.id) === fam);
    if (!rs.length) continue;
    const diff = rs.filter((r) => !r.d.identical);
    out.push(
      `| ${fam} | ${rs.length} | ${rs.length - diff.length} | ${diff.length} | ${
        diff.length ? median(diff.map((r) => r.d.first)) : '—'
      } | ${
        diff.length
          ? `${Math.round(100 * median(diff.map((r) => r.d.differing / r.d.frames)))}%`
          : '—'
      } | ${
        diff.length
          ? `${f4(median(diff.map((r) => r.d.p50)))} / ${f4(median(diff.map((r) => r.d.p90)))}`
          : '—'
      } | ${diff.length ? f4(Math.max(...diff.map((r) => r.d.max))) : '—'} |`
    );
  }
  const identical = rows.filter((r) => r.d.identical).length;
  out.push(
    '',
    `Tổng: ${identical}/${rows.length} clip giống hệt từng bit (toạ độ, v và mốc thời gian).`,
    ''
  );
  const diff = rows.filter((r) => !r.d.identical);
  if (diff.length) {
    out.push(
      '| Clip | Khung | Khung đầu tiên khác (t, ms) | Khung khác | p50 | p90 | Lớn nhất |',
      '|---|---|---|---|---|---|---|',
      ...diff.map(
        (r) =>
          `| ${r.id} | ${r.d.frames} | ${r.d.first} (${r.d.firstT ?? '—'}) | ${r.d.differing} | ${f4(r.d.p50)} | ${f4(r.d.p90)} | ${f4(r.d.max)} |`
      ),
      ''
    );
  }
  return { markdown: out.join('\n'), identical, compared: rows.length };
}

export type RunnerInfo = {
  cpuModel: string;
  flags: string;
  hostThreads: number;
  avdCores: string;
  emulator: string;
  systemImage: string;
  runnerImage: string;
};

/** Digest of a clip set: sha256 of its sorted `sha256sum` lines. */
export function clipSetDigest(sha256sum: string): {
  digest: string;
  clips: number;
} {
  const lines = sha256sum
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .sort();
  return {
    digest: createHash('sha256')
      .update(lines.join('\n'))
      .digest('hex')
      .slice(0, 16),
    clips: lines.length,
  };
}

export function envMarkdown(dir: string): string {
  const out = [
    '### Môi trường phát lại (R12 phần D)',
    '',
    'Bộ nhận dạng chạy trong app trên emulator x86_64 (KVM): delegate CPU (XNNPACK), số luồng mặc định của MediaPipe (app không đặt), AVD có số nhân ở cột "Nhân AVD".',
    '',
    '| Shard | CPU máy chạy | Tập lệnh vector | Luồng máy | Nhân AVD | Emulator | Ảnh hệ thống | Ảnh runner | Bộ clip (digest, số clip) |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  // Shard folders at any depth: download-artifact puts each shard's
  // artifact in a folder of its own (device-replay-shard-N-<sha>/shard-N).
  const shards: Array<{ name: string; dir: string }> = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const full = path.join(d, e.name);
      if (/^shard-\d+$/.test(e.name)) shards.push({ name: e.name, dir: full });
      else if (e.name !== 'landmarks') walk(full);
    }
  };
  if (existsSync(dir)) walk(dir);
  shards.sort((x, y) => Number(x.name.slice(6)) - Number(y.name.slice(6)));
  const sets = new Set<string>();
  const tools = new Set<string>();
  for (const { name: s, dir: sd } of shards) {
    const r = path.join(sd, 'runner.json');
    const c = path.join(sd, 'clips.sha256');
    const t = path.join(sd, 'cut-tools.txt');
    const set = existsSync(c) ? clipSetDigest(readFileSync(c, 'utf8')) : null;
    if (set) sets.add(set.digest);
    if (existsSync(t)) tools.add(readFileSync(t, 'utf8').trim());
    if (!existsSync(r)) {
      out.push(
        `| ${s.slice(6)} | — | — | — | — | — | — | — | ${set ? `${set.digest} (${set.clips})` : '—'} |`
      );
      continue;
    }
    const i = JSON.parse(readFileSync(r, 'utf8')) as RunnerInfo;
    out.push(
      `| ${s.slice(6)} | ${i.cpuModel || '—'} | ${i.flags || '—'} | ${i.hostThreads} | ${i.avdCores} | ${i.emulator || '—'} | ${i.systemImage} | ${i.runnerImage} | ${set ? `${set.digest} (${set.clips})` : '—'} |`
    );
  }
  out.push(
    '',
    `Bộ clip trong run này: ${sets.size === 0 ? 'không có dữ liệu' : [...sets].join(', ')}${sets.size > 1 ? ' — **các shard dùng bộ clip khác nhau**' : ''}.`,
    '',
    'Công cụ đã cắt bộ clip (`cut-tools.txt` trong cache clip; trống nếu cache được cắt trước R12):',
    '',
    '```',
    tools.size ? [...tools].join('\n---\n') : '(không có)',
    '```',
    ''
  );
  return out.join('\n');
}

if (require.main === module) {
  const [cmd, a, b, la, lb] = process.argv.slice(2);
  if (cmd === 'compare' && a && b) {
    process.stdout.write(compareDirs(a, b, la, lb).markdown);
  } else if (cmd === 'env' && a) {
    process.stdout.write(envMarkdown(a));
  } else {
    console.error(
      'usage: landmarkVersions.ts compare <a> <b> [labelA] [labelB] | env <device-replay dir>'
    );
    process.exit(2);
  }
}
