/**
 * Chart → SVG. The single source of truth for exported GIF/MP4 artwork.
 *
 * The website draws with React/SVG; exports should look like the website, not
 * like a different chart. This renderer mirrors the live chart's layout,
 * colours, axes, legend and attribution so both media formats stay on-brand.
 */

const W = 1280
const H = 720
const PAD = { left: 86, right: 84, top: 152, bottom: 110 }

const COLORS: Record<string, string> = {
  blue: '#3554f5',
  violet: '#7c4dff',
  pink: '#e8488a',
  teal: '#16c79a',
  up: '#0f9f78',
  down: '#e0475b',
  ink: '#0e1116',
  muted: '#5a6170',
  faint: '#8a91a0',
  line: '#e7e6ec',
  bg: '#fcfbfc',
  surface: '#ffffff',
}

export type ChartLike = {
  id?: string
  title?: string
  source?: string
  sourceKind?: string
  kind?: string
  unit?: string
  xLabels?: string[]
  series?: Array<{ label?: string; color?: string; values?: number[] }>
  candles?: Array<{ t?: number; o: number; h: number; l: number; c: number; v?: number }>
  bubbles?: Array<{ label?: string; x: number; y: number; r: number; color?: string }>
  frames?: Array<{ label?: string; items?: Array<{ label?: string; value: number; color?: string; image?: string }> }>
  insight?: { deltaPct?: number; sharpMove?: boolean; maxCandleMovePct?: number }
  values?: number[]
}

export type AttributionLike = { text?: string; source?: string }

export type FrameOptions = {
  /** 0 = nothing drawn, 1 = complete chart. */
  progress?: number
  width?: number
  height?: number
  /** Split artwork so exports can rasterise the static parts once. */
  layer?: 'full' | 'background' | 'series'
}

/** Exported layout, so animated exporters can mask the series layer cheaply. */
export const CHART_LAYOUT = { left: PAD.left, right: W - PAD.right, top: PAD.top, bottom: H - PAD.bottom }

