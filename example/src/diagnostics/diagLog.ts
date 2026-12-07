/**
 * Local diagnostic log (MT-6, docs/adr/0005-device-lab.md). One JSON object
 * per line: time, kind and plain numbers or short strings. Frames, images and
 * landmarks are never logged. Lines go to the native rotating log file
 * (≤ 1 MB) and to logcat as `GFE_DIAG {json}` for the device-lab jobs.
 */
export type DiagKind =
  | 'app-start'
  | 'device'
  | 'camera-config'
  | 'analysis-format'
  | 'detector-init'
  | 'source-support'
  | 'detector-error'
  | 'gpu-fallback'
  | 'detector-delegate'
  | 'sensor-clock'
  | 'js-stall'
  | 'session-start'
  | 'session-stop'
  | 'replay'
  | 'error';

export type DiagValue = string | number | boolean | null;
export type DiagFields = Record<string, DiagValue>;

const MAX_STRING = 300;

/** Keeps only scalar fields and trims long strings (no objects, no arrays). */
export function sanitize(fields: Record<string, unknown>): DiagFields {
  const out: DiagFields = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'number') out[k] = Number.isFinite(v) ? v : null;
    else if (typeof v === 'boolean' || v === null) out[k] = v;
    else if (typeof v === 'string') out[k] = v.slice(0, MAX_STRING);
  }
  return out;
}

export function formatDiagLine(
  t: number,
  kind: DiagKind,
  fields: Record<string, unknown> = {}
): string {
  return JSON.stringify({
    t: new Date(t).toISOString(),
    kind,
    ...sanitize(fields),
  });
}

export type DiagSink = {
  append(line: string): void;
  console(line: string): void;
};

export class DiagLog {
  constructor(
    private readonly sink: DiagSink,
    private readonly now: () => number = Date.now
  ) {}

  log(kind: DiagKind, fields: Record<string, unknown> = {}) {
    const line = formatDiagLine(this.now(), kind, fields);
    try {
      this.sink.append(line);
    } catch {
      // Logging must never break the app.
    }
    this.sink.console(`GFE_DIAG ${line}`);
  }
}
