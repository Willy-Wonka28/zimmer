/**
 * The one internal pipeline behind both front doors.
 *
 * Website chat API and the MCP server both call `runPipeline`. Website callers
 * get the rendered chart + export/embed/attribution; MCP callers get only the
 * finished artifact reference.
 */
import { classifyIntent } from './intent.mjs'
import { computeInsight, buildInsightPrompt, CAPTION_TEMPLATE } from './insight.mjs'
import { pickAttribution } from './attribution.mjs'
import { decideQuota, createAccountStore, FREE_LIMIT } from './quota.mjs'
import { validateChartRequest } from '../mcp/chart-schema.mjs'
import { renderGif } from '../export/gif.mjs'
import { renderMp4 } from '../export/mp4.mjs'
import { buildEmbedSnippet } from '../export/snippet.mjs'

/** Two of the four chart types genuinely query Solana GeckoTerminal endpoints. */
const ONCHAIN_TYPES = new Set(['candlestick', 'bubble'])

/**
 * @param {{
 *   mcpClient: { call: (tool:string, params:object) => Promise<object> },
 *   llm: { classify?: Function, phrase: (prompt:string) => Promise<string>|string },
 *   store?: ReturnType<typeof createAccountStore>,
 *   verifyPayment?: (wallet:string) => Promise<boolean>|boolean,
 *   freeLimit?: number,
 *   publicBaseUrl?: string,
 * }} deps
 */
export function createPipeline(deps) {
  const store = deps.store ?? createAccountStore()
  const freeLimit = deps.freeLimit ?? FREE_LIMIT

  return {
    store,
    /**
     * @param {{ prompt:string, wallet:string, chartType?:string, params?:object,
     *   hasUserKey?:boolean, paymentVerified?:boolean, surface?:'web'|'mcp' }} req
     */
    async run(req) {
      const surface = req.surface ?? 'web'
      const account = store.get(req.wallet)
      const generation = account.generationsUsed

      // 2. Intent gate (using the cached CoinGecko MCP tool list).
      const intent = await classifyIntent(req.prompt, { classify: deps.llm?.classify })
      if (!intent.answerable) {
        // 3b. Decline is a normal chat message, never an error state.
        return {
          ok: true,
          kind: 'decline',
          text: intent.suggestion
            ? `I can't chart that from CoinGecko/GeckoTerminal data. ${intent.suggestion}`
            : "I can't chart that from CoinGecko/GeckoTerminal data.",
          intent,
        }
      }

      // Quota / two-path limit flow.
      const paymentVerified =
        req.paymentVerified ?? (deps.verifyPayment ? await deps.verifyPayment(req.wallet) : false)
      const quota = decideQuota({
        generationsUsed: generation,
        freeLimit,
        hasUserKey: Boolean(req.hasUserKey),
        paymentVerified,
      })
      if (!quota.allowed) {
        return { ok: false, kind: 'limit', quota, intent, remaining: 0 }
      }

      // 3a. Resolve parameters and validate (structured, never a query string).
      const chartType = req.chartType ?? chartTypeForPrompt(req.prompt)
      const params = req.params ?? paramsForPrompt(req.prompt, chartType)
      const check = validateChartRequest(chartType, params)
      if (!check.ok) {
        return { ok: false, kind: 'invalid', errors: check.errors, intent }
      }

      // 4. Fetch data through CoinGecko MCP. Source flag comes from the tool.
      const source = ONCHAIN_TYPES.has(chartType) ? 'geckoterminal' : 'coingecko'
      const tool = toolForChart(chartType)
      const data = await deps.mcpClient.call(tool, params)
      const series = extractSeries(data)
      const insight = computeInsight(series)

      // 5. LLM only phrases the pre-computed insight.
      const captionPrompt = buildInsightPrompt(CAPTION_TEMPLATE, insight)
      const caption =
        typeof deps.llm?.phrase === 'function'
          ? await deps.llm.phrase(captionPrompt)
          : defaultCaption(insight)

      // Attribution baked into the render step from the actual source.
      const attribution = pickAttribution(source)
      const chart = buildChart({ chartType, params, series, source, title: req.title })
      const id = chart.id

      const gif = renderGif({ values: series })
      const mp4 = renderMp4({ values: series })
      const embed = buildEmbedSnippet(id, { source, base: deps.publicBaseUrl })

      store.increment(req.wallet)
      const remaining = Math.max(0, freeLimit - store.get(req.wallet).generationsUsed)

      const artifactRef = {
        id,
        chartType,
        params,
        artifact: `/api/charts/${id}/export?format=gif`,
        embed,
        attribution,
        caption,
        insight,
      }

      // 5. MCP callers get only the finished artifact reference.
      if (surface === 'mcp') {
        return { ok: true, kind: 'artifact', artifact: artifactRef, quota, remaining, intent }
      }

      // Website callers get the rendered chart + export/embed/attribution.
      return {
        ok: true,
        kind: 'chart',
        text: caption,
        chart,
        chartType,
        params,
        caption,
        attribution,
        export: { gif, mp4 },
        embed,
        insight,
        quota,
        remaining,
        intent,
        dataSource: source,
        dataTool: tool,
      }
    },
  }
}