/** Render one chart frame as SVG. The same SVG is rasterised for GIF and MP4. */
export function renderChartSvg(chart: ChartLike = {}, attribution?: AttributionLike, opts: FrameOptions = {}) {
  const c = normalizeChart(chart)
  const progress = Math.max(0, Math.min(1, opts.progress ?? 1))
  const layer = opts.layer ?? 'full'
  const width = opts.width ?? W
  const height = opts.height ?? H
  const vb = `0 0 ${W} ${H}`
  const font = `Inter, 'Segoe UI', Arial, sans-serif`
  const mono = `'JetBrains Mono', Consolas, monospace`
  const serif = `Georgia, 'Times New Roman', serif`

  const { min, max, ticks } = scale(c)
  const band = c.kind === 'bar' || c.kind === 'bubble' || c.kind === 'candlestick'
  const n = Math.max(c.xLabels.length, c.series[0]?.values?.length ?? 0, 1)
  const x0 = PAD.left
  const x1 = W - PAD.right
  const y0 = PAD.top
  const y1 = H - PAD.bottom
  const plotW = x1 - x0
  const plotH = y1 - y0
  const x = (i: number) => x0 + (band ? ((i + 0.5) / n) * plotW : (i / Math.max(n - 1, 1)) * plotW)
  const y = (v: number) => y1 - ((v - min) / (max - min || 1)) * plotH

  const primary = c.series[0] ?? { values: [] }
  const values = primary.values
  const last = values[values.length - 1] ?? 0
  const first = values[0] ?? last
  const change = c.unit === 'pct' ? last : first ? ((last - first) / first) * 100 : 0
  const up = change >= 0
  const isRace = c.kind === 'bar' && (c.frames?.length ?? 0) > 1
  const bubbles = c.bubbles ?? []
  const finalFrame = isRace ? c.frames![c.frames!.length - 1] : null
  const leader = finalFrame?.items?.[0]
  // For a multi-series % comparison the headline is the primary's change;
  // the second line names the other series instead of repeating the same %.
  const secondary = c.series[1]
  const secondaryLast = secondary?.values?.[(secondary.values?.length ?? 0) - 1]
  const secondaryLine = c.kind === 'bubble'
    ? '24h change vs volume'
    : isRace
      ? `${leader?.label ?? 'Leader'} leads`
      : c.unit === 'pct' && Number.isFinite(secondaryLast)
        ? `${secondary?.label || 'Series'} ${secondaryLast! >= 0 ? '+' : ''}${secondaryLast!.toFixed(1)}%`
        : `${up ? '+' : ''}${change.toFixed(1)}% over period`
  const secondaryUp = c.kind === 'bubble' || isRace
    ? true
    : c.unit === 'pct' && Number.isFinite(secondaryLast)
      ? secondaryLast! >= 0
      : up
  const headline = c.kind === 'bubble'
    ? `${bubbles.length} movers`
    : isRace && leader
      ? formatValue(leader.value, c.unit, true)
      : formatValue(last, c.unit)
  const clipId = `reveal-${Math.round(progress * 1000)}`
  const bubbleAxis = c.kind === 'bubble' ? bubbleScale(bubbles, { x0, x1, y1, plotW, plotH }) : null

  const parts: string[] = []
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vb}" role="img">`)
  parts.push(`<defs><clipPath id="${clipId}"><rect x="${x0}" y="${y0}" width="${isRace ? plotW : plotW * progress}" height="${plotH}"/></clipPath></defs>`)
  if (layer !== 'series') {
  parts.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="26" fill="${COLORS.bg}" stroke="${COLORS.line}"/>`)

  // Header.
  parts.push(
    `<text x="${x0}" y="66" font-family="${font}" font-size="31" font-weight="700" letter-spacing="-0.7" fill="${COLORS.ink}">${esc(
      c.title || 'Zimmer chart',
    )}</text>`,
  )
  parts.push(
    `<text x="${x0}" y="96" font-family="${font}" font-size="14" fill="${COLORS.faint}">${esc(c.source || '')}</text>`,
  )
  parts.push(
    `<text x="${x1}" y="66" text-anchor="end" font-family="${mono}" font-size="27" font-weight="600" fill="${COLORS.ink}">${esc(
      headline,
    )}</text>`,
  )
  parts.push(
    `<text x="${x1}" y="94" text-anchor="end" font-family="${font}" font-size="14" font-weight="600" fill="${
      secondaryUp ? COLORS.up : COLORS.down
    }">${esc(secondaryLine)}</text>`,
  )

  // Legend (multi-series only; races label their own bars).
  if (c.series.length > 1 && !isRace && c.kind !== 'bubble') {
    let lx = x1
    for (const s of [...c.series].reverse()) {
      const label = s.label || 'Series'
      const tw = Math.max(28, label.length * 8)
      lx -= tw + 24
      parts.push(
        `<line x1="${lx}" x2="${lx + 14}" y1="124" y2="124" stroke="${colorOf(s.color)}" stroke-width="3" stroke-linecap="round"/>`,
      )
      parts.push(
        `<text x="${lx + 20}" y="128" font-family="${font}" font-size="13" fill="${COLORS.muted}">${esc(label)}</text>`,
      )
    }
  }

  // Grid + y labels. Bubble and bar-race charts draw their own axes.
  if (c.kind === 'bubble' && bubbleAxis) {
    for (const t of bubbleAxis.yTicks) {
      parts.push(`<line x1="${x0}" x2="${x1}" y1="${t.y}" y2="${t.y}" stroke="${COLORS.line}" stroke-dasharray="3 5"/>`)
      parts.push(
        `<text x="${x0 - 14}" y="${t.y + 4}" text-anchor="end" font-family="${mono}" font-size="12" fill="${COLORS.faint}">${esc(
          formatValue(t.value, c.unit, true),
        )}</text>`,
      )
    }
    for (const t of bubbleAxis.xTicks) {
      parts.push(`<line x1="${t.x}" x2="${t.x}" y1="${y0}" y2="${y1}" stroke="${COLORS.line}" stroke-dasharray="3 6" opacity="0.7"/>`)
      parts.push(
        `<text x="${t.x}" y="${y1 + 26}" text-anchor="middle" font-family="${mono}" font-size="12" fill="${COLORS.faint}">${esc(
          `${t.value > 0 ? '+' : ''}${t.value.toFixed(0)}%`,
        )}</text>`,
      )
    }
  } else if (!isRace) {
    for (const t of ticks) {
      const ty = y(t)
      parts.push(`<line x1="${x0}" x2="${x1}" y1="${ty}" y2="${ty}" stroke="${COLORS.line}" stroke-dasharray="3 5"/>`)
      parts.push(
        `<text x="${x0 - 14}" y="${ty + 4}" text-anchor="end" font-family="${mono}" font-size="12" fill="${COLORS.faint}">${esc(
          formatValue(t, c.unit, true),
        )}</text>`,
      )
    }
  }
  }

  // Series art.
  if (layer !== 'background') {
  parts.push(`<g clip-path="url(#${clipId})">`)
  if (c.kind === 'bar' && c.frames?.length) {
    parts.push(renderBarRace(c, progress, { x0, y0, x1, y1, plotW, plotH, font, mono }))
  } else if (c.kind === 'bar') {
    const bw = (plotW / n) * 0.62
    for (let i = 0; i < values.length; i++) {
      const top = y(values[i])
      const h = Math.max(0, y1 - top) * progress
      if (h <= 0) continue
      parts.push(
        `<rect x="${x(i) - bw / 2}" y="${y1 - h}" width="${bw}" height="${h}" rx="4" fill="${colorOf(primary.color)}"/>`,
      )
    }
  } else if (c.kind === 'bubble') {
    parts.push(renderBubbles(c, { x0, x1, y0, y1, plotW, plotH, font, axis: bubbleAxis }))
  } else if (c.kind === 'candlestick') {
    parts.push(renderCandles(c, { x, y, n, plotW, font }))
  } else {
    for (const s of c.series) {
      const d = (s.values ?? [])
        .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(2)},${y(v).toFixed(2)}`)
        .join(' ')
      if (!d) continue
      if (c.kind === 'area') {
        parts.push(`<path d="${d} L${x1},${y1} L${x0},${y1} Z" fill="${colorOf(s.color)}" opacity="0.1"/>`)
      }
      parts.push(
        `<path d="${d}" fill="none" stroke="${colorOf(s.color)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
      )
    }
    const lead = leadPoint(values, progress, x, y)
    if (lead) {
      parts.push(`<circle cx="${lead.x}" cy="${lead.y}" r="6" fill="${COLORS.surface}" stroke="${colorOf(primary.color)}" stroke-width="3"/>`)
    }
  }
  parts.push(`</g>`)
  }

  if (layer !== 'series') {
  // X labels. Bubbles and races carry their own axis/step labels.
  if (!isRace && c.kind !== 'bubble') {
  const labelIndexes = sampleIndexes(n, 5)
  for (const i of labelIndexes) {
    const label = c.xLabels[i]
    if (!label) continue
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'
    parts.push(
      `<text x="${x(i)}" y="${y1 + 28}" text-anchor="${anchor}" font-family="${mono}" font-size="12" fill="${COLORS.faint}">${esc(
        label,
      )}</text>`,
    )
  }
  }

  // Footer: Zimmer + exact attribution wording.
  parts.push(`<line x1="${x0}" x2="${x1}" y1="${H - 58}" y2="${H - 58}" stroke="${COLORS.line}"/>`)
  parts.push(
    `<text x="${x0}" y="${H - 24}" font-family="${serif}" font-size="24" fill="${COLORS.ink}">Zimmer</text>`,
  )
  const attributionText =
    attribution?.text ??
    (attribution?.source === 'geckoterminal' ? 'Powered by GeckoTerminal' : 'Powered by CoinGecko')
  parts.push(
    `<text x="${x1}" y="${H - 24}" text-anchor="end" font-family="${font}" font-size="13" fill="${COLORS.faint}">${esc(
      attributionText.replace(/^Zimmer;\s*/i, ''),
    )}</text>`,
  )
  }

  parts.push(`</svg>`)
  return parts.join('')
}

