/**
 * Writes device-report.md for a device job (docs/adr/0005-device-lab.md).
 *
 *   tsx tools/device/report.ts smoke <out-dir> [commit]
 *
 * Reads the files tools/device/smoke.sh collected. Missing files are reported
 * as "–", never invented.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { mainDetectorSamples, summarizePerf } from './perf';
import {
  fmt,
  parseGfxinfo,
  parseMeminfoPssKb,
  scanLogcat,
  table,
} from './reportLib';

const PKG = 'com.gymforeveryone.app';

const read = (dir: string, f: string): string | null => {
  const p = path.join(dir, f);
  return existsSync(p) ? readFileSync(p, 'utf8') : null;
};

/**
 * The camera pipeline works when detector results reach JS: GFE_PERF samples
 * carry their JS lag. Null when the build logs no GFE_PERF (before R05).
 */
export function pipelineProblem(
  perf: Record<string, unknown>[],
  diag: Record<string, unknown>[]
): string | null {
  if (perf.length === 0) return null;
  const s = summarizePerf(perf)!;
  const results = perf.reduce(
    (a, p) => a + (Array.isArray(p.jsLag) ? p.jsLag.length : 0),
    0
  );
  const errors = diag.filter(
    (d) => d.kind === 'error' && d.where === 'frame-pipeline'
  );
  const last = errors[errors.length - 1];
  if (results === 0) {
    return (
      `Không có kết quả nhận diện nào tới JS trong ${s.samples} giây đo` +
      (last ? ` (lỗi worklet: ${String(last.message)})` : '')
    );
  }
  if (last)
    return `Lỗi worklet ${String(last.count)} lần: ${String(last.message)}`;
  return null;
}

/** R07 (QC-R06 §6): the smoke runs in two parts on two emulators. */
export type SmokePart = 'screens' | 'measure';
const SMOKE_PART_LABEL: Record<SmokePart, string> = {
  screens: 'phần ảnh chụp 1080×2400',
  measure: 'phần đo 5 phút',
};
const SMOKE_PART_NOTE: Record<SmokePart, string> = {
  screens:
    'Phần ảnh chụp: màn hình 1080×2400, có quay màn hình. Số hiệu năng của phần này KHÔNG dùng (màn hình lớn vẽ bằng phần mềm và trình quay màn hình chiếm CPU).',
  measure:
    'Phần đo: AVD mặc định, camera giả lập đơn giản ("emulated", không dựng cảnh 3D), không quay màn hình. Đây là số hiệu năng được báo cáo.',
};

export function smokePart(text: string | null): SmokePart | null {
  const t = (text ?? '').trim();
  return t === 'screens' || t === 'measure' ? t : null;
}

