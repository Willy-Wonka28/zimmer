import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

import { packBubbles } from '../../../shared/bubble-layout'
import type { ChartCandle, ChartSpec, SeriesColor } from '../data/charts'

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
  const frames = chart.frames
  const raceRows = frames?.[0]?.items?.length ?? 0
  const H = compact ? 120 : chart.kind === 'bar' && raceRows > 0 ? Math.max(260, Math.min(raceRows, 10) * 36) : 260
  const [hover, setHover] = useState<number | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [frameIndex, setFrameIndex] = useState(0)

  const n = chart.xLabels.length
  const band = chart.kind === 'bar' || chart.kind === 'bubble' || chart.kind === 'candlestick'
  const { min, max, ticks } = useMemo(() => scale(chart), [chart])
  const y = (v: number) => H - ((v - min) / (max - min)) * H
  const x = (i: number) => (!band && chart.timestamps?.length === n && n > 1 ? ((chart.timestamps[i] - chart.timestamps[0]) / (chart.timestamps[n-1] - chart.timestamps[0])) * W : band ? ((i + 0.5) / n) * W : (i / Math.max(n - 1, 1)) * W)

  const primary = chart.series[0]
  const last = primary.values[n - 1]
  const first = primary.values[0]
  const change = first === 0 ? null : chart.unit === 'pct' ? last : ((last - first) / first) * 100
  const up = (change ?? 0) >= 0
  const drawDur = reduce ? 0 : compact ? 0.7 : 0.95

  // Bar-chart race: step through time frames.
  useEffect(() => {
    setFrameIndex(0)
    if (!frames || frames.length < 2 || reduce) return
    const timer = setInterval(() => {
      setFrameIndex((i) => (i + 1) % frames.length)
    }, Math.max(110, Math.min(700, 12000 / frames.length)))
    return () => clearInterval(timer)
  }, [frames, reduce, replayKey])

  const raceFrame = frames?.length ? frames[Math.min(frameIndex, frames.length - 1)] : null

  const onMove = (e: React.MouseEvent) => {
    const r = boxRef.current?.getBoundingClientRect()
    if (!r) return
    const t = (e.clientX - r.left) / r.width
    const i = chart.timestamps && !band ? chart.timestamps.reduce((best,_,idx)=>Math.abs(x(idx)/W-t)<Math.abs(x(best)/W-t)?idx:best,0) : band ? Math.floor(t * n) : Math.round(t * (n - 1))
    setHover(Math.max(0, Math.min(n - 1, i)))
  }

  const shownIndex = hover ?? n - 1

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className={`font-semibold tracking-[-0.01em] text-ink ${compact ? 'text-[14px]' : 'text-[16px]'}`}>
            {chart.image && <img src={chart.image} alt="" className="mr-2 inline-block h-6 w-6 rounded-full object-cover align-middle" />}
            {chart.title}
          </p>
          <p className="mt-0.5 text-[12px] text-faint">
            {chart.source}
            {raceFrame ? ` · ${raceFrame.label}` : ''}
          </p>
        </div>
        <div className="text-right">
          {chart.kind === 'bubble' ? <><p className="font-mono text-ink">{chart.bubbles?.length ?? 0} coins</p><p className="text-[11px] text-muted">{chart.window ?? '24h'} price change</p></> : raceFrame ? (
            <>
              <p className={`font-mono font-medium tabular-nums text-ink ${compact ? 'text-[15px]' : 'text-[18px]'}`}>
                {format(raceFrame.items[0]?.value ?? 0, chart.unit)}
              </p>
              <p className="text-[11px] font-medium text-muted">top · {raceFrame.items[0]?.label}</p>
            </>
          ) : (
            <>
              <p className={`font-mono font-medium tabular-nums text-ink ${compact ? 'text-[15px]' : 'text-[18px]'}`}>
                {format(primary.values[shownIndex], chart.unit)}
              </p>
              <p className={`text-[11px] font-medium tabular-nums ${up ? 'text-teal' : 'text-down'}`}>
                {hover === null ? change === null ? 'Change unavailable' : `${up ? '+' : ''}${change.toFixed(1)}% over period` : chart.xLabels[shownIndex]}
              </p>
            </>
          )}
          {chart.insight?.sharpMove && (
            <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-pink-soft px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-down">
              Sharp move
              {chart.insight.maxCandleMovePct ? ` · ${chart.insight.maxCandleMovePct}%` : ''}
            </span>
          )}
        </div>
      </div>

      <div className={`relative ${compact ? 'mt-3' : 'mt-5'} flex gap-3`}>
        <div
          ref={boxRef}
          className="relative min-w-0 flex-1"
          style={{ height: H }}
          onMouseMove={compact || frames || chart.kind === 'bubble' ? undefined : onMove}
          onMouseLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={chart.kind === 'bubble' ? 'xMidYMid meet' : 'none'} className="absolute inset-0 h-full w-full overflow-visible">
            {!frames && chart.kind !== 'bubble' && ticks.map((t) => (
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
              {chart.kind === 'bar' && frames && (
                <BarRace frames={frames} frame={raceFrame} unit={chart.unit} H={H} reduce={!!reduce} />
              )}

              {chart.kind === 'bar' && !frames &&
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

              {chart.kind === 'bubble' && chart.bubbles?.length && <BubbleClusters chart={chart} H={H} reduce={!!reduce} />}

              {chart.kind === 'candlestick' && (
                <Candles chart={chart} H={H} n={n} reduce={!!reduce} x={x} y={y} hover={hover} />
              )}

              {(chart.kind === 'line' || chart.kind === 'area') &&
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

            {hover !== null && (chart.kind === 'line' || chart.kind === 'area') && (
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
            )}
          </svg>

          {hover !== null &&
            (chart.kind === 'line' || chart.kind === 'area') &&
            chart.series.map((s) => (
              <span
                key={s.label}
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
                style={{ left: `${(x(hover) / W) * 100}%`, top: y(s.values[hover]), background: colorVar(s.color) }}
              />
            ))}
          {hover !== null && !frames && chart.kind !== 'bubble' && (
            <div role="status" className="pointer-events-none absolute z-20 max-w-[240px] rounded-lg border border-line bg-white p-2 text-xs shadow-lg" style={{top:8,left:`${Math.min(64,Math.max(0,x(hover)/W*100))}%`}}>
              <p className="font-semibold text-ink">{chart.xLabels[hover]}</p>
              {chart.kind === 'candlestick' && chart.candles?.[hover] ? <div className="mt-1 space-y-0.5 font-mono">{(['o','h','l','c'] as const).map((key,i)=><p key={key}>{['Open','High','Low','Close'][i]}: {format(chart.candles![hover][key],chart.unit)}</p>)}{chart.candles[hover].v !== undefined && <p>Volume: {format(chart.candles[hover].v!,'usdCompact')}</p>}</div> : chart.series.map(s=><p key={s.label}>{s.label}: {format(s.values[hover],chart.unit)}</p>)}
            </div>
          )}
        </div>

        {!frames && chart.kind !== 'bubble' && (
          <div className={`relative shrink-0 ${compact ? 'w-9' : 'w-12'}`} style={{ height: H }}>
            {ticks.map((t) => (
              <span
                key={t}
                className={`absolute right-0 -translate-y-1/2 font-mono tabular-nums text-faint ${compact ? 'text-[10px]' : 'text-[11px]'}`}
                style={{ top: y(t) }}
              >
                {format(t, chart.unit, true)}
              </span>
            ))}
          </div>
        )}
      </div>

      {chart.kind === 'bubble' ? <p className="mt-2 text-xs text-muted">Size: {chart.bubbleMetric === 'volume' ? '24h volume' : 'market cap'} · colour: {chart.window ?? '24h'} price change</p> : <div className={`flex justify-between font-mono text-faint ${compact ? 'mt-1.5 text-[10px]' : 'mt-2 text-[11px]'}`}>
        <span>{raceFrame ? raceFrame.label : chart.xLabels[0]}</span>
        <span className="hidden sm:inline">
          {frames ? 'historical race · animated' : chart.xLabels[Math.floor(n / 2)]}
        </span>
        <span>{frames ? `${frames.length} frames` : chart.xLabels[n - 1]}</span>
      </div>}
      {chart.series.length > 1 && !frames && (
        <div className={`flex flex-wrap gap-x-4 gap-y-1 ${compact ? 'mt-2' : 'mt-4'}`}>
          {chart.series.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5 text-[12px] text-muted">
              <span className="h-[3px] w-3 rounded-full" style={{ background: colorVar(s.color) }} />
              {s.label}
              <span className="font-mono tabular-nums text-ink">{format(s.values[shownIndex], chart.unit)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function BarRace({
  frames,
  frame,
  unit,
  H,
  reduce,
}: {
  frames: NonNullable<ChartSpec['frames']>
  frame: NonNullable<ChartSpec['frames']>[number] | null
  unit: ChartSpec['unit']
  H: number
  reduce: boolean
}) {
  const clipPrefix = useId().replace(/:/g,'')
  if (!frame) return null
  const maxValue = Math.max(...frames.flatMap((f) => f.items.map((i) => i.value)), 1)
  const items = frame.items.slice(0, 10)
  const rows = Math.max(items.length, 1)
  const rowH = H / rows
  const radius = Math.min(10, Math.max(7, rowH * 0.28))
  const gutter = 84
  const maxBar = W - gutter - 78

  return (
    <g>
      <defs>
        {items.map((item, idx) => (
          <clipPath key={`clip-${item.label}`} id={`${clipPrefix}-race-clip-${idx}`}>
            <circle cx={radius + 2} cy={rowH * 0.5} r={radius} />
          </clipPath>
        ))}
      </defs>
      {items.map((item, rank) => {
        const width = Math.max(4, (item.value / maxValue) * maxBar)
        const strokeColor = colorVar(item.color)
        const cx = radius + 2
        const cy = rowH * 0.5
        return (
          <motion.g
            key={item.label}
            initial={false}
            animate={{ y: rank * rowH }}
            transition={{ duration: reduce ? 0 : 0.6, ease: EASE }}
          >
            <title>{item.label} · {frame.label} · {format(item.value,unit)}</title>
            <rect x={0} y={rowH * 0.16} width={W} height={rowH * 0.68} rx={4} fill="var(--sunken)" opacity={0.35} />
            <circle cx={cx} cy={cy} r={radius} fill="var(--surface)" />
            {item.image ? (
              <image
                href={item.image}
                x={cx - radius}
                y={cy - radius}
                width={radius * 2}
                height={radius * 2}
                clipPath={`url(#${clipPrefix}-race-clip-${rank})`}
                preserveAspectRatio="xMidYMid slice"
              />
            ) : (
              <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize={9} fontWeight={700} fill={strokeColor}>
                {item.label.slice(0, 2)}
              </text>
            )}
            <circle cx={cx} cy={cy} r={radius} fill="none" stroke={strokeColor} strokeWidth={1} />
            <motion.rect
              x={gutter}
              y={rowH * 0.16}
              height={rowH * 0.68}
              rx={4}
              fill={strokeColor}
              animate={{ width }}
              transition={{ duration: reduce ? 0 : 0.6, ease: EASE }}
            />
            <text x={cx + radius + 7} y={rowH * 0.5 + 4} fontSize={11.5} fontWeight={600} fill="var(--ink)">
              {item.label}
            </text>
            <motion.text
              animate={{ x: gutter + width + 7 }}
              y={rowH * 0.5 + 4}
              fontSize={11}
              fontFamily="JetBrains Mono, monospace"
              fill="var(--muted)"
            >
              {format(item.value, unit, true)}
            </motion.text>
          </motion.g>
        )
      })}
    </g>
  )
}

function BubbleClusters({ chart, H, reduce }: { chart: ChartSpec; H: number; reduce: boolean }) {
  const bubbles=chart.bubbles??[]
  const prefix=useId().replace(/:/g,'')
  const packed=useMemo(()=>packBubbles(bubbles.map(b=>b.r),W,H),[bubbles,H])
  return <g>{packed.map(({x,y,r,i})=>{
    const b=bubbles[i],c=b.x>=0?'var(--up)':'var(--down)',logoR=r*.25,logoY=y-r*.42,fs=Math.min(15,r*.28)
    return <motion.g key={`${b.label}-${i}`} initial={{opacity:0,scale:reduce?1:.65}} animate={{opacity:1,scale:1}} transition={{duration:reduce?0:.4,delay:reduce?0:i*.035,ease:EASE}} style={{transformOrigin:`${x}px ${y}px`,transformBox:'view-box'}}>
      <title>{b.label}: {b.x>=0?'+':''}{b.x.toFixed(2)}% ({chart.window??'24h'}) · {format(b.r,'usdCompact')}</title>
      <circle cx={x} cy={y} r={r} fill={c} fillOpacity={.13} stroke={c} strokeWidth={1.6}/>
      <defs><clipPath id={`${prefix}-bubble-${i}`}><circle cx={x} cy={logoY} r={logoR}/></clipPath></defs>
      {b.image && <image href={b.image} x={x-logoR} y={logoY-logoR} width={logoR*2} height={logoR*2} clipPath={`url(#${prefix}-bubble-${i})`} preserveAspectRatio="xMidYMid slice"/>}
      <text x={x} y={y+r*.14} textAnchor="middle" fontSize={Math.min(fs,r*2/Math.max(b.label.length,4)*1.45)} fontWeight={700} fill="var(--ink)">{b.label}</text>
      <text x={x} y={y+r*.48} textAnchor="middle" fontSize={fs} fontWeight={600} fill={c}>{b.x>=0?'+':''}{b.x.toFixed(1)}%</text>
    </motion.g>
  })}</g>
}

function Candles({
  chart,
  H,
  n,
  reduce,
  x,
  y,
  hover,
}: {
  chart: ChartSpec
  H: number
  n: number
  reduce: boolean
  x: (i: number) => number
  y: (v: number) => number
  hover: number | null
}) {
  const real = chart.candles?.length ? chart.candles : synthesizeCandles(chart.series[0].values)
  const cw = (W / n) * 0.52
  const sharpIndex = chart.insight?.sharpMove ? chart.insight.sharpMoveIndex : -1

  return (
    <>
      {real.map((c: ChartCandle, i: number) => {
        const upCandle = c.c >= c.o
        const color = upCandle ? 'var(--teal)' : 'var(--down)'
        const bodyTop = y(Math.max(c.o, c.c))
        const bodyH = Math.max(1.5, Math.abs(y(c.o) - y(c.c)))
        return (
          <g key={i} opacity={hover === null || hover === i ? 1 : 0.5}>
            <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} stroke={color} strokeWidth={1.2} />
            <motion.rect
              x={x(i) - cw / 2}
              y={bodyTop}
              width={cw}
              height={bodyH}
              rx={1}
              fill={color}
              stroke={i === sharpIndex ? 'var(--ink)' : 'none'}
              strokeWidth={i === sharpIndex ? 1.4 : 0}
              initial={{ scaleY: reduce ? 1 : 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: reduce ? 0 : 0.4, delay: reduce ? 0 : Math.min(i * 0.02, 0.4), ease: EASE }}
              style={{ transformOrigin: `${x(i)}px ${bodyTop + bodyH}px`, transformBox: 'view-box' }}
            />
          </g>
        )
      })}
    </>
  )
}

function synthesizeCandles(closes: number[]): ChartCandle[] {
  return closes.map((close, i) => {
    const open = i === 0 ? close * 0.995 : closes[i - 1]
    return {
      t: i,
      o: open,
      h: Math.max(open, close) * 1.012,
      l: Math.min(open, close) * 0.988,
      c: close,
      v: 0,
    }
  })
}

function colorVar(c: SeriesColor) {
  return c === 'teal' ? 'var(--teal-bright)' : `var(--${c})`
}

function scale(chart: ChartSpec) {
  let all = chart.series.flatMap((s) => s.values)
  if (chart.kind === 'candlestick') {
    const candles = chart.candles?.length ? chart.candles : synthesizeCandles(chart.series[0].values)
    all = [...all, ...candles.flatMap((c) => [c.h, c.l])]
  }
  if (chart.kind === 'bubble' && chart.bubbles?.length) {
    all = chart.bubbles.map((b) => b.y)
  }
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  const floorAtZero = chart.kind === 'bar' || chart.kind === 'bubble'
  const pad = (hi - lo) * 0.12 || 1
  lo = floorAtZero ? 0 : lo - pad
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
  if (unit === 'count') {
    if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(axis ? 1 : 2)}M`
    if (Math.abs(v) >= 1e3) return `${(v / 1e3).toFixed(axis ? 0 : 1)}K`
    return Math.round(v).toLocaleString('en-US')
  }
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