function normalizeChart(chart: ChartLike): Required<Pick<ChartLike, 'title' | 'source' | 'kind' | 'unit'>> & ChartLike {
  const values = chart.values ?? chart.series?.[0]?.values ?? []
  const series =
    chart.series?.length || !values.length
      ? chart.series ?? []
      : [{ label: chart.title || 'Series', color: 'blue', values }]
  const labels = chart.xLabels?.length ? chart.xLabels : values.map((_, i) => String(i + 1))
  return {
    ...chart,
    title: chart.title ?? 'Zimmer chart',
    source: chart.source ?? '',
    kind: chart.kind ?? 'line',
    unit: chart.unit ?? 'usd',
    series: series.length ? series : [{ label: 'Series', color: 'blue', values: [0, 1] }],
    xLabels: labels,
  }
}

function scale(chart: ChartLike) {
  let all = chart.series?.flatMap((s) => s.values ?? []) ?? []
  if (chart.kind === 'candlestick') {
    const candles = chart.candles?.length ? chart.candles : synthesizeCandles(chart.series?.[0]?.values ?? [])
    all = [...all, ...candles.flatMap((cc) => [cc.h, cc.l])]
  }
  if (chart.kind === 'bubble' && chart.bubbles?.length) all = chart.bubbles.map((b) => b.y)
  if (!all.length) all = [0, 1]
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  const floorAtZero = chart.kind === 'bar' || chart.kind === 'bubble'
  const pad = (hi - lo) * 0.12 || 1
  lo = floorAtZero ? 0 : lo - pad
  hi += pad
  const step = niceStep((hi - lo) / 4)
  const ticks: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(Number(t.toPrecision(10)))
  if (!ticks.length) ticks.push(lo, hi)
  return { min: lo, max: hi, ticks }
}

