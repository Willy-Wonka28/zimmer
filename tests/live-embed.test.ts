import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../server/http.ts'
import { validateChartRequest } from '../server/mcp/chart-schema.ts'
import { createDemoMcpClient, codeForTool } from '../server/mcp/client.ts'

test('new writer metrics and coin OHLCV pass schema validation', () => {
  assert.deepEqual(validateChartRequest('line', { metric: 'coin_price', coinId: 'bitcoin', days: 30 }), { ok: true, errors: [] })
  assert.deepEqual(validateChartRequest('line', { metric: 'pool_liquidity', network: 'solana', poolAddress: 'pool1', days: 30 }), { ok: true, errors: [] })
  assert.deepEqual(validateChartRequest('line', { metric: 'holder_history', network: 'solana', tokenAddress: 'tok1', days: 30 }), { ok: true, errors: [] })
  assert.deepEqual(validateChartRequest('candlestick', { coinId: 'bitcoin', timeframe: '4h', limit: 48 }), { ok: true, errors: [] })
})

test('codeForTool maps coin OHLC, pool info, and holder history to CoinGecko SDK', () => {
  assert.match(codeForTool('get_coin_ohlc', { coinId: 'bitcoin', limit: 48 }), /client\.coins\.ohlc\.get/)
  assert.match(
    codeForTool('get_coin_ohlc', { coinId: 'bitcoin', limit: 48 }),
    /vs_currency: 'usd'[\s\S]*days: "14"/,
  )
  assert.match(codeForTool('get_pool_info', { network: 'solana', poolAddress: 'p1', days: 30 }), /pools\.getAddress/)
  assert.match(codeForTool('get_token_holders_chart', { network: 'eth', tokenAddress: '0x1', days: 30 }), /tokens\.holdersChart\.get/)
  // The generated SDK has no `timeframe` field and returns `token_holders_list`.
  const holders = codeForTool('get_token_holders_chart', { network: 'eth', tokenAddress: '0x1', days: 30 })
  assert.match(holders, /days: "30"/)
  assert.doesNotMatch(holders, /timeframe/)
  assert.match(holders, /token_holders_list/)
  // OHLCV uses the SDK's object form, not the docs' positional form.
  assert.match(
    codeForTool('get_pool_ohlcv', { network: 'solana', poolAddress: 'p1', timeframe: '4h', limit: 48 }),
    /getTimeframe\("hour", \{[\s\S]*aggregate: "4"/,
  )
})

test('live embed refreshes spec after TTL and renders 180s meta-refresh SVG without scripts', async () => {
  let calls = 0
  const demo = createDemoMcpClient()
  const countingMcp = {
    model: 'demo',
    async discover() { return demo.discover() },
    async call(tool: string, params: any) {
      calls++
      return demo.call(tool, params)
    },
  }
  const app = createApp({ mcpClient: countingMcp })
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const addr: any = app.server.address()
  const base = `http://127.0.0.1:${addr.port}`

  try {
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'BONK holder history last 30 days', wallet: 'writer-wallet-1' }),
    })
    const chat: any = await res.json()
    assert.equal(chat.ok, true)
    assert.equal(chat.chart.unit, 'count')
    assert.equal(calls, 1)

    // Within 180s TTL: /api/charts/:id/spec serves cached data without re-calling MCP.
    const specRes = await fetch(`${base}/api/charts/${chat.chart.id}/spec`)
    const spec: any = await specRes.json()
    assert.equal(spec.ok, true)
    assert.equal(spec.refreshIntervalSec, 180)
    assert.equal(calls, 1)

    // Force staleness and confirm refreshArtifact re-fetches MCP.
    const stored = app.artifacts.get(chat.chart.id)
    stored.refresh.lastFetchedAt = Date.now() - 200_000
    const embedRes = await fetch(`${base}/e/${chat.chart.id}`)
    const html = await embedRes.text()
    assert.equal(embedRes.status, 200)
    assert.equal(calls, 2)
    assert.match(html, /<meta http-equiv="refresh" content="180">/)
    assert.match(html, /<svg\b/)
    assert.match(html, /Live · 180s/)
    assert.equal(/<script/i.test(html), false)
  } finally {
    await new Promise<void>((resolve) => app.server.close(() => resolve()))
  }
})

test('bar_race enforces max 10 coins and supports category + limit', async () => {
  assert.equal(validateChartRequest('bar_race', { coins: Array.from({ length: 11 }, (_, i) => `c${i}`), days: 90, metric: 'market_cap' }).ok, false)
  assert.equal(validateChartRequest('bar_race', { category: 'meme-token', limit: 10, days: 90, metric: 'market_cap' }).ok, true)
  assert.match(codeForTool('get_coins_market_chart', { category: 'meme-token', limit: 10, days: 90 }), /coins\.markets\.get/)

  const app = createApp({ mcpClient: createDemoMcpClient() })
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const addr: any = app.server.address()
  const base = `http://127.0.0.1:${addr.port}`
  try {
    const over = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'show me the top 15 memecoins by market cap in the last 90d', wallet: 'w1' }),
    })
    const overBody: any = await over.json()
    assert.equal(overBody.kind, 'decline')
    assert.match(overBody.text, /10/)

    const ok = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'show me the top 10 memecoins by market cap in the last 90d, bar chart horizontal animated', wallet: 'w2' }),
    })
    const okBody: any = await ok.json()
    assert.equal(okBody.kind, 'chart')
    assert.equal(okBody.chart.kind, 'bar')
    assert.equal(okBody.chart.series.length, 10)
    assert.equal(okBody.chart.frames[0].items.length, 10)
  } finally {
    await new Promise<void>((resolve) => app.server.close(() => resolve()))
  }
})
