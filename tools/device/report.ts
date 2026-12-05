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
import { summarizePerf } from './perf';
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
  const perf = summarizePerf(scan.perf);
  const stalls = scan.diag.filter((d) => d.kind === 'js-stall');

  const ok =
    failures === '' && scan.fatal.length === 0 && scan.anr.length === 0;
  const lines: string[] = [];
  lines.push(`# device-smoke — ${ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}`);
  lines.push('');
  if (commit) lines.push(`- Commit: \`${commit}\``);
  lines.push(
    `- Thiết bị: ${(read(dir, 'device-model.txt') ?? '–').trim()}, Android ${(read(dir, 'android-version.txt') ?? '–').trim()}`
  );
  lines.push(
    `- Từ lúc mở app tới khi bấm "Bắt đầu": ${(read(dir, 'time-to-active-s.txt') ?? '–').trim()} s`
  );
  lines.push(
    `- Crash (FATAL EXCEPTION của app): ${scan.fatal.length}; ANR: ${scan.anr.length}`
  );
  lines.push('');
  lines.push('## Lỗi');
  lines.push('');
  lines.push(failures === '' ? 'Không có.' : '```\n' + failures + '\n```');
  for (const f of scan.fatal) lines.push('```\n' + f + '\n```');
  for (const a of scan.anr) lines.push(`- ${a}`);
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
  process.stdout.write(smokeReport(dir, commit));
}

if (require.main === module) main();
