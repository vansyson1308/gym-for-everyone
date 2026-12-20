/**
 * Knee exercise analysis of a landmark clip (R16, ADR-0025): runs the
 * ExerciseEngine as the app does (sourceSupport, armed), records the counted
 * reps with KneeRecorder and formats the per-rep knee report as markdown.
 * Also gives the raw mid-hip vertical trace at a fixed rate, so a reviewer
 * can count reps independently of the engine.
 */
import {
  ExerciseEngine,
  KneeRecorder,
  LM,
  sourceSupport,
  type CameraView,
  type ExerciseDef,
  type KneeSetReport,
  type PoseFrame,
} from '@gfe/core';

export type KneeClipResult = {
  /** Reps the engine counted (REP_DONE, every outcome). */
  reps: number;
  /** View the engine settled on (last snapshot). */
  engineView: CameraView | null;
  report: KneeSetReport | null;
};

export function runKneeClip(
  frames: readonly PoseFrame[],
  def: ExerciseDef
): KneeClipResult {
  if (!def.kneeReport) throw new Error(`${def.id}: no kneeReport`);
  const support = sourceSupport(def, 'mediapipe');
  const engine = new ExerciseEngine(support.def ?? def, {
    source: 'mediapipe',
    armed: true,
  });
  const rec = new KneeRecorder(def.kneeReport);
  let reps = 0;
  for (const f of frames) {
    rec.frame(f);
    for (const e of engine.process(f)) {
      if (e.type === 'REP_DONE') {
        reps++;
        rec.rep(e.rep, engine.snapshot().view);
      }
    }
  }
  const engineView = engine.snapshot().view;
  return { reps, engineView, report: rec.report(engineView) };
}

const num = (x: number | null, unit = '°') =>
  x === null ? '—' : `${x.toFixed(1).replace('.', ',')}${unit}`;
const sec = (ms: number | null) =>
  ms === null ? '—' : (ms / 1000).toFixed(2).replace('.', ',');

/** Markdown: one row per counted rep, then the set summary. */
export function kneeMarkdown(id: string, r: KneeClipResult): string {
  const lines: string[] = [];
  const rep = r.report;
  lines.push(
    `### ${id}`,
    '',
    `Rep app đếm: **${r.reps}** · góc máy engine chốt: ${r.engineView ?? '—'}` +
      (rep?.nearSide ? ` · chân gần camera: ${rep.nearSide}` : ''),
    ''
  );
  if (!rep) {
    lines.push('Không có báo cáo gối (engine chưa chốt góc máy).', '');
    return lines.join('\n');
  }
  lines.push(
    '| Rep | Bắt đầu – kết thúc (s) | Đáy (s) | FPPA trái | FPPA phải | Chênh FPPA | Gập gối trái | Gập gối phải | Gập gối chân gần | Nghiêng thân ở đáy |',
    '|---|---|---|---|---|---|---|---|---|---|'
  );
  for (const x of rep.reps) {
    lines.push(
      `| ${x.index} | ${sec(x.startT)} – ${sec(x.endT)} | ${sec(x.bottomT)} | ${num(x.fppaLeft)} | ${num(x.fppaRight)} | ${num(x.fppaDiff)} | ${num(x.flexLeft)} | ${num(x.flexRight)} | ${num(x.flexNear)} | ${num(x.trunkLeanBottom)} |`
    );
  }
  lines.push('');
  const s = rep.summary;
  const stat = (k: keyof typeof s) => {
    const v = s[k];
    if (!v) return `— (${rep.nullReasons[k] ?? 'không có rep'})`;
    return `TB ${num(v.mean)}, nhỏ nhất ${num(v.min)}, lớn nhất ${num(v.max)} (n = ${v.n})`;
  };
  lines.push(
    `- FPPA trái: ${stat('fppaLeft')}`,
    `- FPPA phải: ${stat('fppaRight')}`,
    `- Chênh FPPA trái – phải: ${stat('fppaDiff')}`,
    `- Gập gối chân gần: ${stat('flexNear')}`,
    `- Nghiêng thân ở đáy: ${stat('trunkLeanBottom')}`,
    `- Thay đổi dưới ~${Math.round(rep.mdcDeg)}° nằm trong sai số đo (MDC ${String(rep.mdcDeg).replace('.', ',')}°). Số đo tham khảo, không phải chẩn đoán.`,
    ''
  );
  return lines.join('\n');
}

/**
 * Raw mid-hip image y (0 = top, 1 = bottom; larger = lower hip) sampled at
 * `hz` from the nearest frame, no smoothing. `null` when a hip is not seen
 * (visibility < minVis) in that frame.
 */
export function hipTrace(
  frames: readonly PoseFrame[],
  hz = 5,
  minVis = 0.3
): Array<{ t: number; y: number | null }> {
  if (frames.length === 0) return [];
  const step = 1000 / hz;
  const out: Array<{ t: number; y: number | null }> = [];
  const t0 = frames[0]!.t;
  const t1 = frames[frames.length - 1]!.t;
  let j = 0;
  for (let t = t0; t <= t1 + 1e-6; t += step) {
    while (
      j + 1 < frames.length &&
      Math.abs(frames[j + 1]!.t - t) <= Math.abs(frames[j]!.t - t)
    )
      j++;
    const f = frames[j]!;
    const l = f.lm[LM.LEFT_HIP];
    const r = f.lm[LM.RIGHT_HIP];
    const ok = l && r && l.v >= minVis && r.v >= minVis;
    out.push({
      t: Math.round(t - t0),
      y: ok ? Math.round(((l.y + r.y) / 2) * 10000) / 10000 : null,
    });
  }
  return out;
}

/** Plain text: one `seconds y` pair per line (`nan` when not seen). */
export function hipTraceText(trace: ReturnType<typeof hipTrace>): string {
  return trace
    .map(
      (p) =>
        `${(p.t / 1000).toFixed(1)} ${p.y === null ? 'nan' : p.y.toFixed(4)}`
    )
    .join('\n');
}
