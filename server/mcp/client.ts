/**
 * CoinGecko hosted MCP client (JSON-RPC over HTTP / Streamable HTTP).
 *
 * The hosted server runs in "code mode": it exposes `search_docs` + `execute`.
 * `execute` runs a `run(client)` function against the official TypeScript SDK.
 * We keep Zimmer's logical tool names (`get_coin_market_chart`, ...) and translate
 * them into deterministic SDK snippets here — never into raw LLM query strings.
 *
 * When no real key is configured, `createDemoMcpClient` returns deterministic
 * stub data so the app and the stub test suite run end to end without a key.
 */

const FREE_MCP_URL = 'https://mcp.api.coingecko.com/mcp'

function isFreeMcp(url) {
  return typeof url === 'string' && url.includes('mcp.api.coingecko.com')
}

function baseHeaders() {
  return {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  }
}

/** Bound every upstream call so a stalled MCP request cannot hang the API. */
function timeoutSignal(ms = 30_000) {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined
}

export function createCoinGeckoMcpClient({ url, apiKey = '', model = 'mcp', fetchImpl = fetch, freeUrl = FREE_MCP_URL }) {
  let nextId = 1
  let discovered = null
  let initPromise = null
  /** The transport/auth pair that successfully initialized. */
  let active = null

  /**
   * Verified against the live servers (2026-12-10):
   *   - `mcp.api.coingecko.com` initializes with no auth (and ignores key headers).
   *   - `mcp.pro-api.coingecko.com` answers `401 invalid_token` for anything that
   *     is not a valid Pro-plan key. Demo keys belong on the public host.
   * So: try the Pro host with the key only when a key is configured, then fall
   * back to the public host. This is what a Demo key (or a key the Pro host
   * rejects) needs; a real Pro key still gets the Pro host on the first try.
   */
  function candidates() {
    if (apiKey && !isFreeMcp(url)) {
      return [
        { url, headers: { 'x-cg-pro-api-key': apiKey }, label: 'Pro MCP' },
        { url: freeUrl, headers: {}, label: 'public MCP (key rejected by Pro host)' },
      ]
    }
    if (isFreeMcp(url)) {
      return [{ url, headers: {}, label: 'public MCP' }]
    }
    return [
      { url, headers: {}, label: 'configured MCP' },
      { url: freeUrl, headers: {}, label: 'public MCP' },
    ]
  }

  /**
   * Streamable HTTP requires an `initialize` handshake; the server then pins the
   * conversation to the `Mcp-Session-Id` it returns. Without this every call is
   * rejected with 400 "Mcp-Session-Id header is required".
   */
  async function ensureSession() {
    if (active) return active
    if (!initPromise) {
      initPromise = (async () => {
        const failures = []
        for (const candidate of candidates()) {
          const headers = { ...baseHeaders(), ...candidate.headers }
          try {
            const res = await fetchImpl(candidate.url, {
              method: 'POST',
              headers,
              signal: timeoutSignal(),
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: nextId++,
                method: 'initialize',
                params: {
                  protocolVersion: '2024-11-05',
                  capabilities: {},
                  clientInfo: { name: 'zimmer', version: '0.1.0' },
                },
              }),
            })
            const body = await res.text()
            if (res.status === 401 || res.status === 403) {
              failures.push(`${candidate.label}: HTTP ${res.status}`)
              continue
            }
            if (!res.ok) {
              failures.push(`${candidate.label}: HTTP ${res.status} ${body.slice(0, 120)}`)
              continue
            }
            const sessionId = res.headers?.get?.('mcp-session-id') ?? null
            // Best-effort completion notification; some servers return 202 with no body.
            if (sessionId) {
              try {
                await fetchImpl(candidate.url, {
                  method: 'POST',
                  headers: { ...headers, 'mcp-session-id': sessionId },
                  signal: timeoutSignal(),
                  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
                })
              } catch {
                /* the session is still usable */
              }
            }
            console.log(`[zimmer] CoinGecko MCP connected (${candidate.label})`)
            return { ...candidate, headers, sessionId }
          } catch (err) {
            failures.push(`${candidate.label}: ${err?.message ?? err}`)
          }
        }
        throw new Error(
          `CoinGecko MCP auth failed (${failures.join('; ')}). ` +
            'Check COINGECKO_API_KEY: Demo keys use the public MCP host, Pro keys the pro host.',
        )
      })()
        .then((session) => {
          active = session
          return session
        })
        .finally(() => {
          initPromise = null
        })
    }
    return initPromise
  }

  async function rpc(method, params) {
    const session = await ensureSession()
    const res = await fetchImpl(session.url, {
      method: 'POST',
      headers: {
        ...session.headers,
        ...(session.sessionId ? { 'mcp-session-id': session.sessionId } : {}),
      },
      signal: timeoutSignal(45_000),
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
    })
    if (res.status === 401 || res.status === 403) {
      // The key/session pairing changed; renegotiate on the next call.
      active = null
      throw new Error(`CoinGecko MCP HTTP ${res.status}`)
    }
    if (!res.ok) throw new Error(`CoinGecko MCP HTTP ${res.status}`)
    const text = await res.text()
    const payload = parseMaybeSse(text)
    if (payload?.error) throw new Error(payload.error.message || 'MCP error')
    return payload?.result ?? payload
  }

  async function discover() {
    if (!discovered) discovered = await rpc('tools/list', {})
    return discovered
  }

  return {
    model,
    async discover() {
      return discover()
    },
    async call(tool, params) {
      const listing = await discover()
      const names = (listing?.tools ?? []).map((t) => t.name)
      if (names.includes(tool)) return normalizeLegacy(tool, await rpc('tools/call', { name: tool, arguments: params }), params)
      if (names.includes('execute')) {
        const code = codeForTool(tool, params)
        return normalizeExecute(tool, await rpc('tools/call', { name: 'execute', arguments: { code, intent: `Zimmer ${tool}` } }), params)
      }
      throw new Error(`CoinGecko MCP exposes none of ${tool}/execute`)
    },
  }
}

