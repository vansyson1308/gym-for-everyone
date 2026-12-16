/** Meaning by shape as well as colour (docs/DESIGN.md §2). */
export type Tone = 'ok' | 'attention' | 'danger' | 'info' | 'muted';

export function StatusIcon({ tone, size = 28 }: { tone: Tone; size?: number }) {
  const color = `var(--c-${tone === 'muted' ? 'text-muted' : tone})`;
  const common = {
    'width': size,
    'height': size,
    'viewBox': '0 0 24 24',
    'aria-hidden': true,
  } as const;
  if (tone === 'danger') {
    return (
      <svg {...common} className="icon">
        <polygon
          points="7,1 17,1 23,7 23,17 17,23 7,23 1,17 1,7"
          fill={color}
        />
        <path
          d="M8 8 L16 16 M16 8 L8 16"
          stroke="var(--c-background)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (tone === 'attention') {
    return (
      <svg {...common} className="icon">
        <polygon points="12,1 23,22 1,22" fill={color} />
        <path
          d="M12 8 L12 14"
          stroke="var(--c-background)"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="12" cy="18" r="1.7" fill="var(--c-background)" />
      </svg>
    );
  }
  return (
    <svg {...common} className="icon">
      <circle cx="12" cy="12" r="11" fill={color} />
      {tone === 'ok' ? (
        <path
          d="M6.5 12.5 L10.5 16.5 L17.5 8.5"
          stroke="var(--c-background)"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="12" cy="12" r="3" fill="var(--c-background)" />
      )}
    </svg>
  );
}
