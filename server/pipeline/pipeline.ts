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
      const log = deps.log

      // Every message that hits the backend counts as an attempt (including
      // declines/invalid prompts) so unchartable prompts can't burn LLM credits
      // without consuming quota.
      store.increment(req.wallet)
      const updatedAttempt = store.get(req.wallet)
      const remaining = Math.max(0, freeLimit - updatedAttempt.generationsUsed)
      const usage = { remaining, paymentCredits: updatedAttempt.paymentCredits, unlimited: updatedAttempt.unlimited }
      log?.info?.('pipeline.request', {
        surface,
        wallet: req.wallet,
        prompt: String(req.prompt ?? '').slice(0, 160),
        generationBefore: generation,
        generationAfter: updatedAttempt.generationsUsed,
      })

      // 2. Single-call OpenRouter planner (intent + params) when available;
      //    otherwise fall back to classifyIntent + regex params.
      const explicitCall = Boolean(req.chartType || req.params)
      const requestedTopN = !explicitCall ? requestedLimit(req.prompt) : null
      if (requestedTopN !== null && requestedTopN > 10) {
        log?.info?.('pipeline.decline', { reason: 'exceeds 10-token cap', requestedTopN, wallet: req.wallet })
        return {
          ok: true,
          kind: 'decline',
          text: `Zimmer charts up to 10 tokens at a time (you asked for ${requestedTopN}). Try "top 10" instead.`,
          intent: { answerable: false, branch: 'decline', tool: null, reason: 'exceeds 10-token cap' },
          ...usage,
        }
      }

      let planned: any = null
      let intent: any = null
      if (!explicitCall && typeof llm?.plan === 'function') {
        try {
          planned = await llm.plan(req.prompt)
        } catch {
          planned = null
        }
        if (planned?.action === 'decline_request') {
          log?.info?.('pipeline.decline', { reason: planned.reason, planned: true })
          return {
            ok: true,
            kind: 'decline',
            text: planned.suggestion ? `${planned.reason} ${planned.suggestion}` : planned.reason,
            intent: { answerable: false, branch: 'decline', tool: null, reason: planned.reason },
            ...usage,
          }
        }
        if (planned?.action === 'generate_chart') {
          const plannedTool = toolForChart(planned.chartType, planned.params)
          intent = { answerable: true, branch: 'answer', tool: plannedTool, reason: 'planned via OpenRouter' }
        }
      }

      if (!intent) {
        intent = await classifyIntent(req.prompt, { classify: llm?.classify })
        if (!intent.answerable) {
          // 3b. Decline is a normal chat message, never an error state.
          log?.info?.('pipeline.decline', { reason: intent.reason, planned: false })
          return {
            ok: true,
            kind: 'decline',
            text: intent.suggestion
              ? `I can't chart that from CoinGecko/GeckoTerminal data. ${intent.suggestion}`
              : "I can't chart that from CoinGecko/GeckoTerminal data.",
            intent,
            ...usage,
          }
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
        log?.warn?.('pipeline.limit', { wallet: req.wallet, generationAfter: updatedAttempt.generationsUsed, freeLimit, remaining })
        return { ok: false, kind: 'limit', quota, intent, remaining, ...usage }
      }

      // 3a. Validate resolved parameters (structured, never a query string).
      const chartType = req.chartType ?? planned?.chartType ?? chartTypeForPrompt(req.prompt)
      const params = req.params ?? planned?.params ?? paramsForPrompt(req.prompt, chartType)
      const titleOverride = req.title ?? planned?.title
      const check = validateChartRequest(chartType, params)
      if (!check.ok) {
        log?.warn?.('pipeline.invalid_params', { chartType, errors: check.errors, explicitCall })
        if (!explicitCall) {
          return {
            ok: true,
            kind: 'decline',
            text: `I couldn't map that cleanly (${check.errors[0]}). Zimmer supports up to 10 tokens per chart.`,
            intent,
            ...usage,
          }
        }
        return { ok: false, kind: 'invalid', errors: check.errors, intent, ...usage }
      }

      // 4. Fetch data through CoinGecko MCP. Source flag comes from the chart type + params.
      const source = sourceForRequest(chartType, params)
      const tool = toolForChart(chartType, params)
      let data
      try {
        const raw = await deps.mcpClient.call(tool, params)
        data = normalizeData(raw, chartType, params)
      } catch (err) {
        log?.error?.('pipeline.data_fetch_failed', { tool, chartType, params, error: err instanceof Error ? err : { message: String(err) } })
        if (!explicitCall) {
          return {
            ok: true,
            kind: 'decline',
            text: `CoinGecko didn't return usable chart data for that request. Try a known coin, category, or Solana pool.`,
            intent,
            ...usage,
          }
        }
        throw err
      }
      let insight = computeInsight(data.series)
      if (chartType === 'candlestick' && data.candles?.length) {
        insight = { ...insight, ...candleInsight(data.candles) }
      }

      // 5. Caption: when llm.plan already ran (1-call mode), use deterministic
      //    computed caption to keep total OpenRouter calls at 1 per chart.
      const captionPrompt = buildInsightPrompt(CAPTION_TEMPLATE, insight)
      let caption
      if (planned?.action === 'generate_chart') {
        caption = defaultCaption(insight)
      } else {
        try {
          caption =
            typeof llm?.phrase === 'function' ? await llm.phrase(captionPrompt) : defaultCaption(insight)
        } catch {
          // An LLM call can fail or be rate limited; the computed caption is always safe.
          caption = defaultCaption(insight)
        }
      }

      // Attribution baked into the render step from the actual source.
      const attribution = pickAttribution(source)
      const chart = buildChart({ chartType, params, data, source, title: titleOverride, insight })
      const id = chart.id

      const gif = deps.artifacts?.get(id)?.gif ?? renderGif(chart, attribution)
      // A real H.264 clip. If the host has no encoder we keep the chart and GIF
      // and simply leave MP4 out rather than pretending a stub is video.
      let mp4: Buffer | null = deps.artifacts?.get(id)?.mp4 ?? null
      if (!mp4) {
        try {
          mp4 = await renderMp4(chart, attribution)
        } catch (err) {
          log?.warn?.('pipeline.mp4_unavailable', { id, error: err instanceof Error ? err.message : String(err) })
        }
      }
      const embed = buildEmbedSnippet(id, { source, base: deps.publicBaseUrl })

      // Both front doors share one artifact store: an MCP-generated chart must
      // resolve at the same /api/charts/:id/export and /e/:id URLs as a
      // website-generated one. `refresh` powers live iframe embeds (180s TTL);
      // static GIF/MP4 exports remain point-in-time snapshots.
      const refresh = {
        chartType,
        params,
        title: titleOverride ?? null,
        source,
        tool,
        lastFetchedAt: Date.now(),
      }
      deps.artifacts?.set(id, { chart, attribution, refresh, gif, ...(mp4 ? { mp4 } : {}) })

      // Counter was incremented at request start (counts all backend messages).
      // Consume a paid credit only when a chart was actually generated.
      if (quota.decision === 'zimmer-paid' && account.unlimited !== true) {
        store.consumePaymentCredit(req.wallet)
      }
      const updated = store.get(req.wallet)
      const finalUsage = {
        remaining: Math.max(0, freeLimit - updated.generationsUsed),
        paymentCredits: updated.paymentCredits,
        unlimited: updated.unlimited,
      }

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

      log?.info?.('pipeline.chart_ready', { chartType, source, tool, id, wallet: req.wallet, ...finalUsage })

      // 5. MCP callers get only the finished artifact reference.
      if (surface === 'mcp') {
        return {
          ok: true,
          kind: 'artifact',
          artifact: artifactRef,
          quota,
          ...finalUsage,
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
        ...finalUsage,
        intent,
        dataSource: source,
        dataTool: tool,
      }
    },

    /**
     * Re-fetch live data for an embedded chart when its cache is older than
     * `maxAgeMs` (default 180s). Only updates the chart spec for live iframes;
     * static GIF/MP4 exports remain untouched.
     */
    async refreshArtifact(id: string, { maxAgeMs = 180_000 }: { maxAgeMs?: number } = {}) {
      const existing = deps.artifacts?.get(id)
      if (!existing) return null
      const r = existing.refresh
      if (!r || Date.now() - (r.lastFetchedAt ?? 0) < maxAgeMs) return existing
      try {
        const raw = await deps.mcpClient.call(r.tool, r.params)
        const data = normalizeData(raw, r.chartType, r.params)
        let insight = computeInsight(data.series)
        if (r.chartType === 'candlestick' && data.candles?.length) {
          insight = { ...insight, ...candleInsight(data.candles) }
        }
        const chart = buildChart({
          chartType: r.chartType,
          params: r.params,
          data,
          source: r.source,
          title: r.title ?? undefined,
          insight,
        })
        const updated = {
          ...existing,
          chart: { ...chart, id },
          refresh: { ...r, lastFetchedAt: Date.now() },
        }
        deps.artifacts?.set(id, updated)
        return updated
      } catch {
        // Keep serving the last good chart if upstream temporarily fails.
        return existing
      }
    },
  }
}

