/**
 * CoinGecko hosted MCP client (JSON-RPC over HTTP / Streamable HTTP).
 *
 * - Authenticated with Zimmer's Analyst-plan key.
 * - Static discovery: `tools/list` fetched once at boot and cached.
 * - All data access is a structured `tools/call`; no query strings are built
 *   from LLM output anywhere.
 *
 * When no real key is configured, `createDemoMcpClient` returns deterministic
 * stub series so the app and the stub test suite run end to end without a key.
 */

export function createCoinGeckoMcpClient({ url, apiKey, model = 'mcp', fetchImpl = fetch }) {
  let nextId = 1
  let discovered = null

  async function rpc(method, params) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(apiKey ? { 'x-cg-pro-api-key': apiKey } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
    })
    if (!res.ok) throw new Error(`CoinGecko MCP HTTP ${res.status}`)
    const text = await res.text()
    const payload = parseMaybeSse(text)
    if (payload?.error) throw new Error(payload.error.message || 'MCP error')
    return payload?.result ?? payload
  }

  return {
    model,
    async discover() {
      if (!discovered) discovered = await rpc('tools/list', {})
      return discovered
    },
    async call(tool, params) {
      await this.discover()
      return rpc('tools/call', { name: tool, arguments: params })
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

/** Deterministic demo data source — used when no CoinGecko key is configured. */
export function createDemoMcpClient() {
  return {
    model: 'demo',
    async discover() {
      return { tools: [] }
    },
    async call(tool, params) {
      const n = tool === 'get_pool_ohlcv' ? Math.min(params.limit ?? 48, 120) : toolDependentLength(tool, params)
      const seed = hash(`${tool}:${JSON.stringify(params)}`)
      return { series: walk(seed, n), tool, params }
    },
  }
}

function toolDependentLength(tool, params) {
  if (tool === 'get_coin_market_chart') return Math.min(params.days ?? 30, 90)
  if (tool === 'get_global_market_data') return Math.min(params.days ?? 30, 90)
  if (tool === 'get_trending_pools') return 24
  return 30
}

function walk(seed, n) {
  let s = seed % 233280 || 7
  const rand = () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
  const out = []
  let v = 40 + rand() * 60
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
