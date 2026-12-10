import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../server/http.ts'
import { zimmerToolDefinitions } from '../server/mcp/tools.ts'

let server
let base

before(async () => {
  const config = {
    port: 0,
    coingeckoApiKey: '',
    coingeckoMcpUrl: 'http://localhost:1/mcp',
    openrouterApiKey: '',
    openrouterModel: 'test-model',
    publicBaseUrl: 'http://localhost:8787',
    solanaRpcUrl: 'http://localhost:1',
    treasuryAddress: '',
  }
  const app = createApp({ config })
  server = app.server
  await new Promise((resolve) => server.listen(0, resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise((resolve) => server.close(resolve)))

async function chat(prompt, wallet, extra = {}) {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, wallet, ...extra }),
  })
  return { status: res.status, body: (await res.json()) as any }
}

test('health reports demo data mode when no key is set', async () => {
  const res = await fetch(`${base}/api/health`)
  const body: any = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.dataMode, 'demo')
  assert.equal(body.coingeckoKey, false)
})

test('POST /api/chat returns a wired chart with exports + attribution + embed', async () => {
  const { status, body } = await chat('Solana DEX volume over the last 30 days', 'http-wallet-1')
  assert.equal(status, 200)
  assert.equal(body.kind, 'chart')
  assert.ok(body.chart.series[0].values.length > 1)
  assert.equal(body.chart.sourceKind, 'coingecko')
  assert.equal(body.attribution.text, 'Zimmer; Powered by CoinGecko')
  assert.match(body.embed, /<iframe/)
  assert.match(body.exports.gif, /\/api\/charts\/.+\/export\?format=gif$/)
  assert.equal(body.remaining, 9)
})

test('GET export serves a typed GIF and MP4', async () => {
  const { body } = await chat('Solana DEX volume over the last 30 days', 'http-wallet-2')
  const gif = await fetch(`${base}${body.exports.gif}`)
  assert.equal(gif.headers.get('content-type'), 'image/gif')
  const gifBuf = Buffer.from(await gif.arrayBuffer())
  assert.equal(gifBuf.toString('ascii', 0, 6), 'GIF89a')

  const mp4 = await fetch(`${base}${body.exports.mp4}`)
  assert.equal(mp4.headers.get('content-type'), 'video/mp4')
  const mp4Buf = Buffer.from(await mp4.arrayBuffer())
  assert.equal(mp4Buf.toString('ascii', 4, 8), 'ftyp')
})

test('candlestick request uses GeckoTerminal attribution', async () => {
  const { body } = await chat('Show BONK/SOL pool candles, 1h', 'http-wallet-3')
  assert.equal(body.kind, 'chart')
  assert.equal(body.chart.kind, 'candlestick')
  assert.equal(body.attribution.source, 'geckoterminal')
  assert.equal(body.attribution.text, 'Zimmer; Powered by GeckoTerminal')
})

test('bubble request is also on-chain (second Solana GeckoTerminal chart type)', async () => {
  const { body } = await chat('Bubble chart of Solana movers this week', 'http-wallet-4')
  assert.equal(body.kind, 'chart')
  assert.equal(body.chart.kind, 'bubble')
  assert.equal(body.attribution.source, 'geckoterminal')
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
          params: { metric: 'solana_market_cap', days: 30 },
          prompt: 'Solana market cap, last 30 days',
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

test('embed page is valid HTML and iframe-ready', async () => {
  const { body } = await chat('Solana DEX volume over the last 30 days', 'http-wallet-embed')
  const id = body.chart.id
  const res = await fetch(`${base}/e/${id}`)
  assert.equal(res.status, 200)
  const html = await res.text()
  assert.match(html, /<!doctype html>/i)
  assert.match(html, /Powered by (CoinGecko|GeckoTerminal)/)
  assert.equal(/<script/i.test(html), false)
})
