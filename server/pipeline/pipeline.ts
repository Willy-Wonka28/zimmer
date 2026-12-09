/**
 * The one internal pipeline behind both front doors.
 *
 * Website chat API and the MCP server both call `runPipeline`. Website callers
 * get the rendered chart + export/embed/attribution; MCP callers get only the
 * finished artifact reference.
 */
import { classifyIntent } from './intent.ts'
import { computeInsight, buildInsightPrompt, CAPTION_TEMPLATE } from './insight.ts'
import { pickAttribution } from './attribution.ts'
import { decideQuota, createAccountStore, FREE_LIMIT } from './quota.ts'
import { validateChartRequest } from '../mcp/chart-schema.ts'
import { renderGif } from '../export/gif.ts'
import { renderMp4 } from '../export/mp4.ts'
import { buildEmbedSnippet } from '../export/snippet.ts'

/** Candlestick + bubble genuinely query Solana GeckoTerminal on-chain endpoints. */
const ONCHAIN_TYPES = new Set(['candlestick', 'bubble'])

const COLORS = ['violet', 'teal', 'pink', 'blue']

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
     *   paymentVerified?:boolean, surface?:'web'|'mcp',
     *   llm?:any, title?:string }} req
     */
    async run(req) {
      const surface = req.surface ?? 'web'
      const llm = req.llm ?? deps.llm
      const account = store.get(req.wallet)
      const generation = account.generationsUsed

      // 2. Intent gate (using the cached CoinGecko MCP tool list).
      const intent = await classifyIntent(req.prompt, { classify: llm?.classify })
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

      // Quota / paid-pack flow. The account is the source of truth: Flo is
      // unlimited, Pro holds consumable credits.
      const paidAccess =
        req.paymentVerified === true ||
        account.unlimited === true ||
        account.paymentCredits > 0 ||
        (deps.verifyPayment ? await deps.verifyPayment(req.wallet) : false)
      const quota = decideQuota({
        generationsUsed: generation,
        freeLimit,
        paymentVerified: paidAccess,
        unlimited: account.unlimited === true,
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

      // 4. Fetch data through CoinGecko MCP. Source flag comes from the chart type.
      const source = ONCHAIN_TYPES.has(chartType) ? 'geckoterminal' : 'coingecko'
      const tool = toolForChart(chartType)
      const raw = await deps.mcpClient.call(tool, params)
      const data = normalizeData(raw, chartType, params)
      let insight = computeInsight(data.series)
      if (chartType === 'candlestick' && data.candles?.length) {
        insight = { ...insight, ...candleInsight(data.candles) }
      }

      // 5. LLM only phrases the pre-computed insight.
      const captionPrompt = buildInsightPrompt(CAPTION_TEMPLATE, insight)
      let caption
      try {
        caption =
          typeof llm?.phrase === 'function' ? await llm.phrase(captionPrompt) : defaultCaption(insight)
      } catch {
        // An LLM call can fail or be rate limited; the computed caption is always safe.
        caption = defaultCaption(insight)
      }

      // Attribution baked into the render step from the actual source.
      const attribution = pickAttribution(source)
      const chart = buildChart({ chartType, params, data, source, title: req.title, insight })
      const id = chart.id

      const gif = deps.artifacts?.get(id)?.gif ?? renderGif(chart, attribution)
      // A real H.264 clip. If the host has no encoder we keep the chart and GIF
      // and simply leave MP4 out rather than pretending a stub is video.
      let mp4: Buffer | null = deps.artifacts?.get(id)?.mp4 ?? null
      if (!mp4) {
        try {
          mp4 = await renderMp4(chart, attribution)
        } catch (err) {
          console.error('[zimmer] mp4 export unavailable:', err?.message ?? err)
        }
      }
      const embed = buildEmbedSnippet(id, { source, base: deps.publicBaseUrl })

      // Both front doors share one artifact store: an MCP-generated chart must
      // resolve at the same /api/charts/:id/export and /e/:id URLs as a
      // website-generated one.
      deps.artifacts?.set(id, { chart, attribution, gif, ...(mp4 ? { mp4 } : {}) })

      store.increment(req.wallet)
      if (quota.decision === 'zimmer-paid' && account.unlimited !== true) {
        store.consumePaymentCredit(req.wallet)
      }
      const updated = store.get(req.wallet)
      const remaining = Math.max(0, freeLimit - updated.generationsUsed)

      const artifactRef = {
        id,
        chartType,
        params,
        artifact: `/api/charts/${id}/export?format=gif`,
        exports: {
          gif: `/api/charts/${id}/export?format=gif`,
          ...(mp4 ? { mp4: `/api/charts/${id}/export?format=mp4` } : {}),
        },
        embed,
        attribution,
        caption,
        insight,
      }

      // 5. MCP callers get only the finished artifact reference.
      if (surface === 'mcp') {
        return {
          ok: true,
          kind: 'artifact',
          artifact: artifactRef,
          quota,
          remaining,
          paymentCredits: updated.paymentCredits,
          unlimited: updated.unlimited,
          intent,
        }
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
        export: { gif, ...(mp4 ? { mp4 } : {}) },
        embed,
        insight,
        quota,
        remaining,
        paymentCredits: updated.paymentCredits,
        unlimited: updated.unlimited,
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
    case 'bar_race':
      return 'get_coins_market_chart'
    case 'line':
    default:
      return 'get_coin_market_chart'
  }
}

/** Normalise the data source into the shapes the chart renderer understands. */
function normalizeData(raw, chartType, params) {
  const seriesList = Array.isArray(raw?.seriesList)
    ? raw.seriesList
        .map((s, i) => ({
          label: String(s.label ?? `Series ${i + 1}`),
          color: s.color ?? COLORS[i % COLORS.length],
          values: numericSeries(s.values ?? s.series),
        }))
        .filter((s) => s.values.length > 1)
    : []

  const primary =
    seriesList.length > 0 ? seriesList[0].values : numericSeries(raw?.series ?? raw?.values ?? raw?.prices)

  if (primary.length < 2) throw new Error('MCP data did not contain a usable series')

  const xLabels = Array.isArray(raw?.xLabels) ? raw.xLabels.map(String) : labelsFor(chartType, primary.length)
  const candles = Array.isArray(raw?.candles)
    ? raw.candles
        .map((c) => ({
          t: Number(c.t ?? c[0]),
          o: Number(c.o ?? c[1]),
          h: Number(c.h ?? c[2]),
          l: Number(c.l ?? c[3]),
          c: Number(c.c ?? c[4]),
          v: Number(c.v ?? c[5] ?? 0),
        }))
        .filter((c) => [c.o, c.h, c.l, c.c].every(Number.isFinite))
    : []

  const bubbles = Array.isArray(raw?.bubbles)
    ? raw.bubbles
        .map((b) => ({
          label: String(b.label ?? b.symbol ?? ''),
          x: Number(b.x ?? b.change ?? 0),
          y: Number(b.y ?? b.volume ?? 0),
          r: Number(b.r ?? b.marketCap ?? b.reserve ?? 0),
          color: b.color ?? COLORS[0],
        }))
        .filter((b) => b.label && Number.isFinite(b.x) && Number.isFinite(b.y))
    : []

  const seriesValues = seriesList.length > 0 ? seriesList.map((s) => s.values) : [primary]
  const frames =
    chartType === 'bar_race' && seriesList.length > 1
      ? buildRaceFrames(seriesList, Array.isArray(raw?.timestamps) ? raw.timestamps : null)
      : undefined

  return {
    series: primary,
    seriesList: seriesList.length > 0 ? seriesList : null,
    seriesValues,
    frames,
    candles,
    bubbles,
    xLabels,
    sourceMeta: raw?.meta,
  }
}

function numericSeries(value) {
  if (!Array.isArray(value)) return []
  return value
    .map((v) => (typeof v === 'number' ? v : Number(v?.value ?? v?.[1] ?? v?.close ?? v)))
    .filter(Number.isFinite)
}

/** Align each coin's market-cap history into shared animation frames. */
function buildRaceFrames(seriesList, timestamps) {
  const n = Math.min(...seriesList.map((s) => s.values.length))
  if (n < 2) return undefined
  return Array.from({ length: n }, (_, i) => {
    const items = seriesList
      .map((s) => ({
        label: s.label,
        value: s.values[s.values.length - n + i],
        color: s.color,
      }))
      .sort((a, b) => b.value - a.value)
    return {
      label: timestamps?.[timestamps.length - n + i]
        ? labelFromTimestamp(timestamps[timestamps.length - n + i])
        : `Frame ${i + 1}`,
      items,
    }
  })
}

function labelFromTimestamp(ts) {
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return String(ts)
  return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}`
}

/** Biggest single-candle body move — the candlestick "sharp pump/dump" signal. */
export function candleInsight(candles) {
  let maxPct = 0
  let at = 0
  for (let i = 0; i < candles.length; i++) {
    const { o, c } = candles[i]
    if (!o) continue
    const pct = Math.abs(((c - o) / o) * 100)
    if (pct > maxPct) {
      maxPct = pct
      at = i
    }
  }
  return {
    maxCandleMovePct: round(maxPct, 2),
    sharpMove: maxPct >= 5,
    sharpMoveIndex: at,
  }
}

function buildChart({ chartType, params, data, source, title, insight }) {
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
        : chartType === 'candlestick'
          ? 'usd'
          : 'usdCompact'

  const series =
    chartType === 'bar_race' && data.seriesList
      ? data.seriesList.slice(0, 8)
      : [
          {
            label: seriesLabel(chartType, params),
            color: source === 'geckoterminal' ? 'teal' : 'violet',
            values: data.candles.length > 1 ? data.candles.map((c) => c.c) : data.series,
          },
        ]

  return {
    id: chartId(chartType, params),
    title: title ?? defaultTitle(chartType, params),
    kind,
    unit,
    source: source === 'geckoterminal' ? 'GeckoTerminal · Solana' : 'CoinGecko · USD',
    sourceKind: source,
    xLabels: data.xLabels,
    series,
    ...(data.frames ? { frames: data.frames } : {}),
    ...(data.candles.length > 0 ? { candles: data.candles } : {}),
    ...(data.bubbles.length > 0 ? { bubbles: data.bubbles } : {}),
    insight,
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
      return `Solana market-cap race · ${params.days}d`
    case 'bubble':
      return 'Solana movers · 24h'
    default:
      return `Solana ${params.metric === 'solana_dex_volume' ? 'DEX volume' : 'market cap'} · ${params.days}d`
  }
}

function defaultCaption(insight) {
  const sign = insight.deltaPct >= 0 ? '+' : ''
  const sharp = insight.sharpMove ? ' Sharp move detected.' : ''
  return `Moved ${sign}${insight.deltaPct}% over the period (${insight.direction}).${sharp}`
}

function round(n, places) {
  const f = 10 ** places
  return Math.round(n * f) / f
}

function chartTypeForPrompt(prompt) {
  const p = String(prompt ?? '').toLowerCase()
  if (/candle|ohlcv|ohlc|pool/.test(p)) return 'candlestick'
  if (/bubble|movers/.test(p)) return 'bubble'
  if (/race|market cap|marketcap|compare/.test(p)) return 'bar_race'
  return 'line'
}

function paramsForPrompt(prompt, chartType) {
  const p = String(prompt ?? '').toLowerCase()
  const days = /7|week/.test(p) ? 7 : /90|quarter/.test(p) ? 90 : /year|365/.test(p) ? 365 : 30
  if (chartType === 'candlestick') {
    return { poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2', timeframe: '1h', limit: 48 }
  }
  if (chartType === 'bubble') {
    return { coins: ['solana', 'bonk', 'dogwifcoin', 'jupiter-exchange-solana'], window: '7d' }
  }
  if (chartType === 'bar_race') {
    return { coins: ['bonk', 'dogwifcoin', 'jupiter-exchange-solana'], days, metric: 'market_cap' }
  }
  return { metric: /dex|volume/.test(p) ? 'solana_dex_volume' : 'solana_market_cap', days }
}
