import { createAccountStore } from '../../server/pipeline/quota.ts'

export const SERIES = [100, 104, 99, 130, 128, 145]

export function makeTimestamps(n: number, stepMs = 86_400_000, start = Date.UTC(2026, 0, 1)) {
  return Array.from({ length: n }, (_, i) => start + i * stepMs)
}

export function makeCandles(limit: number, stepMs = 3_600_000) {
  const timestamps = makeTimestamps(limit, stepMs)
  const closes = Array.from({ length: limit }, (_, i) => 100 + i * 0.5)
  return {
    timestamps,
    series: closes,
    candles: closes.map((c, i) => {
      const o = i === 0 ? c : closes[i - 1]
      return { t: timestamps[i], o, h: Math.max(o, c) + 1, l: Math.min(o, c) - 1, c, v: 1000 + i }
    }),
  }
}

/**
 * Deterministic MCP stub. Every registered adapter returns a valid shape for
 * the new fail-closed pipeline; calls are recorded so tests can assert routing.
 */
export function createFakeMcp({ resolve = { solana: 'solana', bitcoin: 'bitcoin', ethereum: 'ethereum' } }: any = {}) {
  const calls: Array<{ tool: string; params: any }> = []
  return {
    model: 'fake-mcp',
    calls,
    async discover() {
      return { tools: [{ name: 'execute' }, { name: 'search_docs' }] }
    },
    async call(tool: string, params: any) {
      calls.push({ tool, params })
      switch (tool) {
        case 'resolve_category': return {category:params.query,name:params.query}
        case 'resolve_coin': {
          const key = String(params.query ?? '').toLowerCase()
          const id = resolve[key]
          return id ? { coinId: id, assetName: id } : { coinId: null, reason: 'not_found' }
        }
        case 'get_coin_market_chart':
        case 'get_token_holders_chart': {
          const timestamps = makeTimestamps(6)
          return {
            assetName: 'Solana',
            series: SERIES,
            timestamps,
            xLabels: timestamps.map((t) => new Date(t).toISOString().slice(0, 10)),
          }
        }
        case 'get_pool_volume': {
          const n = Math.max(2, Number(params.days ?? 7))
          const timestamps = makeTimestamps(n)
          return { series: Array.from({ length: n }, (_, i) => 100 + i), timestamps }
        }
        case 'get_coin_ohlc':
        case 'get_pool_ohlcv': {
          const candles = makeCandles(Number(params.limit ?? 48), params.timeframe === '1d' ? 86_400_000 : 3_600_000)
          return { assetName: 'Bitcoin', ...candles }
        }
        case 'get_coins_market_chart': {
          const ids: string[] = Array.isArray(params.coins)
            ? params.coins
            : Array.from({ length: Number(params.limit ?? 2) }, (_, i) => `coin-${i}`)
          const step=({'1h':3600000,'4h':14400000,'12h':43200000,'1d':86400000})[params.granularity??(params.days<=7?'4h':'1d')]
          const timestamps = makeTimestamps(6,step)
          const rows = ids.map((id, i) => ({
            id,
            label: id.toUpperCase(),
            symbol: id.toUpperCase(),
            image: undefined,
            values: SERIES.map((v) => v + i * 10),
            timestamps,
            points: timestamps.map((t, j) => [t, SERIES[j] + i * 10]),
          }))
          return {
            series: rows,
            seriesList: rows,
            timestamps,
            xLabels: timestamps.map((t) => new Date(t).toISOString().slice(0, 10)),
          }
        }
        case 'get_coin_bubbles': {
          const ids: string[] = Array.isArray(params.coins)
            ? params.coins
            : Array.from({ length: Number(params.limit ?? 2) }, (_, i) => `coin-${i}`)
          const bubbles = ids.map((id, i) => ({
            label: id.toUpperCase(),
            id,
            x: i % 2 ? -5.5 : 8.25,
            y: 1_000_000 + i,
            r: 10_000_000 + i * 1_000,
            color: i % 2 ? 'down' : 'up',
            image: undefined,
          }))
          return { series: bubbles.map((b) => b.r), bubbles, xLabels: bubbles.map((b) => b.label) }
        }
        default:
          throw new Error(`unexpected tool ${tool}`)
      }
    },
  }
}