function renderCandles(chart: ChartLike, ctx: any) {
  const { x, y, n, plotW, font } = ctx
  const candles = chart.candles?.length ? chart.candles : synthesizeCandles(chart.series?.[0]?.values ?? [])
  const cw = Math.max(3, (plotW / n) * 0.52)
  return candles
    .map((c: any, i: number) => {
      const upCandle = c.c >= c.o
      const color = upCandle ? COLORS.up : COLORS.down
      const bodyTop = y(Math.max(c.o, c.c))
      const bodyH = Math.max(1.5, Math.abs(y(c.o) - y(c.c)))
      return `<g><line x1="${x(i)}" x2="${x(i)}" y1="${y(c.h)}" y2="${y(c.l)}" stroke="${color}" stroke-width="1.2"/><rect x="${
        x(i) - cw / 2
      }" y="${bodyTop}" width="${cw}" height="${bodyH}" rx="1" fill="${color}"/></g>`
    })
    .join('')
}

function bubbleScale(bubbles: Array<{ x: number; y: number; r: number }>, ctx: any) {
  const { x0, x1, y1, plotH } = ctx
  const xs = bubbles.map((b) => b.x)
  let xMin = Math.min(...xs, 0)
  let xMax = Math.max(...xs, 0)
  if (xMin === xMax) {
    xMin -= 1
    xMax += 1
  }
  const pad = (xMax - xMin) * 0.18 || 1
  xMin -= pad
  xMax += pad
  const maxY = Math.max(...bubbles.map((b) => b.y), 1)
  const innerL = x0 + 24
  const innerR = x1 - 24
  const bx = (v: number) => innerL + ((v - xMin) / (xMax - xMin || 1)) * (innerR - innerL)
  const by = (v: number) => y1 - (v / maxY) * plotH
  const xTicks = [0, 1, 2, 3, 4].map((i) => {
    const value = xMin + (i / 4) * (xMax - xMin)
    return { value, x: bx(value) }
  })
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ value: maxY * f, y: y1 - f * plotH }))
  return { bx, by, xTicks, yTicks, maxY }
}

function renderBubbles(chart: ChartLike, ctx: any) {
  const { x0, x1, y0, y1, plotW, plotH, font } = ctx
  const bubbles = chart.bubbles ?? []
  if (!bubbles.length) return ''
  const axis = ctx.axis ?? bubbleScale(bubbles, { x0, x1, y1, plotH })
  const { bx, by } = axis
  const maxR = Math.max(...bubbles.map((b) => b.r), 1)
  const br = (v: number) => 6 + Math.sqrt(Math.max(v, 0) / maxR) * 30
  const zero = bx(0)
  const out = [
    `<line x1="${x0}" x2="${x1}" y1="${y1}" y2="${y1}" stroke="${COLORS.line}"/>`,
    `<line x1="${zero}" x2="${zero}" y1="${y0}" y2="${y1}" stroke="${COLORS.faint}" stroke-dasharray="3 4" opacity="0.5"/>`,
  ]
  for (const b of bubbles) {
    const r = br(b.r)
    const cx = Math.min(x1 - r, Math.max(x0 + r, bx(b.x)))
    const cy = Math.min(y1 - r, Math.max(y0 + r, by(b.y)))
    out.push(
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colorOf(b.color)}" fill-opacity="0.22" stroke="${colorOf(
        b.color,
      )}" stroke-width="1.4"/>`,
    )
    const label = b.label || ''
    const size = Math.min(11, Math.max(7, (r * 1.7) / Math.max(label.length, 2)))
    out.push(
      `<text x="${cx}" y="${cy + size * 0.35}" text-anchor="middle" font-family="${font}" font-size="${size.toFixed(
        1,
      )}" font-weight="600" fill="${COLORS.ink}" opacity="0.9">${esc(label)}</text>`,
    )
  }
  return out.join('')
}