function toolForChart(chartType) {
  switch (chartType) {
    case 'candlestick':
      return 'get_pool_ohlcv'
    case 'bubble':
      return 'get_trending_pools'
    case 'line':
      return 'get_global_market_data'
    case 'bar_race':
    default:
      return 'get_coin_market_chart'
  }
}

function extractSeries(data) {
  const s = data?.series ?? data?.values ?? data?.prices
  if (!Array.isArray(s) || s.length < 2) {
    throw new Error('MCP data did not contain a usable series')
  }
  const out = s
    .map((v) => (typeof v === 'number' ? v : Number(v?.value ?? v?.[1] ?? v)))
    .filter(Number.isFinite)
  if (out.length < 2) throw new Error('MCP data did not contain a usable series')
  return out
}

function chartTypeForPrompt(prompt) {
  const p = String(prompt ?? '').toLowerCase()
  if (/candle|ohlcv|ohlc|pool/.test(p)) return 'candlestick'
  if (/bubble/.test(p)) return 'bubble'
  if (/race|market cap|marketcap/.test(p)) return 'bar_race'
  return 'line'
}

function paramsForPrompt(prompt, chartType) {
  const p = String(prompt ?? '').toLowerCase()
  const days = /7|week/.test(p) ? 7 : /90|quarter/.test(p) ? 90 : /year|365/.test(p) ? 365 : 30
  if (chartType === 'candlestick') {
    return { poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2', timeframe: '1h', limit: 48 }
  }
  if (chartType === 'bubble') {
    return { coins: ['solana', 'bonk', 'dogwifcoin'], window: '7d' }
  }
  if (chartType === 'bar_race') {
    return { coins: ['bonk', 'dogwifcoin', 'jupiter-exchange-solana'], days, metric: 'market_cap' }
  }
  return { metric: /dex|volume/.test(p) ? 'solana_dex_volume' : 'solana_market_cap', days }
}

function buildChart({ chartType, params, series, source, title }) {
  const n = series.length
  const kind =
    chartType === 'candlestick'
      ? 'candlestick'
      : chartType === 'bar_race'
        ? 'bar'
        : chartType === 'bubble'
          ? 'bubble'
          : 'line'
  const unit =
    chartType === 'bar_race' || chartType === 'bubble'
      ? 'usdCompact'
      : chartType === 'line' && params.metric === 'solana_dex_volume'
        ? 'usdCompact'
        : 'usd'
  return {
    id: chartId(chartType, params),
    title: title ?? defaultTitle(chartType, params),
    kind,
    unit,
    source: source === 'geckoterminal' ? 'GeckoTerminal · Solana' : 'CoinGecko · USD',
    sourceKind: source,
    xLabels: labelsFor(chartType, n),
    series: [
      {
        label: seriesLabel(chartType, params),
        color: source === 'geckoterminal' ? 'teal' : 'violet',
        values: series,
      },
    ],
  }
}

function seriesLabel(chartType, params) {
  switch (chartType) {
    case 'candlestick':
      return 'Close'
    case 'bubble':
      return 'Market cap'
    case 'bar_race':
      return 'Market cap'
    default:
      return params.metric === 'solana_dex_volume' ? 'DEX volume' : 'Market cap'
  }
}

function labelsFor(chartType, n) {
  if (chartType === 'candlestick') {
    return Array.from({ length: n }, (_, i) => `${String(i % 24).padStart(2, '0')}:00`)
  }
  const end = new Date()
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(end)
    d.setDate(end.getDate() - (n - 1 - i))
    return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}`
  })
}

function chartId(chartType, params) {
  const seed = JSON.stringify(params)
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0
  return `${chartType}-${(h >>> 0).toString(36)}`
}

function defaultTitle(chartType, params) {
  switch (chartType) {
    case 'candlestick':
      return `SOL/USDC pool OHLCV · ${params.timeframe}`
    case 'bar_race':
      return `Solana memecoin market cap · ${params.days}d`
    case 'bubble':
      return 'Solana movers · 7d'
    default:
      return `Solana ${params.metric === 'solana_dex_volume' ? 'DEX volume' : 'market cap'} · ${params.days}d`
  }
}

function defaultCaption(insight) {
  const sign = insight.deltaPct >= 0 ? '+' : ''
  return `Moved ${sign}${insight.deltaPct}% over the period (${insight.direction}); extreme ${insight.extreme}.`
}
