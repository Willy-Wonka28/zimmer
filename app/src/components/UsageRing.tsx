type Props = {
  used: number
  total: number
  size?: number
  /** Hide the "X of Y" label on very narrow headers. */
  compact?: boolean
}

/** Circular usage ring — light track, colored arc filling as charts are used. */
export function UsageRing({ used, total, size = 34, compact = false }: Props) {
  const safeTotal = Math.max(total, 1)
  const clamped = Math.max(0, Math.min(used, safeTotal))
  const radius = (size - 5) / 2
  const circumference = 2 * Math.PI * radius
  const progress = clamped / safeTotal
  const offset = circumference * (1 - progress)
  const low = safeTotal - clamped <= 2

  return (
    <span
      className="inline-flex items-center gap-2"
      title={`${clamped} of ${safeTotal} free charts used`}
      aria-label={`${clamped} of ${safeTotal} free charts used`}
    >
      <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--line)"
            strokeWidth={3.5}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={low ? 'var(--down)' : 'var(--blue)'}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 420ms cubic-bezier(0.23, 1, 0.32, 1), stroke 200ms linear' }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-medium tabular-nums text-ink">
          {clamped}
        </span>
      </span>
      <span className={`text-[11.5px] leading-tight text-muted ${compact ? 'hidden sm:block' : ''}`}>
        <span className="block font-medium text-ink">
          {clamped} of {safeTotal}
        </span>
        <span className="block text-[10.5px] text-faint">charts used</span>
      </span>
    </span>
  )
}
