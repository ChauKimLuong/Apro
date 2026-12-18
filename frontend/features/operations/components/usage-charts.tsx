export function RingGauge({
  percent,
  size = 64,
  strokeWidth = 6,
  tone = 'primary',
  label,
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
  label?: string;
}) {
  const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  const visualPercent = clamped > 0 ? Math.max(clamped, 1.5) : 0;
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (visualPercent / 100) * circ;

  return (
    <div
      className={`usage-ring-gauge tone-${tone}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          className="usage-ring-track"
        />
        {visualPercent > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circ.toFixed(2)}
            strokeDashoffset={offset.toFixed(2)}
            className="usage-ring-fill"
          />
        )}
      </svg>
      <span>{label ?? `${Math.round(clamped)}%`}</span>
    </div>
  );
}
