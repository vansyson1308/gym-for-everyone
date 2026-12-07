/**
 * Parsers for the artifacts that the device jobs collect (docs/adr/0005-device-lab.md):
 * `dumpsys gfxinfo`, `dumpsys meminfo`, logcat, and the app's own GFE_PERF /
 * GFE_DIAG lines. Pure functions so they are tested on Node.
 */

export type GfxInfo = {
  totalFrames: number | null;
  jankyFrames: number | null;
  jankyPct: number | null;
  p50Ms: number | null;
  p90Ms: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  slowUiThread: number | null;
  frozenFrames: number | null;
};

const num = (s: string | undefined): number | null => {
  if (s === undefined) return null;
  const v = Number(s.replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
};

/** The first block of `dumpsys gfxinfo <pkg>` (app-wide stats since reset). */
export function parseGfxinfo(text: string): GfxInfo {
  const line = (re: RegExp) => text.match(re)?.[1];
  const janky = text.match(/Janky frames:\s*(\d+)\s*\(([\d.]+)%\)/);
  return {
    totalFrames: num(line(/Total frames rendered:\s*([\d,]+)/)),
    jankyFrames: num(janky?.[1]),
    jankyPct: num(janky?.[2]),
    p50Ms: num(line(/50th percentile:\s*(\d+)ms/)),
    p90Ms: num(line(/90th percentile:\s*(\d+)ms/)),
    p95Ms: num(line(/95th percentile:\s*(\d+)ms/)),
    p99Ms: num(line(/99th percentile:\s*(\d+)ms/)),
    slowUiThread: num(line(/Number Slow UI thread:\s*(\d+)/)),
    frozenFrames: num(line(/Number Frozen frames:\s*(\d+)/)),
  };
}

/** TOTAL PSS in kB from `dumpsys meminfo <pkg>`. */
export function parseMeminfoPssKb(text: string): number | null {
  const summary = text.match(/TOTAL PSS:\s*([\d,]+)/);
  if (summary) return num(summary[1]);
  // Older layout: the "TOTAL" row of the table, first number is PSS.
  const row = text.match(/^\s*TOTAL\s+([\d,]+)/m);
  return num(row?.[1]);
}

export type LogcatScan = {
  /** FATAL EXCEPTION blocks (4 lines) whose "Process:" line names the package. */
  fatal: string[];
  /** "ANR in <pkg>" lines. */
  anr: string[];
  /**
   * "ANR in <other>" lines of other processes (e.g. the emulator's launcher
   * freezing on a cold boot). Reported, but not a failure of the app.
   */
  systemAnr: string[];
  /** JSON payloads of `GFE_PERF {...}` lines, in order. */
  perf: Record<string, unknown>[];
  /** JSON payloads of `GFE_DIAG {...}` lines, in order. */
  diag: Record<string, unknown>[];
};

export function scanLogcat(text: string, pkg: string): LogcatScan {
  const lines = text.split(/\r?\n/);
  const fatal: string[] = [];
  const anr: string[] = [];
  const systemAnr: string[] = [];
  const perf: Record<string, unknown>[] = [];
  const diag: Record<string, unknown>[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (l.includes('FATAL EXCEPTION')) {
      // AndroidRuntime prints "Process: <name>, PID: <pid>" on the next line.
      if (lines[i + 1]?.includes(`Process: ${pkg},`)) {
        fatal.push(lines.slice(i, i + 4).join('\n'));
      }
    }
    const anrAt = l.indexOf('ANR in ');
    if (anrAt >= 0) {
      const proc = l.slice(anrAt + 7).split(/\s/)[0];
      (proc === pkg ? anr : systemAnr).push(l.trim());
    }
    for (const [tag, out] of [
      ['GFE_PERF ', perf],
      ['GFE_DIAG ', diag],
    ] as const) {
      const at = l.indexOf(tag);
      if (at < 0) continue;
      try {
        const v: unknown = JSON.parse(l.slice(at + tag.length));
        if (v && typeof v === 'object') out.push(v as Record<string, unknown>);
      } catch {
        // A truncated line; logcat splits very long messages.
      }
    }
  }
  return { fatal, anr, systemAnr, perf, diag };
}

/** Linear-interpolated percentile of a sample (p in 0..100). */
export function percentile(values: number[], p: number): number | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const rank = (p / 100) * (v.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  return v[lo]! + (v[hi]! - v[lo]!) * (rank - lo);
}

export const fmt = (x: number | null | undefined, digits = 0): string =>
  x === null || x === undefined || !Number.isFinite(x)
    ? '–'
    : x.toFixed(digits);

/** A markdown table from a header and rows. */
export function table(header: string[], rows: (string | number)[][]): string {
  const out = [
    `| ${header.join(' | ')} |`,
    `|${header.map(() => '---').join('|')}|`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ];
  return out.join('\n');
}