function sourceForRequest(chartType, params) {
  if (chartType === 'bubble') return 'geckoterminal'
  if (chartType === 'candlestick') return params?.coinId && !params?.poolAddress ? 'coingecko' : 'geckoterminal'
  if (chartType === 'line' && (params?.metric === 'pool_liquidity' || params?.metric === 'holder_history')) {
    return 'geckoterminal'
  }
  return 'coingecko'
}

function toolForChart(chartType, params: any = {}) {
  switch (chartType) {
    case 'candlestick':
      return params?.coinId && !params?.poolAddress ? 'get_coin_ohlc' : 'get_pool_ohlcv'
    case 'bubble':
      return 'get_trending_pools'
    case 'bar_race':
      return 'get_coins_market_chart'
    case 'line':
    default:
      if (params?.metric === 'pool_liquidity') return 'get_pool_info'
      if (params?.metric === 'holder_history') return 'get_token_holders_chart'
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
          ...(typeof s.image === 'string' && s.image ? { image: s.image } : {}),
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
        ...(s.image ? { image: s.image } : {}),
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

/** Biggest single-candle body move â€” the candlestick "sharp pump/dump" signal. */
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
    chartType === 'line' && params.metric === 'holder_history'
      ? 'count'
      : chartType === 'line' && params.metric === 'coin_price'
        ? 'usd'
        : chartType === 'bar_race' || chartType === 'bubble'
          ? 'usdCompact'
          : chartType === 'line' &&
              ['solana_dex_volume', 'coin_volume', 'pool_liquidity'].includes(params.metric)
            ? 'usdCompact'
            : chartType === 'candlestick'
              ? 'usd'
              : 'usdCompact'

  const series =
    chartType === 'bar_race' && data.seriesList
      ? data.seriesList.slice(0, 10)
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
    source:
      source === 'geckoterminal'
        ? `GeckoTerminal Â· ${capitalize(params.network ?? 'solana')}`
        : 'CoinGecko Â· USD',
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
      if (params.metric === 'holder_history') return 'Holders'
      // CoinGecko publishes no historical reserve series for pools, so this
      // plots real USD volume and names it accurately.
      if (params.metric === 'pool_liquidity') return 'Pool volume (USD)'
      if (params.metric === 'coin_price') return `${String(params.coinId ?? 'SOL').toUpperCase()} price`
      if (params.metric === 'coin_market_cap') return `${String(params.coinId ?? 'SOL').toUpperCase()} market cap`
      if (params.metric === 'coin_volume') return `${String(params.coinId ?? 'SOL').toUpperCase()} volume`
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
      return params.coinId && !params.poolAddress
        ? `${String(params.coinId).toUpperCase()} OHLCV Â· ${params.timeframe}`
        : `Pool OHLCV Â· ${params.timeframe}`
    case 'bar_race':
      return `Solana market-cap race Â· ${params.days}d`
    case 'bubble':
      return 'Solana movers Â· 24h'
    default:
      if (params.metric === 'holder_history') return `Token holder history Â· ${params.days}d`
      if (params.metric === 'pool_liquidity') return `Pool volume Â· ${params.days}d`
      if (params.metric === 'coin_price') return `${String(params.coinId ?? 'SOL').toUpperCase()} price Â· ${params.days}d`
      if (params.metric === 'coin_market_cap' || params.metric === 'coin_volume') {
        const coin = String(params.coinId ?? 'SOL').toUpperCase()
        const what = params.metric === 'coin_volume' ? 'volume' : 'market cap'
        return `${coin} ${what} Â· ${params.days}d`
      }
      return `Solana ${params.metric === 'solana_dex_volume' ? 'DEX volume' : 'market cap'} Â· ${params.days}d`
  }
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s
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
  if (/candle|ohlcv|ohlc/.test(p)) return 'candlestick'
  if (/holder|liquidity|reserve/.test(p)) return 'line'
  if (/pool/.test(p)) return 'candlestick'
  if (/bubble|movers/.test(p)) return 'bubble'
  if (/race|bar chart|compare|\bvs\b/.test(p)) return 'bar_race'
  if (/price/.test(p)) return 'line'
  if (/market cap|marketcap/.test(p)) {
    // A single coin's market cap is a line; a ranking or comparison is a race.
    if (/solana market/.test(p)) return 'line'
    if (/top\s+\d+/.test(p) || extractCoinIds(p).length >= 2) return 'bar_race'
    return 'line'
  }
  return 'line'
}