function renderBarRace(chart: ChartLike, progress: number, ctx: any) {
  const { x0, y0, y1, plotW, font, mono } = ctx
  const frames = chart.frames ?? []
  if (!frames.length) return ''
  const fi = Math.min(frames.length - 1, Math.floor(progress * frames.length))
  const frame = frames[fi]
  const items = (frame.items ?? []).slice(0, 10)
  const maxValue = Math.max(...frames.flatMap((f) => f.items?.map((i) => i.value) ?? []), 1)
  const rowH = (y1 - y0) / Math.max(items.length, 1)
  const r = Math.min(11, Math.max(7, rowH * 0.28))
  const gutter = 94
  const maxBar = plotW - gutter - 88
  return items
    .map((item, rank) => {
      const width = Math.max(4, (item.value / maxValue) * maxBar)
      const stroke = colorOf(item.color)
      const cx = x0 + r + 2
      const cy = y0 + rank * rowH + rowH * 0.5
      const clipId = `svg-race-clip-${rank}`
      const avatar = item.image
        ? `<defs><clipPath id="${clipId}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath></defs><image href="${esc(item.image)}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice"/>`
        : `<text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-family="${font}" font-size="9" font-weight="700" fill="${stroke}">${esc((item.label || '').slice(0, 2))}</text>`
      return `<g><rect x="${x0}" y="${y0 + rank * rowH + rowH * 0.16}" width="${plotW}" height="${
        rowH * 0.68
      }" rx="4" fill="${COLORS.line}" opacity="0.35"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${COLORS.surface}"/>${avatar}<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${stroke}" stroke-width="1"/><rect x="${x0 + gutter}" y="${
        y0 + rank * rowH + rowH * 0.16
      }" width="${width}" height="${rowH * 0.68}" rx="4" fill="${stroke}"/><text x="${cx + r + 8}" y="${
        cy + 4
      }" font-family="${font}" font-size="13" font-weight="600" fill="${COLORS.ink}">${esc(
        item.label || '',
      )}</text><text x="${x0 + gutter + width + 8}" y="${
        cy + 4
      }" font-family="${mono}" font-size="12" fill="${COLORS.muted}">${esc(formatValue(item.value, chart.unit, true))}</text></g>`
    })
    .join('')
}

function leadPoint(values: number[], progress: number, x: (i: number) => number, y: (v: number) => number) {
  if (!values.length) return null
  const reveal = progress * (values.length - 1)
  const whole = Math.min(values.length - 1, Math.floor(reveal))
  const frac = Math.max(0, Math.min(1, reveal - whole))
  if (whole >= values.length - 1) return { x: x(whole), y: y(values[whole]) }
  return {
    x: x(whole) + (x(whole + 1) - x(whole)) * frac,
    y: y(values[whole]) + (y(values[whole + 1]) - y(values[whole])) * frac,
  }
}

function sampleIndexes(n: number, count: number) {
  if (n <= count) return Array.from({ length: n }, (_, i) => i)
  const out: number[] = []
  for (let i = 0; i < count; i++) out.push(Math.round((i / (count - 1)) * (n - 1)))
  return [...new Set(out)]
}

function synthesizeCandles(closes: number[]) {
  return closes.map((close, i) => {
    const open = i === 0 ? close * 0.995 : closes[i - 1]
    return { t: i, o: open, h: Math.max(open, close) * 1.012, l: Math.min(open, close) * 0.988, c: close, v: 0 }
  })
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p
}

function formatValue(v: number, unit = 'usd', axis = false): string {
  if (!Number.isFinite(v)) v = 0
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
  if (Math.abs(v) >= 1000)
    return `$${axis ? `${(v / 1000).toFixed(0)}K` : v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  if (Math.abs(v) >= 1) return `$${v.toFixed(2)}`
  if (Math.abs(v) >= 0.01) return `$${v.toFixed(3)}`
  return `$${v.toPrecision(3)}`
}

function colorOf(c = 'blue') {
  return COLORS[c] ?? COLORS.blue
}

function esc(value: string) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