export function smokeReport(dir: string, commit = ''): string {
  const failures = (read(dir, 'failures.txt') ?? '').trim();
  const logcat = read(dir, 'logcat.txt') ?? '';
  const scan = scanLogcat(logcat, PKG);
  const gfx = parseGfxinfo(read(dir, 'gfxinfo.txt') ?? '');
  const memStart = parseMeminfoPssKb(read(dir, 'meminfo-start.txt') ?? '');
  const memEnd = parseMeminfoPssKb(read(dir, 'meminfo-end.txt') ?? '');
  const heartbeat = (read(dir, 'heartbeat.txt') ?? '').trim();
  const screens = existsSync(path.join(dir, 'screens'))
    ? readdirSync(path.join(dir, 'screens')).sort()
    : [];
  const perf = summarizePerf(mainDetectorSamples(scan.perf));
  const stalls = scan.diag.filter((d) => d.kind === 'js-stall');

  const pipeline = pipelineProblem(scan.perf, scan.diag);
  const ok =
    failures === '' &&
    scan.fatal.length === 0 &&
    scan.anr.length === 0 &&
    pipeline === null;
  const part = smokePart(read(dir, 'part.txt'));
  const lines: string[] = [];
  lines.push(
    `# device-smoke${part ? ` (${SMOKE_PART_LABEL[part]})` : ''} — ${ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}`
  );
  lines.push('');
  if (commit) lines.push(`- Commit: \`${commit}\``);
  if (part) lines.push(`- ${SMOKE_PART_NOTE[part]}`);
  lines.push(
    `- Thiết bị: ${(read(dir, 'device-model.txt') ?? '–').trim()}, Android ${(read(dir, 'android-version.txt') ?? '–').trim()}`
  );
  const screen = (read(dir, 'screen-size.txt') ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('; ');
  lines.push(`- Màn hình: ${screen || '–'}`);
  lines.push(
    `- Từ lúc mở app tới khi bấm "Bắt đầu": ${(read(dir, 'time-to-active-s.txt') ?? '–').trim()} s`
  );
  const share = read(dir, 'share-sheet.txt');
  lines.push(
    `- Chia sẻ nhật ký (MT-6): ${share === null ? '–' : /share sheet open/.test(share) ? 'bảng chia sẻ của hệ thống đã mở' : 'KHÔNG mở được bảng chia sẻ'}`
  );
  lines.push(
    `- Crash (FATAL EXCEPTION của app): ${scan.fatal.length}; ANR: ${scan.anr.length}`
  );
  // maestro-flow.sh: Maestro's own driver did not start and was started again.
  const restarts = (read(dir, 'maestro-restarts.txt') ?? '').trim();
  if (restarts)
    lines.push(
      `- Bộ điều khiển Maestro không khởi động, đã chạy lại (không phải lỗi app): ${restarts.split('\n').length} lần`
    );
  lines.push('');
  lines.push('## Lỗi');
  lines.push('');
  lines.push(failures === '' ? 'Không có.' : '```\n' + failures + '\n```');
  if (pipeline) lines.push(`- Đường camera → JS: ${pipeline}`);
  for (const f of scan.fatal) lines.push('```\n' + f + '\n```');
  for (const a of scan.anr) lines.push(`- ${a}`);
  if (scan.systemAnr.length > 0) {
    lines.push('');
    lines.push(
      `ANR của tiến trình khác trên emulator (không tính là lỗi của app; hộp thoại hệ thống đã được ẩn): ${scan.systemAnr.length}`
    );
    for (const a of scan.systemAnr) lines.push(`- ${a}`);
  }
  lines.push('');
  lines.push('## Hiệu năng do app tự đo (GFE_PERF)');
  lines.push('');
  if (!perf) {
    lines.push(
      'Không có dòng GFE_PERF trong logcat (bản app này chưa ghi số đo).'
    );
  } else {
    lines.push(
      table(
        ['Chỉ số', 'Giá trị'],
        [
          ['Số mẫu (mỗi giây một mẫu)', perf.samples],
          ['Định dạng khung phân tích', perf.format ?? '–'],
          ['FPS camera (trung vị)', fmt(perf.cameraFps, 1)],
          ['FPS phát hiện (trung vị)', fmt(perf.detectFps, 1)],
          [
            'Suy luận p50 / p95 (ms)',
            `${fmt(perf.inferP50)} / ${fmt(perf.inferP95)}`,
          ],
          ['Độ trễ JS p95 (ms)', fmt(perf.jsLagP95)],
          ['Độ trễ cảm biến → sự kiện p95 (ms)', fmt(perf.sensorLagP95)],
          ['Khung đứng > 700 ms (lần)', perf.stalls700],
          ['Khung bị bỏ (tổng)', perf.dropped ?? '–'],
        ]
      )
    );
  }
  lines.push('');
  lines.push(`JS đứng > 2 s (GFE_DIAG js-stall): ${stalls.length} lần.`);
  lines.push('');
  lines.push('## gfxinfo (từ lúc bấm "Bắt đầu" tới cuối)');
  lines.push('');
  lines.push(
    table(
      [
        'Khung đã vẽ',
        'Khung giật',
        'p50',
        'p90',
        'p95',
        'p99',
        'UI thread chậm',
        'Khung đứng',
      ],
      [
        [
          fmt(gfx.totalFrames),
          `${fmt(gfx.jankyFrames)} (${fmt(gfx.jankyPct, 2)}%)`,
          `${fmt(gfx.p50Ms)} ms`,
          `${fmt(gfx.p90Ms)} ms`,
          `${fmt(gfx.p95Ms)} ms`,
          `${fmt(gfx.p99Ms)} ms`,
          fmt(gfx.slowUiThread),
          fmt(gfx.frozenFrames),
        ],
      ]
    )
  );
  lines.push('');
  lines.push('## Bộ nhớ (TOTAL PSS)');
  lines.push('');
  const grow =
    memStart !== null && memEnd !== null ? (memEnd - memStart) / 1024 : null;
  lines.push(
    `Đầu: ${fmt(memStart === null ? null : memStart / 1024, 1)} MB · Cuối: ${fmt(memEnd === null ? null : memEnd / 1024, 1)} MB · Tăng: ${fmt(grow, 1)} MB`
  );
  lines.push('');
  lines.push('## Nhịp kiểm tra mỗi phút');
  lines.push('');
  lines.push('```\n' + (heartbeat || '–') + '\n```');
  lines.push('');
  lines.push('## Ảnh chụp');
  lines.push('');
  lines.push(screens.map((s) => `- \`screens/${s}\``).join('\n') || '–');
  lines.push('');
  lines.push(
    '_Emulator x86_64 không đo được hiệu năng máy thật (ADR-0005): số ở đây chỉ để so giữa các commit._'
  );
  return lines.join('\n') + '\n';
}

function main() {
  const [kind, dir, commit] = process.argv.slice(2);
  if (kind !== 'smoke' || !dir) {
    console.error('usage: report.ts smoke <out-dir> [commit]');
    process.exit(2);
  }
  const report = smokeReport(dir, commit);
  process.stdout.write(report);
  if (report.includes('KHÔNG ĐẠT')) process.exitCode = 1;
}

if (require.main === module) main();