/** Coin ids named in a prompt, in the order they appear. */
const COIN_ALIASES: Array<{ id: string; rx: RegExp }> = [
  { id: 'bitcoin', rx: /\bbitcoin\b|\bbtc\b/ },
  { id: 'ethereum', rx: /\bethereum\b|\beth\b/ },
  { id: 'solana', rx: /\bsolana\b|\bsol\b/ },
  { id: 'jupiter-exchange-solana', rx: /\bjupiter\b|\bjup\b/ },
  { id: 'dogwifcoin', rx: /\bdogwif\w*\b|\bwif\b/ },
  { id: 'dogecoin', rx: /\bdogecoin\b|\bdoge\b/ },
  { id: 'shiba-inu', rx: /\bshiba\b|\bshib\b/ },
  { id: 'pepe', rx: /\bpepe\b/ },
  { id: 'popcat', rx: /\bpopcat\b/ },
  { id: 'floki', rx: /\bfloki\b/ },
]

/** Solana mint for each coin that actually has one. */
const SOLANA_TOKEN_ADDRESS: Record<string, string> = {
  solana: 'So11111111111111111111111111111111111111112',
  dogwifcoin: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  'jupiter-exchange-solana': 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  popcat: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
}

function extractCoinIds(prompt: string): string[] {
  const p = String(prompt ?? '').toLowerCase()
  const hits: Array<{ index: number; id: string }> = []
  for (const { id, rx } of COIN_ALIASES) {
    const match = p.match(rx)
    if (match?.index !== undefined && !hits.some((h) => h.id === id)) {
      hits.push({ index: match.index, id })
    }
  }
  return hits.sort((a, b) => a.index - b.index).map((h) => h.id)
}

