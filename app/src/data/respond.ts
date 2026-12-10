import { EMBED_CHART, HERO_CHART, TOKENS, dayLabels, hourLabels, toPct, walk, type ChartSpec } from './charts'

export type Message = {
  id: number
  role: 'user' | 'assistant'
  text: string
  status?: string
  phase?: 'fetching' | 'streaming' | 'done'
  chart?: ChartSpec
  decline?: boolean
}

export const SEED_THREAD: Message[] = [
  { id: 1, role: 'user', text: 'Compare SOL and JUP over the last 30 days' },
  {
    id: 2,
    role: 'assistant',
    phase: 'done',
    text: `Over the last 30 days SOL moved ${signed(last(HERO_CHART.series[0].values))} and JUP ${signed(
      last(HERO_CHART.series[1].values),
    )}. Their prices sit on very different scales, so I plotted both as % change.`,
    chart: HERO_CHART,
  },
  { id: 3, role: 'user', text: 'Now show SOL/USDC pool volume this week as bars' },
  {
    id: 4,
    role: 'assistant',
    phase: 'done',
    text: "Here's daily volume for the SOL/USDC Raydium pool from GeckoTerminal. Thursday was the busiest day at $38.1M; the week totals about $183M.",
    chart: EMBED_CHART,
  },
]

const DECLINE = /poem|joke|story|recipe|predict|should i buy|should i sell|send .*sol|sql|database/i

/** Local mirror of the backend pipeline. Replace with POST /api/chat in production. */
export function respond(prompt: string): { text: string; status: string; chart?: ChartSpec; decline?: boolean } {
  if (DECLINE.test(prompt)) {
    return {
      status: 'Checking available data…',
      decline: true,
      text: "I can't chart that from CoinGecko/GeckoTerminal data. Try a Solana token price, market cap or a pool's OHLCV instead.",
    }
  }

  const p = prompt.toUpperCase()
  let found = Object.keys(TOKENS).filter((t) => new RegExp(`\\b${t}\\b`).test(p) || p.includes(TOKENS[t].name.toUpperCase()))
  if (found.length === 0) found = ['SOL']
  found = found.slice(0, 3)

  const days = /24H|TODAY|HOURLY/.test(p) ? 1 : /7 ?D|WEEK/.test(p) ? 7 : /90|QUARTER/.test(p) ? 90 : /YEAR|365/.test(p) ? 365 : 30
  const wantsVolume = /VOLUME|POOL/.test(p)
  const wantsBar = /BAR/.test(p) || wantsVolume
  const points = days === 1 ? 24 : Math.min(days, 45)
  const labels = days === 1 ? hourLabels(24) : dayLabels(points)
  const windowText = days === 1 ? '24 hours' : `${days} days`
  const onChain = wantsVolume || found.some((t) => ['WIF', 'JTO', 'JUP', 'USDC'].includes(t))
  const status = onChain ? 'Reading Solana pools on GeckoTerminal…' : 'Fetching prices from CoinGecko…'

  if (wantsBar) {
    const t = found[0]
    const info = TOKENS[t]
    const values = walk(info.seed + 3, Math.min(points, 14), info.volume / (days === 1 ? 24 : 1), 0.22, 0.01)
    const total = values.reduce((a, b) => a + b, 0)
    const peak = Math.max(...values)
    return {
      status,
      text: `${t} ${wantsVolume ? 'volume' : 'activity'} over the last ${windowText}: about ${compact(total)} in total, peaking at ${compact(peak)}. Source is ${onChain ? 'GeckoTerminal, summed across the top Solana pools' : 'CoinGecko'}.`,
      chart: {
        id: `${t.toLowerCase()}-vol-${days}`,
        title: `${t} volume — ${windowText}`,
        source: onChain ? 'GeckoTerminal — top Solana pools' : 'CoinGecko — USD',
        sourceKind: onChain ? 'geckoterminal' : 'coingecko',
        kind: 'bar',
        unit: 'usdCompact',
        xLabels: labels.slice(-values.length),
        series: [{ label: 'Volume', color: info.color, values }],
      },
    }
  }

  if (found.length > 1) {
    const series = found.map((t, i) => ({
      label: t,
      color: (['violet', 'teal', 'pink'] as const)[i],
      values: toPct(walk(TOKENS[t].seed, points, TOKENS[t].price, TOKENS[t].vol, 0.002)),
    }))
    const best = [...series].sort((a, b) => last(b.values) - last(a.values))[0]
    return {
      status,
      text: `${best.label} led over the last ${windowText} at ${signed(last(best.values))}. ${series
        .filter((s) => s !== best)
        .map((s) => `${s.label} finished ${signed(last(s.values))}`)
        .join(', ')}. Plotted as % change so the scales compare.`,
      chart: {
        id: `${found.join('-').toLowerCase()}-${days}`,
        title: `${found.join(' vs ')} — ${windowText}`,
        source: 'CoinGecko — % change',
        sourceKind: 'coingecko',
        kind: 'line',
        unit: 'pct',
        xLabels: labels,
        series,
      },
    }
  }

  const t = found[0]
  const info = TOKENS[t]
  const values = walk(info.seed, points, info.price, info.vol, 0.003)
  const change = ((last(values) - values[0]) / values[0]) * 100
  return {
    status,
    text: `${info.name} (${t}) is ${signed(change)} over the last ${windowText}, now around ${price(last(values))}. High of the window was ${price(Math.max(...values))}.`,
    chart: {
      id: `${t.toLowerCase()}-${days}`,
      title: `${t} — ${windowText}`,
      source: 'CoinGecko — USD',
      sourceKind: 'coingecko',
      kind: 'area',
      unit: 'usd',
      xLabels: labels,
      series: [{ label: t, color: info.color, values }],
    },
  }
}

function last(v: number[]) {
  return v[v.length - 1]
}
function signed(n: number) {
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`
}
function compact(n: number) {
  return n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${(n / 1e3).toFixed(0)}K`
}
function price(n: number) {
  return n >= 1000 ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}` : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(3)}`
}
