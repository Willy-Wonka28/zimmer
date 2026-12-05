export type SeriesColor = 'blue' | 'violet' | 'pink' | 'teal'
export type SourceKind = 'coingecko' | 'geckoterminal'

export type ChartSpec = {
  id: string
  title: string
  source: string
  sourceKind: SourceKind
  kind: 'line' | 'area' | 'bar' | 'bubble' | 'candlestick'
  unit: 'usd' | 'pct' | 'usdCompact'
  xLabels: string[]
  series: { label: string; color: SeriesColor; values: number[] }[]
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

export function hourLabels(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `${String(i).padStart(2, '0')}:00`)
}

export const TOKENS: Record<
  string,
  { name: string; price: number; vol: number; seed: number; color: SeriesColor; volume: number }
> = {
  SOL: { name: 'Solana', price: 146.2, vol: 0.035, seed: 11, color: 'violet', volume: 2.9e9 },
  BTC: { name: 'Bitcoin', price: 66850, vol: 0.02, seed: 7, color: 'blue', volume: 24e9 },
  ETH: { name: 'Ethereum', price: 3480, vol: 0.025, seed: 23, color: 'blue', volume: 12e9 },
  JUP: { name: 'Jupiter', price: 0.94, vol: 0.05, seed: 31, color: 'teal', volume: 140e6 },
  BONK: { name: 'Bonk', price: 0.0000241, vol: 0.07, seed: 47, color: 'pink', volume: 310e6 },
  WIF: { name: 'dogwifhat', price: 2.41, vol: 0.065, seed: 59, color: 'teal', volume: 420e6 },
  JTO: { name: 'Jito', price: 2.87, vol: 0.05, seed: 73, color: 'pink', volume: 60e6 },
}

export const HERO_CHART: ChartSpec = {
  id: 'hero',
  title: 'SOL vs JUP · 30 days',
  source: 'CoinGecko · % change',
  sourceKind: 'coingecko',
  kind: 'line',
  unit: 'pct',
  xLabels: dayLabels(30),
  series: [
    { label: 'SOL', color: 'violet', values: toPct(walk(11, 30, 146, 0.035, 0.004)) },
    { label: 'JUP', color: 'teal', values: toPct(walk(31, 30, 0.94, 0.05, 0.006)) },
  ],
}

export const EMBED_CHART: ChartSpec = {
  id: 'embed',
  title: 'BONK / SOL pool volume · 7 days',
  source: 'GeckoTerminal · Raydium pool',
  sourceKind: 'geckoterminal',
  kind: 'bar',
  unit: 'usdCompact',
  xLabels: ['Jun 8', 'Jun 9', 'Jun 10', 'Jun 11', 'Jun 12', 'Jun 13', 'Jun 14'],
  series: [{ label: 'Volume', color: 'pink', values: [18.2e6, 22.4e6, 15.9e6, 31.7e6, 27.3e6, 38.1e6, 29.6e6] }],
}

export const GALLERY: { id: string; prompt: string; chart: ChartSpec }[] = [
  {
    id: 'g1',
    prompt: 'Bitcoin price over the last 90 days',
    chart: {
      id: 'g1',
      title: 'BTC · 90 days',
      source: 'CoinGecko · USD',
      sourceKind: 'coingecko',
      kind: 'area',
      unit: 'usd',
      xLabels: dayLabels(45),
      series: [{ label: 'BTC', color: 'blue', values: walk(7, 45, 61200, 0.02, 0.002) }],
    },
  },
  {
    id: 'g2',
    prompt: 'WIF vs BONK vs JTO, % change this month',
    chart: {
      id: 'g2',
      title: 'WIF · BONK · JTO',
      source: 'CoinGecko · % change',
      sourceKind: 'coingecko',
      kind: 'line',
      unit: 'pct',
      xLabels: dayLabels(14),
      series: [
        { label: 'WIF', color: 'teal', values: toPct(walk(59, 14, 2.4, 0.06, 0.006)) },
        { label: 'BONK', color: 'pink', values: toPct(walk(47, 14, 0.000024, 0.07, -0.002)) },
        { label: 'JTO', color: 'violet', values: toPct(walk(73, 14, 2.8, 0.05, 0.001)) },
      ],
    },
  },
  {
    id: 'g3',
    prompt: 'Hourly volume for the JUP/USDC pool today',
    chart: {
      id: 'g3',
      title: 'JUP/USDC · 24h volume',
      source: 'GeckoTerminal · Meteora',
      sourceKind: 'geckoterminal',
      kind: 'bar',
      unit: 'usdCompact',
      xLabels: hourLabels(12).map((_, i) => `${String(i * 2).padStart(2, '0')}:00`),
      series: [{ label: 'Volume', color: 'teal', values: walk(5, 12, 1.2e6, 0.25, 0.01) }],
    },
  },
]