function requestedLimit(prompt: string): number | null {
  const m = String(prompt ?? '').match(/\btop\s+(\d+)\b/i)
  if (!m) return null
  const n = Number(m[1])
  return Number.isInteger(n) ? n : null
}

function paramsForPrompt(prompt, chartType) {
  const p = String(prompt ?? '').toLowerCase()
  const days = /7|week/.test(p) ? 7 : /90|quarter/.test(p) ? 90 : /year|365/.test(p) ? 365 : 30
  const coinId = /bitcoin|btc/.test(p)
    ? 'bitcoin'
    : /ethereum|eth/.test(p)
      ? 'ethereum'
      : /jup|jupiter/.test(p)
        ? 'jupiter-exchange-solana'
        : /wif|dogwif/.test(p)
          ? 'dogwifcoin'
          : /popcat/.test(p)
            ? 'popcat'
            : 'solana'
  if (chartType === 'candlestick') {
    if (!/pool/.test(p) && /bitcoin|btc|ethereum|eth|coin/.test(p)) {
      return { coinId, timeframe: '4h', limit: 48 }
    }
    return { poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2', network: 'solana', timeframe: '1h', limit: 48 }
  }
  if (chartType === 'bubble') {
    return { coins: ['solana', 'dogwifcoin', 'jupiter-exchange-solana', 'popcat'], window: '7d' }
  }
  if (chartType === 'bar_race') {
    const topN = requestedLimit(p)
    if (topN !== null && topN >= 2 && topN <= 10) {
      return {
        category: /meme/.test(p) ? 'meme-token' : 'solana-ecosystem',
        limit: topN,
        days,
        metric: 'market_cap',
      }
    }
    // "ETH vs SOL" etc. must chart the coins the user named, not a fixed list.
    const named = extractCoinIds(p)
    const coins = (named.length >= 2 ? named : ['solana', 'dogwifcoin', 'jupiter-exchange-solana']).slice(0, 10)
    return { coins, days, metric: 'market_cap' }
  }
  if (/holder/.test(p)) {
    // Resolve the coin the user named to its Solana mint; SOL is the default.
    const named = extractCoinIds(p)[0]
    const tokenAddress = SOLANA_TOKEN_ADDRESS[named] ?? SOLANA_TOKEN_ADDRESS.solana
    return {
      metric: 'holder_history',
      days,
      network: 'solana',
      tokenAddress,
    }
  }
  if (/liquidity|reserve/.test(p)) {
    return {
      metric: 'pool_liquidity',
      days,
      network: 'solana',
      poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2',
    }
  }
  if (/price/.test(p)) {
    return { metric: 'coin_price', coinId, days }
  }
  const named = extractCoinIds(p)[0]
  const isSolana = !named || named === 'solana'
  const metric = /dex|volume/.test(p)
    ? isSolana
      ? 'solana_dex_volume'
      : 'coin_volume'
    : isSolana
      ? 'solana_market_cap'
      : 'coin_market_cap'
  return { metric, days, ...(named ? { coinId: named } : {}) }
}