function parseMaybeSse(text) {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) return JSON.parse(trimmed)
  // Minimal SSE: take the last `data:` line that parses as JSON.
  const lines = trimmed.split(/\r?\n/).filter((l) => l.startsWith('data:'))
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lines[i].slice(5).trim())
    } catch {
      /* keep looking */
    }
  }
  throw new Error('unparseable MCP response')
}

/** Deterministic snippets against the CoinGecko TypeScript SDK. */
export function codeForTool(tool, params) {
  switch (tool) {
    case 'get_coin_market_chart': {
      const coinId = params.coinId ?? 'solana'
      return `async function run(client) {
  const data = await client.coins.marketChart.get(${q(coinId)}, { vs_currency: 'usd', days: ${q(String(params.days))} });
  return { prices: data.prices, market_caps: data.market_caps, total_volumes: data.total_volumes };
}`
    }
    case 'get_coin_ohlc': {
      const coinId = params.coinId ?? 'solana'
      const days = Math.max(1, Math.ceil((params.limit ?? 48) / 6))
      const validDays = [1, 7, 14, 30, 90, 180, 365].find((d) => d >= days) ?? 30
      return `async function run(client) {
  const ohlc = await client.coins.ohlc.get(${q(coinId)}, { vs_currency: 'usd', days: ${q(String(validDays))} });
  return { ohlc };
}`
    }
    case 'get_coins_market_chart': {
      const limit = Math.min(Math.max(Number(params.limit ?? 10), 2), 10)
      if (params.category) {
        return `async function run(client) {
  const markets = await client.coins.markets.get({
    vs_currency: 'usd',
    category: ${q(params.category)},
    order: 'market_cap_desc',
    per_page: ${limit},
    page: 1
  });
  const out = [];
  for (const m of (markets || []).slice(0, ${limit})) {
    const data = await client.coins.marketChart.get(m.id, { vs_currency: 'usd', days: ${q(String(params.days))} });
    out.push({ id: m.id, symbol: m.symbol, image: m.image, market_caps: data.market_caps });
  }
  return { series: out };
}`
      }
      const coins = (Array.isArray(params.coins) ? params.coins : []).slice(0, 10)
      return `async function run(client) {
  const ids = ${JSON.stringify(coins)};
  let meta = {};
  try {
    const markets = await client.coins.markets.get({ vs_currency: 'usd', ids: ids.join(',') });
    for (const m of markets || []) meta[m.id] = { symbol: m.symbol, image: m.image };
  } catch {}
  const out = [];
  for (const id of ids) {
    const data = await client.coins.marketChart.get(id, { vs_currency: 'usd', days: ${q(String(params.days))} });
    out.push({ id, symbol: meta[id]?.symbol, image: meta[id]?.image, market_caps: data.market_caps });
  }
  return { series: out };
}`
    }
    case 'get_trending_pools': {
      const network = params.network ?? 'solana'
      return `async function run(client) {
  const res = await client.onchain.networks.trendingPools.getNetwork(${q(network)}, { include: 'base_token' });
  return { pools: res.data };
}`
    }
    case 'get_pool_ohlcv': {
      const network = params.network ?? 'solana'
      const timeframe = params.timeframe === '1d' ? 'day' : 'hour'
      const aggregate = params.timeframe === '4h' ? '4' : '1'
      return `async function run(client) {
  const res = await client.onchain.networks.pools.ohlcv.getTimeframe(${q(timeframe)}, {
    network: ${q(network)},
    pool_address: ${q(params.poolAddress)},
    aggregate: ${q(aggregate)},
    limit: ${Number(params.limit)},
    currency: 'usd'
  });
  return { ohlcv: res.data.attributes.ohlcv_list, meta: res.meta };
}`
    }
    case 'get_token_holders_chart': {
      const network = params.network ?? 'solana'
      // The SDK type is `{ network, days?: '7' | '30' | 'max' }` — there is no
      // `timeframe` field (the generated types reject it).
      const requested = Number(params.days ?? 30)
      const days = requested <= 7 ? '7' : requested <= 30 ? '30' : 'max'
      return `async function run(client) {
  const res = await client.onchain.networks.tokens.holdersChart.get(${q(params.tokenAddress)}, {
    network: ${q(network)},
    days: ${q(days)}
  });
  return { holders: res?.data?.attributes?.token_holders_list ?? [] };
}`
    }
    case 'get_pool_info': {
      const network = params.network ?? 'solana'
      const limit = Math.min(Math.max(Number(params.days ?? 30), 7), 90)
      return `async function run(client) {
  const [pool, ohlcv] = await Promise.all([
    client.onchain.networks.pools.getAddress(${q(params.poolAddress)}, { network: ${q(network)} }),
    client.onchain.networks.pools.ohlcv.getTimeframe('day', {
      network: ${q(network)},
      pool_address: ${q(params.poolAddress)},
      aggregate: '1',
      limit: ${limit},
      currency: 'usd'
    })
  ]);
  const record = Array.isArray(pool?.data) ? pool.data[0] : pool?.data;
  const reserve = Number(record?.attributes?.reserve_in_usd ?? record?.reserve_in_usd ?? 0);
  return { reserve_in_usd: reserve, ohlcv: ohlcv?.data?.attributes?.ohlcv_list ?? [] };
}`
    }
    default:
      throw new Error(`No live CoinGecko mapping for ${tool}`)
  }
}

