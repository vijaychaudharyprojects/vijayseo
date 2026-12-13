export function ScoreGauge({
  score,
  label,
  size = 112,
}: {
  score: number | null;
  label: string;
  size?: number;
}) {
  const safeScore =
    typeof score === 'number' && !Number.isNaN(score)
      ? Math.max(0, Math.min(100, Math.round(score)))
      : null;

  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    safeScore !== null
      ? circumference - (safeScore / 100) * circumference
      : circumference;

  const strokeColor =
    safeScore === null
      ? 'var(--border-strong)'
      : safeScore >= 80
        ? 'var(--success-text)'
        : safeScore >= 55
          ? 'var(--warning-text)'
          : 'var(--danger-text)';

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label={`${label}: ${safeScore !== null ? `${safeScore} out of 100` : 'Unavailable'}`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {safeScore !== null ? safeScore : '—'}
          </span>
          <span className="text-[10px] font-medium text-[var(--text-muted)]">
            / 100
          </span>
        </div>
      </div>
      <span className="mt-2 text-xs font-medium text-[var(--text-secondary)]">
        {label}
      </span>
    </div>
  );
}

export function HorizontalBarList({
  items,
  maxValue,
}: {
  items: { label: string; value: number; displayValue?: string; tone?: 'accent' | 'success' | 'warning' | 'danger' }[];
  maxValue?: number;
}) {
  const computedMax =
    maxValue ?? Math.max(1, ...items.map((item) => item.value));

  const barColorMap = {
    accent: 'var(--accent-primary)',
    success: 'var(--success-text)',
    warning: 'var(--warning-text)',
    danger: 'var(--danger-text)',
  };

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(2, Math.min(100, (item.value / computedMax) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="truncate font-medium text-[var(--text-secondary)]">
                {item.label}
              </span>
              <span className="ml-2 shrink-0 font-mono tabular-nums text-[var(--text-primary)]">
                {item.displayValue ?? item.value}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  backgroundColor: barColorMap[item.tone ?? 'accent'],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SparklineChart({
  values,
  height = 44,
}: {
  values: number[];
  height?: number;
}) {
  if (values.length < 2) return null;
  const width = 220;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((val, idx) => {
      const x = (idx / (values.length - 1)) * width;
      const y = height - 4 - ((val - min) / span) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-11 w-full overflow-visible"
      role="img"
      aria-label="Trend sparkline"
    >
      <polyline
        fill="none"
        stroke="var(--accent-primary)"
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}
