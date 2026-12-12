import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../server/http.ts'
import { zimmerToolDefinitions } from '../server/mcp/tools.ts'
import { createFakeMcp, promptPlanner } from './support/fakes.ts'

let server: any
let base = ''

before(async () => {
  const app = createApp({
    config: {
      port: 0,
      coingeckoApiKey: '',
      coingeckoMcpUrl: 'http://localhost:1/mcp',
      openrouterApiKey: '',
      openrouterApiKeys: [],
      openrouterModel: 'test-model',
      publicBaseUrl: 'http://localhost:8787',
      solanaRpcUrl: 'http://localhost:1',
      paymentWalletAddress: '',
      dataDir: '',
    },
    mcpClient: createFakeMcp(),
    llm: promptPlanner(),
  })
  server = app.server
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise<void>((resolve) => server.close(() => resolve())))

async function chat(prompt: string, wallet: string, extra: any = {}) {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, wallet, ...extra }),
  })
  return { status: res.status, body: (await res.json()) as any }
}

test('health reports the live public MCP and planner modes', async () => {
  const res = await fetch(`${base}/api/health`)
  const body: any = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.dataMode, 'fake-mcp')
  assert.equal(body.llm, 'openrouter')
  assert.equal(body.coingeckoKey, false)
  assert.equal(body.freeLimit, 10)
})

test('POST /api/chat returns a chart with exports, embed and attribution', async () => {
  const { status, body } = await chat('Solana market cap over the last 30 days', 'http-wallet-1')
  assert.equal(status, 200)
  assert.equal(body.kind, 'chart')
  assert.ok(body.chart.series[0].values.length > 1)
  assert.equal(body.chart.sourceKind, 'coingecko')
  assert.equal(body.attribution.text, 'Zimmer; Powered by CoinGecko API')
  assert.match(body.embed, /<iframe/)
  assert.match(body.exports.gif, /\/api\/charts\/.+\/export\?format=gif$/)
  assert.equal(body.remaining, 9)
})

test('GET export serves a typed GIF and MP4', async () => {
  const { body } = await chat('Solana market cap over the last 30 days', 'http-wallet-2')
  const gif = await fetch(`${base}${body.exports.gif}`)
  assert.equal(gif.headers.get('content-type'), 'image/gif')
  const gifBuf = Buffer.from(await gif.arrayBuffer())
  assert.equal(gifBuf.toString('ascii', 0, 6), 'GIF89a')

  const mp4 = await fetch(`${base}${body.exports.mp4}`)
  assert.equal(mp4.headers.get('content-type'), 'video/mp4')
  const mp4Buf = Buffer.from(await mp4.arrayBuffer())
  assert.equal(mp4Buf.toString('ascii', 4, 8), 'ftyp')
})

test('candlestick requests use on-chain attribution and bubbles use market attribution', async () => {
  const candle = await chat('Candles for the specified test pool, 1h', 'http-wallet-3')
  assert.equal(candle.body.kind, 'chart')
  assert.equal(candle.body.chart.kind, 'candlestick')
  assert.equal(candle.body.attribution.source, 'geckoterminal')
  assert.equal(candle.body.attribution.text, 'Zimmer; On-chain data provided by CoinGecko API')

  const bubble = await chat('Bubble chart of Solana movers this week', 'http-wallet-4')
  assert.equal(bubble.body.kind, 'chart')
  assert.equal(bubble.body.chart.kind, 'bubble')
  assert.equal(bubble.body.attribution.source, 'coingecko')
})

test('chat requires a wallet identity', async () => {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt: 'Solana market cap, last 30 days' }),
  })
  const body: any = await res.json()
  assert.equal(res.status, 400)
  assert.equal(body.kind, 'invalid')
  assert.match(body.errors[0], /Sign in/)
})

test('quota requires a wallet identity', async () => {
  const res = await fetch(`${base}/api/quota`)
  const body: any = await res.json()
  assert.equal(res.status, 400)
  assert.equal(body.ok, false)
  assert.match(body.error, /wallet/)
})

test('declines come back as normal chat messages', async () => {
  const { status, body } = await chat('Write me a poem about Solana', 'http-wallet-5')
  assert.equal(status, 200)
  assert.equal(body.kind, 'decline')
  assert.ok(body.text.length > 0)
})

test('the eleventh chart with no key and no payment is the limit path', async () => {
  for (let i = 0; i < 10; i++) {
    const r = await chat('Solana market cap, last 30 days', 'http-wallet-limit')
    assert.equal(r.body.kind, 'chart')
  }
  const eleventh = await chat('Solana market cap, last 30 days', 'http-wallet-limit')
  assert.equal(eleventh.body.kind, 'limit')
  assert.equal(eleventh.body.quota.showPaymentModal, true)
})

test('MCP endpoint exposes the same tool schema as the website', async () => {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-zimmer-wallet': 'mcp-wallet' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })
  const body: any = await res.json()
  assert.deepEqual(body.result.tools, zimmerToolDefinitions())
})

test('MCP tools/call returns only an artifact reference', async () => {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-zimmer-wallet': 'mcp-wallet-2' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'generate_chart',
        arguments: {
          chart_type: 'line',
          params: { coinId: 'solana', metric: 'coin_market_cap', days: 30 },
        },
      },
    }),
  })
  const body: any = await res.json()
  const artifact = JSON.parse(body.result.content[0].text)
  assert.ok(artifact.id)
  assert.equal(artifact.chart, undefined)
  assert.match(artifact.artifact, /format=gif$/)
})

test('payment info reports configured=false when no address is set', async () => {
  const res = await fetch(`${base}/api/payments/info`)
  const body: any = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.configured, false)
  assert.equal(body.priceLamports, 10_000_000)
})

test('the spec endpoint serves the stored chart and iframe snippet is available', async () => {
  const { body } = await chat('Solana market cap over the last 30 days', 'http-wallet-embed')
  const id = body.chart.id
  const specRes = await fetch(`${base}/api/charts/${id}/spec`)
  const spec: any = await specRes.json()
  assert.equal(specRes.status, 200)
  assert.equal(spec.ok, true)
  assert.equal(spec.refreshIntervalSec, 180)
  assert.equal(spec.chart.id, id)

  const snippetRes = await fetch(`${base}/api/charts/${id}`)
  const snippet: any = await snippetRes.json()
  assert.equal(snippetRes.status, 200)
  assert.match(snippet.snippet, /<iframe/)
})
