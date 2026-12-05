import React, { useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

import type { ChartSpec, SeriesColor } from '../data/charts'

type Props = {
  chart: ChartSpec
  compact?: boolean
  /** Change it to replay the draw-in animation. */
  replayKey?: number
}

const W = 600
const EASE = [0.23, 1, 0.32, 1] as const

export function LiveChart({ chart, compact = false, replayKey = 0 }: Props) {
  const reduce = useReducedMotion()
  const H = compact ? 150 : 260
  const [hover, setHover] = useState<number | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  const n = chart.xLabels.length
  const { min, max, ticks } = useMemo(() => scale(chart), [chart])
  const y = (v: number) => H - ((v - min) / (max - min)) * H
  const x = (i: number) => (chart.kind === 'bar' ? ((i + 0.5) / n) * W : (i / Math.max(n - 1, 1)) * W)

  const primary = chart.series[0]
  const last = primary.values[n - 1]
  const first = primary.values[0]
  const change = chart.unit === 'pct' ? last : ((last - first) / first) * 100
  const up = change >= 0
  const drawDur = reduce ? 0 : compact ? 0.7 : 0.95

  const onMove = (e: React.MouseEvent) => {
    const r = boxRef.current?.getBoundingClientRect()
    if (!r) return
    const t = (e.clientX - r.left) / r.width
    const i = chart.kind === 'bar' ? Math.floor(t * n) : Math.round(t * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, i)))
  }

  const shownIndex = hover ?? n - 1

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className={`font-semibold tracking-[-0.01em] text-ink ${compact ? 'text-[14px]' : 'text-[16px]'}`}>
            {chart.title}
          </p>
          <p className="mt-0.5 text-[12px] text-faint">{chart.source}</p>
        </div>
        {!compact && (
          <div className="text-right">
            <p className="font-mono text-[18px] font-medium tabular-nums text-ink">
              {format(primary.values[shownIndex], chart.unit)}
            </p>
            <p className={`text-[12px] font-medium tabular-nums ${up ? 'text-teal' : 'text-down'}`}>
              {hover === null ? `${up ? '+' : ''}${change.toFixed(1)}% over period` : chart.xLabels[shownIndex]}
            </p>
          </div>
        )}
      </div>

      <div className={`relative ${compact ? 'mt-3' : 'mt-5'} flex gap-3`}>
        <div
          ref={boxRef}
          className="relative min-w-0 flex-1"
          style={{ height: H }}
          onMouseMove={compact ? undefined : onMove}
          onMouseLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
            {ticks.map((t) => (
              <line
                key={t}
                x1={0}
                x2={W}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--line)"
                strokeDasharray={t === 0 && chart.unit === 'pct' ? undefined : '3 4'}
                vectorEffect="non-scaling-stroke"
              />
            ))}

            <g key={replayKey}>
              {chart.kind === 'bar' &&
                primary.values.map((v, i) => {
                  const bw = (W / n) * 0.62
                  const top = y(v)
                  return (
                    <motion.rect
                      key={i}
                      x={x(i) - bw / 2}
                      width={bw}
                      y={top}
                      height={H - top}
                      rx={3}
                      fill={colorVar(primary.color)}
                      opacity={hover === null || hover === i ? 1 : 0.35}
                      style={{ transformOrigin: `${x(i)}px ${H}px`, transformBox: 'view-box' }}
                      initial={{ scaleY: reduce ? 1 : 0 }}
                      animate={{ scaleY: 1 }}
                      transition={{ duration: reduce ? 0 : 0.45, delay: reduce ? 0 : Math.min(i * 0.04, 0.4), ease: EASE }}
                    />
                  )
                })}

              {chart.kind !== 'bar' &&
                chart.series.map((s, si) => {
                  const d = s.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(' ')
                  return (
                    <g key={s.label}>
                      {chart.kind === 'area' && (
                        <motion.path
                          d={`${d} L${W},${H} L0,${H} Z`}
                          fill={colorVar(s.color)}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 0.1 }}
                          transition={{ duration: reduce ? 0 : 0.3, delay: reduce ? 0 : drawDur * 0.7, ease: 'easeOut' }}
                        />
                      )}
                      <motion.path
                        d={d}
                        fill="none"
                        stroke={colorVar(s.color)}
                        strokeWidth={compact ? 2 : 2.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        initial={{ pathLength: reduce ? 1 : 0 } as never}
                        animate={{ pathLength: 1 } as never}
                        transition={{ duration: drawDur, delay: reduce ? 0 : si * 0.08, ease: [0.45, 0, 0.2, 1] }}
                      />
                    </g>
                  )
                })}
            </g>

            {hover !== null && chart.kind !== 'bar' && (
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
            )}
          </svg>

          {hover !== null &&
            chart.kind !== 'bar' &&
            chart.series.map((s) => (
              <span
                key={s.label}
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                style={{ left: `${(x(hover) / W) * 100}%`, top: y(s.values[hover]), background: colorVar(s.color) }}
              />
            ))}
        </div>

        {!compact && (
          <div className="relative w-12 shrink-0" style={{ height: H }}>
            {ticks.map((t) => (
              <span
                key={t}
                className="absolute right-0 -translate-y-1/2 font-mono text-[11px] tabular-nums text-faint"
                style={{ top: y(t) }}
              >
                {format(t, chart.unit, true)}
              </span>
            ))}
          </div>
        )}
      </div>

      {!compact && (
        <div className="mt-2 flex justify-between pr-15 font-mono text-[11px] text-faint">
          <span>{chart.xLabels[0]}</span>
          <span className="hidden sm:inline">{chart.xLabels[Math.floor(n / 2)]}</span>
          <span>{chart.xLabels[n - 1]}</span>
        </div>
      )}
      {chart.series.length > 1 && (
        <div className={`flex flex-wrap gap-x-4 gap-y-1 ${compact ? 'mt-3' : 'mt-4'}`}>
          {chart.series.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 text-[12px] text-muted">
              <span className="h-[3px] w-3 rounded-full" style={{ background: colorVar(s.color) }} />
              {s.label}
              {!compact && <span className="font-mono tabular-nums text-ink">{format(s.values[shownIndex], chart.unit)}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function colorVar(c: SeriesColor) {
  return c === 'teal' ? 'var(--teal-bright)' : `var(--${c})`
}

function scale(chart: ChartSpec) {
  const all = chart.series.flatMap((s) => s.values)
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  if (chart.kind === 'bar') lo = 0
  const pad = (hi - lo) * 0.12 || 1
  lo = chart.kind === 'bar' ? 0 : lo - pad
  hi = hi + pad
  const step = niceStep((hi - lo) / 4)
  const ticks: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(Number(t.toPrecision(10)))
  return { min: lo, max: hi, ticks }
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p
}

export function format(v: number, unit: ChartSpec['unit'], axis = false): string {
  if (unit === 'pct') return `${v > 0 && !axis ? '+' : ''}${v.toFixed(axis ? 0 : 1)}%`
  if (unit === 'usdCompact') {
    if (Math.abs(v) >= 1e9) return `$${(v / 1e9).toFixed(1)}B`
    if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(axis ? 0 : 1)}M`
    if (Math.abs(v) >= 1e3) return `$${(v / 1e3).toFixed(0)}K`
    return `$${v.toFixed(0)}`
  }
  if (Math.abs(v) >= 1000) return `$${axis ? (v / 1000).toFixed(0) + 'K' : v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  if (Math.abs(v) >= 1) return `$${v.toFixed(2)}`
  if (Math.abs(v) >= 0.01) return `$${v.toFixed(3)}`
  return `$${v.toPrecision(3)}`
}
