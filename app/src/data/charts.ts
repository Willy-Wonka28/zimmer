export type SeriesColor = 'blue' | 'violet' | 'pink' | 'teal' | 'indigo' | 'orange' | 'cyan' | 'up' | 'down' | `#${string}`
export type SourceKind = 'coingecko' | 'geckoterminal'

export type ChartSeries = { label: string; color: SeriesColor; image?: string; values: number[] }
export type ChartCandle = { t: number; o: number; h: number; l: number; c: number; v?: number }
export type ChartBubble = { label: string; x: number; y: number; r: number; color: SeriesColor; image?: string }
export type ChartRaceFrame = { label: string; items: { label: string; value: number; color: SeriesColor; image?: string }[] }

export type ChartSpec = {
  id: string
  title: string
  image?: string
  caption?: string
  timestamps?: number[]
  window?: string
  bubbleMetric?: string
  source: string
  sourceKind: SourceKind
  kind: 'line' | 'area' | 'bar' | 'bubble' | 'candlestick'
  unit: 'usd' | 'pct' | 'usdCompact' | 'count'
  xLabels: string[]
  series: ChartSeries[]
  /** Real OHLCV candles when the source supplied them. */
  candles?: ChartCandle[]
  /** Bubble-cluster points: x = 24h %, y = volume, r = market cap/reserve. */
  bubbles?: ChartBubble[]
  /** Bar-chart race frames, one per time step. */
  frames?: ChartRaceFrame[]
  insight?: {
    deltaPct: number | null
    direction: string
    extreme: number
    sharpMove: boolean
    maxCandleMovePct?: number
    sharpMoveIndex?: number
  }
}

/** Deterministic random walk, so the same prompt always draws the same chart. */
export function walk(seed: number, n: number, start: number, vol: number, drift = 0): number[] {
  let s = seed
  const rand = () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
  const out: number[] = [start]
  for (let i = 1; i < n; i++) {
    const prev = out[i - 1]
    const shock = (rand() - 0.5) * 2 * vol + drift
    out.push(Math.max(prev * (1 + shock), start * 0.05))
  }
  return out
}

export function toPct(values: number[]): number[] {
  const base = values[0]
  return values.map((v) => ((v - base) / base) * 100)
}

export function dayLabels(n: number, endDay = 14, month = 'Jun'): string[] {
  const out: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = endDay - i
    out.push(d > 0 ? `${month} ${d}` : `May ${31 + d}`)
  }
  return out
}

export const HERO_CHART: ChartSpec = {
  id: 'hero',
  title: 'SOL vs JUP — 30 days',
  source: 'CoinGecko — % change',
  sourceKind: 'coingecko',
  kind: 'line',
  unit: 'pct',
  xLabels: dayLabels(30),
  series: [
    { label: 'SOL', color: 'violet', values: toPct(walk(11, 30, 146, 0.035, 0.004)) },
    { label: 'JUP', color: '#117733', values: toPct(walk(31, 30, 0.94, 0.05, 0.006)) },
  ],
}

export const EMBED_CHART: ChartSpec = {
  id: 'embed',
  title: 'SOL / USDC pool volume — 7 days',
  source: 'GeckoTerminal — Raydium pool',
  sourceKind: 'geckoterminal',
  kind: 'bar',
  unit: 'usdCompact',
  xLabels: ['Jun 8', 'Jun 9', 'Jun 10', 'Jun 11', 'Jun 12', 'Jun 13', 'Jun 14'],
  series: [{ label: 'Volume', color: 'teal', values: [18.2e6, 22.4e6, 15.9e6, 31.7e6, 27.3e6, 38.1e6, 29.6e6] }],
}
