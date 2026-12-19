/**
 * The counting signal of the last 10 s with a mark per shown rep (dashed
 * while the engine still holds it, ADR-0020).
 */
import type { SessionState } from '@gfe/session';
import { SIGNAL_WINDOW_MS } from '@gfe/session';

export function SignalTrace({
  signal,
  t,
  label,
}: {
  signal: SessionState['signal'];
  t: number;
  /** Plain-language name of the measured angle (DESIGN §6.6). */
  label: string;
}) {
  const W = 300;
  const H = 70;
  const rom = signal.rom;
  if (!rom || signal.points.length < 2) {
    return <div className="trace empty" aria-label={label} />;
  }
  const t0 = t - SIGNAL_WINDOW_MS;
  const x = (tm: number) => ((tm - t0) / SIGNAL_WINDOW_MS) * W;
  // Up = top of the movement (start angle), down = bottom (target).
  const lo = Math.min(rom.target, rom.start) - 10;
  const hi = Math.max(rom.target, rom.start) + 10;
  const y = (v: number) => {
    const k = (v - lo) / (hi - lo);
    return rom.start > rom.target ? (1 - k) * H : k * H;
  };
  const d = signal.points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`
    )
    .join(' ');
  return (
    <figure className="trace">
      <figcaption>{label}</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        {signal.pending.map((p, i) => (
          <rect
            key={i}
            x={x(p.startT)}
            y={0}
            width={Math.max(2, x(p.endT) - x(p.startT))}
            height={H}
            className="pending"
          />
        ))}
        <line
          x1={0}
          x2={W}
          y1={y(rom.target)}
          y2={y(rom.target)}
          className="target"
        />
        <path d={d} className="line" />
        {signal.marks.map((m) => (
          <g key={m.n}>
            <line
              x1={x(m.t)}
              x2={x(m.t)}
              y1={0}
              y2={H}
              className={m.held ? 'mark held' : 'mark'}
            />
            <text
              x={x(m.t) + 3}
              y={12}
              className={m.held ? 'markText held' : 'markText'}
            >
              {m.n}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