function normalizeExecute(tool, result, params) {
  const payload = unwrapExecute(parseContent(result))
  switch (tool) {
    case 'get_coin_market_chart': {
      const metric =
        params.metric === 'solana_dex_volume' || params.metric === 'coin_volume'
          ? 'total_volumes'
          : params.metric === 'coin_price'
            ? 'prices'
            : 'market_caps'
      const points = toPairs(payload?.[metric] ?? [])
      return { series: points.map((p) => p[1]), xLabels: points.map((p) => labelFromTs(p[0])) }
    }
    case 'get_coin_ohlc': {
      const rows = Array.isArray(payload?.ohlc) ? payload.ohlc : []
      const candles = rows
        .map((row) => ({ t: row[0], o: row[1], h: row[2], l: row[3], c: row[4], v: 0 }))
        .filter((c) => [c.o, c.h, c.l, c.c].every(Number.isFinite))
      const slice = params.limit ? candles.slice(-Number(params.limit)) : candles
      return {
        series: slice.map((c) => c.c),
        candles: slice,
        xLabels: slice.map((c) => labelFromTs(c.t, params.timeframe !== '1d')),
      }
    }
    case 'get_coins_market_chart': {
      const rows = Array.isArray(payload?.series) ? payload.series : []
      const normalized = rows
        .map((row, i) => ({
          label: row.symbol ? String(row.symbol).toUpperCase() : displayCoin(row.id),
          color: ['violet', 'teal', 'pink', 'blue'][i % 4],
          ...(typeof row.image === 'string' && row.image ? { image: row.image } : {}),
          values: toPairs(row.market_caps).map((p) => p[1]),
          timestamps: toPairs(row.market_caps).map((p) => p[0]),
        }))
        .filter((row) => row.values.length > 1)
      return {
        series: normalized[0]?.values ?? [],
        seriesList: normalized,
        xLabels: normalized[0]?.timestamps.map(labelFromTs) ?? [],
      }
    }
    case 'get_trending_pools': {
      const pools = Array.isArray(payload?.pools) ? payload.pools : []
      const bubbles = pools
        .map((pool, i) => {
          const a = pool?.attributes ?? pool
          const label = a?.base_token?.symbol ?? a?.name?.split(' / ')[0] ?? `Pool ${i + 1}`
          return {
            label: String(label).toUpperCase(),
            x: Number(a?.price_change_percentage?.h24 ?? 0),
            y: Number(a?.volume_usd?.h24 ?? 0),
            r: Number(a?.market_cap_usd ?? a?.reserve_in_usd ?? 0),
            color: ['teal', 'violet', 'pink', 'blue'][i % 4],
          }
        })
        .filter((b) => Number.isFinite(b.x) && Number.isFinite(b.y))
      return { series: bubbles.map((b) => b.y), bubbles }
    }
    case 'get_pool_ohlcv': {
      const rows = Array.isArray(payload?.ohlcv) ? payload.ohlcv : []
      const candles = rows
        .map((row) => ({ t: row[0], o: row[1], h: row[2], l: row[3], c: row[4], v: row[5] }))
        .filter((c) => [c.o, c.h, c.l, c.c].every(Number.isFinite))
      return {
        series: candles.map((c) => c.c),
        candles,
        xLabels: candles.map((c) => labelFromTs(c.t, true)),
        meta: payload?.meta,
      }
    }
    case 'get_token_holders_chart': {
      // `token_holders_list` is [[ISO timestamp, holder_count], ...] — the
      // timestamp is a date string, not epoch ms, so `toPairs` would drop it.
      const rawRows = Array.isArray(payload?.holders) ? payload.holders : []
      const points = rawRows
        .map((r) =>
          Array.isArray(r)
            ? r
            : [r?.timestamp ?? r?.t ?? r?.date, r?.holders ?? r?.holder_count ?? r?.count ?? r?.value],
        )
        .map(([t, v]) => [t, Number(v)])
        .filter(([, v]) => Number.isFinite(v))
      return { series: points.map((p) => p[1]), xLabels: points.map((p) => labelFromTs(p[0])) }
    }
    case 'get_pool_info': {
      // The API publishes the *current* reserve only — no reserve history. So we
      // plot the real per-period USD volume (which it does publish) instead of
      // inventing a historical liquidity line, and carry the reserve as metadata.
      const rows = Array.isArray(payload?.ohlcv) ? payload.ohlcv : []
      const reserve = Number(payload?.reserve_in_usd ?? 0)
      const series = rows.map((r) => Number(r[5] ?? 0)).filter(Number.isFinite)
      return {
        series,
        xLabels: rows.map((r) => labelFromTs(Number(r[0]) * 1000)),
        meta: { reserve_in_usd: reserve },
      }
    }
    default:
      return payload
  }
}