export function createPlanner(planOrFn: any) {
  const calls: Array<{ prompt: string; catalogue: any }> = []
  return {
    enabled: true,
    keyCount: 1,
    model: 'test-planner',
    calls,
    async plan(prompt: string, catalogue: any) {
      calls.push({ prompt, catalogue })
      return typeof planOrFn === 'function' ? planOrFn(prompt, catalogue) : planOrFn
    },
  }
}

export const LINE_PLAN = {
  action: 'generate_chart',
  chartType: 'line',
  dataTool: 'get_coin_market_chart',
  params: { coinQuery: 'Solana', metric: 'coin_market_cap', days: 30 },
  captionTemplate: '{asset} {direction} by {absolute_change_pct}% over the observed period.',
}

export const LINE_PLAN_DIRECT = {
  action: 'generate_chart',
  chartType: 'line',
  dataTool: 'get_coin_market_chart',
  params: { coinId: 'solana', metric: 'coin_market_cap', days: 30 },
  captionTemplate: '{asset} {direction} by {absolute_change_pct}% over the observed period.',
}

export const POOL_CANDLE_PLAN = {
  action: 'generate_chart',
  chartType: 'candlestick',
  dataTool: 'get_pool_ohlcv',
  params: {
    network: 'solana',
    poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2',
    timeframe: '1h',
    limit: 24,
  },
  captionTemplate: '{asset} {direction} by {absolute_change_pct}% over the observed period.',
}

export const BUBBLE_PLAN = {
  action: 'generate_chart',
  chartType: 'bubble',
  dataTool: 'get_coin_bubbles',
  params: { coins: ['solana', 'dogwifcoin'], window: '7d', metric: 'market_cap' },
}

export const HOLDER_PLAN = {
  action: 'generate_chart',
  chartType: 'line',
  dataTool: 'get_token_holders_chart',
  params: { metric: 'holder_history', network: 'solana', tokenAddress: 'token-address', days: 7 },
  captionTemplate: '{asset} {direction} by {absolute_change_pct}% over the observed period.',
}

export const RACE_PLAN = {
  action: 'generate_chart',
  chartType: 'bar_race',
  dataTool: 'get_coins_market_chart',
  params: { category: 'meme-token', limit: 10, days: 90, metric: 'market_cap' },
}

/** A tiny scripted planner used by the HTTP tests. */
export function promptPlanner() {
  return createPlanner((prompt: string) => {
    const p = prompt.toLowerCase()
    if (/poem|future|predict/.test(p)) return { action: 'decline_request', reason: 'Not a chartable request.', suggestion: 'Ask for historical market data.' }
    if (/top \d+|race|memecoin/.test(p)) return RACE_PLAN
    if (/bubble|movers/.test(p)) return BUBBLE_PLAN
    if (/holder/.test(p)) return HOLDER_PLAN
    if (/candle/.test(p)) return POOL_CANDLE_PLAN
    return LINE_PLAN_DIRECT
  })
}

export function pipelineDeps(overrides: any = {}) {
  const mcpClient = overrides.mcpClient ?? createFakeMcp()
  const llm = overrides.llm ?? createPlanner(LINE_PLAN)
  const stored = new Map<string, any>()
  const artifacts = overrides.artifacts ?? {
    set: (id: string, value: any) => stored.set(id, value),
    get: (id: string) => stored.get(id),
  }
  return {
    calls: mcpClient.calls,
    stored,
    deps: {
      mcpClient,
      llm,
      store: createAccountStore(),
      artifacts,
      verifyPayment: () => false,
      publicBaseUrl: 'https://zimmer.test',
      log: { info() {}, warn() {}, error() {} },
      ...overrides,
    },
  }
}