function normalizeLegacy(tool, result, params) {
  const payload = unwrapExecute(parseContent(result))
  if (payload?.series || payload?.prices) return payload
  return normalizeExecute(tool, result, params)
}

/**
 * The hosted `execute` tool now wraps whatever `run()` returns under `result`.
 * Unwrap that envelope so the normalizers keep reading flat payloads.
 */
function unwrapExecute(payload) {
  return payload && typeof payload === 'object' && payload.result && typeof payload.result === 'object'
    ? payload.result
    : payload
}

function parseContent(result) {
  if (result?.isError) {
    const text = result?.content?.[0]?.text ?? 'CoinGecko MCP execute failed'
    throw new Error(text)
  }
  const text = result?.content?.find?.((c) => c.type === 'text')?.text
  if (!text) return result
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('CoinGecko MCP returned non-JSON data')
  }
}

function toPairs(value) {
  if (!Array.isArray(value)) return []
  return value
    .map((p) => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [Number(p?.t), Number(p?.v ?? p?.value)]))
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
}

function labelFromTs(ts, hours = false) {
  // Timestamps arrive as epoch numbers for most series and as ISO date strings
  // for token-holder history. Handle both.
  const numeric = Number(ts)
  const d = new Date(Number.isFinite(numeric) ? numeric : String(ts))
  if (Number.isNaN(d.getTime())) return String(ts)
  if (hours) {
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  }
  return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}`
}

function displayCoin(id) {
  return String(id)
    .replace('jupiter-exchange-solana', 'JUP')
    .replace('cat-in-a-dogs-world', 'MEW')
    .replace('official-trump', 'TRUMP')
    .replace('dogwifcoin', 'WIF')
    .replace('shiba-inu', 'SHIB')
    .replace('dogecoin', 'DOGE')
    .replace('bonk', 'BONK')
    .replace('solana', 'SOL')
    .toUpperCase()
}

function q(s) {
  return JSON.stringify(String(s))
}

/** Deterministic demo data source — used when no CoinGecko key is configured. */
export function createDemoMcpClient() {
  return {
    model: 'demo',
    async discover() {
      return { tools: [] }
    },
    async call(tool, params) {
      const seed = hash(`${tool}:${JSON.stringify(params)}`)
      if (tool === 'get_pool_ohlcv' || tool === 'get_coin_ohlc') {
        const n = Math.min(params.limit ?? 48, 120)
        const closes = walk(seed, n)
        const candles = closes.map((c, i) => {
          const o = i === 0 ? c * 0.995 : closes[i - 1]
          return {
            t: Date.now() - (n - i) * 3_600_000,
            o,
            c,
            h: Math.max(o, c) * (1 + (0.004 + ((seed + i) % 5) * 0.002)),
            l: Math.min(o, c) * (1 - (0.004 + ((seed + i) % 3) * 0.002)),
            v: 1000 + ((seed + i * 37) % 9000),
          }
        })
        return {
          series: closes,
          candles,
          xLabels: candles.map((c) => labelFromTs(c.t, true)),
        }
      }
      if (tool === 'get_token_holders_chart') {
        const n = Math.min(params.days ?? 30, 90)
        const series = walk(seed, n, 18_400).map((v) => Math.round(v))
        return { series, xLabels: labelsFromNow(n) }
      }
      if (tool === 'get_pool_info') {
        const n = Math.min(params.days ?? 30, 90)
        const series = walk(seed, n, 12_500_000)
        return { series, xLabels: labelsFromNow(n) }
      }
      if (tool === 'get_coins_market_chart') {
        const memeDefaults = [
          'dogecoin',
          'shiba-inu',
          'pepe',
          'bonk',
          'dogwifcoin',
          'floki',
          'popcat',
          'brett',
          'cat-in-a-dogs-world',
          'official-trump',
        ]
        const limit = Math.min(Math.max(Number(params.limit ?? 10), 2), 10)
        const coins = Array.isArray(params.coins)
          ? params.coins.slice(0, 10)
          : memeDefaults.slice(0, limit)
        const n = Math.min(params.days ?? 30, 90)
        const seriesList = coins.map((id, i) => ({
          label: displayCoin(id),
          color: ['violet', 'teal', 'pink', 'blue'][i % 4],
          values: walk(seed + i * 97, n, Math.max(10, 120 - i * 11)),
        }))
        return { series: seriesList[0].values, seriesList, xLabels: labelsFromNow(n) }
      }
      if (tool === 'get_trending_pools') {
        const n = 12
        const bubbles = Array.from({ length: n }, (_, i) => ({
          label: ['SOL', 'BONK', 'WIF', 'JUP', 'JTO', 'PYTH', 'RAY', 'ORCA', 'MNDE', 'SAMO', 'WEN', 'POPCAT'][i],
          x: ((hash(`${seed}:${i}`) % 4000) - 1600) / 100,
          y: 1e5 + (hash(`${seed}:y${i}`) % 500) * 1e5,
          r: 1e7 + (hash(`${seed}:r${i}`) % 800) * 1e7,
          color: ['teal', 'violet', 'pink', 'blue'][i % 4],
        }))
        return { series: bubbles.map((b) => b.y), bubbles }
      }
      const n = Math.min(params.days ?? 30, 90)
      return { series: walk(seed, n) }
    },
  }
}

function labelsFromNow(n) {
  const end = new Date()
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(end)
    d.setDate(end.getDate() - (n - 1 - i))
    return `${d.toLocaleString('en-US', { month: 'short' })} ${d.getDate()}`
  })
}

function walk(seed, n, start = 100) {
  let s = seed % 233280 || 7
  const rand = () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
  const out = []
  let v = start + rand() * 20
  for (let i = 0; i < n; i++) {
    v = Math.max(v * (1 + (rand() - 0.48) * 0.12), 1)
    out.push(Number(v.toFixed(2)))
  }
  return out
}

function hash(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0
  return h >>> 0
}
