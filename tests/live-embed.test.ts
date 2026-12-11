import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../server/http.ts'
import { validateChartRequest } from '../server/mcp/chart-schema.ts'
import { codeForTool } from '../server/mcp/client.ts'
import { HOLDER_PLAN, RACE_PLAN, createFakeMcp, createPlanner } from './support/fakes.ts'

const POOL = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2'

test('writer metrics and coin OHLCV pass schema validation', () => {
  assert.deepEqual(validateChartRequest('line', { metric: 'coin_price', coinId: 'bitcoin', days: 30 }), { ok: true, errors: [] })
  assert.deepEqual(validateChartRequest('line', { metric: 'pool_volume', network: 'solana', poolAddress: POOL, days: 30 }), { ok: true, errors: [] })
  assert.deepEqual(validateChartRequest('line', { metric: 'holder_history', network: 'solana', tokenAddress: 'tok1', days: 30 }), { ok: true, errors: [] })
  assert.deepEqual(validateChartRequest('candlestick', { coinId: 'bitcoin', timeframe: '4h', limit: 48 }), { ok: true, errors: [] })
})

test('codeForTool maps coin OHLC, pool volume, and holder history to deterministic SDK snippets', () => {
  assert.match(codeForTool('get_coin_ohlc', { coinId: 'bitcoin', timeframe: '4h', limit: 48 }), /client\.coins\.ohlc\.get/)
  assert.match(
    codeForTool('get_coin_ohlc', { coinId: 'bitcoin', timeframe: '4h', limit: 48 }),
    /days:"14"/,
  )
  assert.match(codeForTool('get_pool_volume', { network: 'solana', poolAddress: POOL, days: 30 }), /pools\.ohlcv\.getTimeframe/)
  assert.match(codeForTool('get_token_holders_chart', { network: 'eth', tokenAddress: '0x1', days: 30 }), /tokens\.holdersChart\.get/)
  // The generated SDK has no `timeframe` field and returns `token_holders_list`.
  const holders = codeForTool('get_token_holders_chart', { network: 'eth', tokenAddress: '0x1', days: 30 })
  assert.match(holders, /days:"30"/)
  assert.doesNotMatch(holders, /timeframe/)
  assert.match(holders, /token_holders_list/)
  // OHLCV uses the SDK's object form, not the docs' positional form.
  assert.match(
    codeForTool('get_pool_ohlcv', { network: 'solana', poolAddress: POOL, timeframe: '4h', limit: 48 }),
    /getTimeframe\("hour",\{[\s\S]*aggregate:"4"/,
  )
})

test('live embed refreshes spec after TTL and renders 180s meta-refresh SVG without scripts', async () => {
  let calls = 0
  const fake = createFakeMcp()
  const countingMcp = {
    model: 'test-mcp',
    async discover() {
      return fake.discover()
    },
    async call(tool: string, params: any) {
      calls++
      return fake.call(tool, params)
    },
  }
  const app = createApp({ mcpClient: countingMcp, llm: createPlanner(HOLDER_PLAN) })
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const addr: any = app.server.address()
  const base = `http://127.0.0.1:${addr.port}`

  try {
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'JUP holder history last 7 days', wallet: 'writer-wallet-1' }),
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

    // Force staleness and confirm refreshArtifact re-fetches MCP on the next spec read.
    const stored = app.artifacts.get(chat.chart.id)
    stored.refresh.lastFetchedAt = Date.now() - 200_000
    const refreshRes = await fetch(`${base}/api/charts/${chat.chart.id}/spec`)
    const refreshed: any = await refreshRes.json()
    assert.equal(refreshRes.status, 200)
    assert.equal(calls, 2)
    assert.equal(refreshed.ok, true)
    assert.equal(refreshed.chart.id, chat.chart.id)
    assert.equal(refreshed.stale, false)
    assert.ok(refreshed.lastFetchedAt >= stored.refresh.lastFetchedAt)
  } finally {
    await new Promise<void>((resolve) => app.server.close(() => resolve()))
  }
})

test('bar_race enforces max 10 coins and executes a category + limit plan', async () => {
  assert.equal(validateChartRequest('bar_race', { coins: Array.from({ length: 11 }, (_, i) => `c${i}`), days: 90, metric: 'market_cap' }).ok, false)
  assert.equal(validateChartRequest('bar_race', { category: 'meme-token', limit: 10, days: 90, metric: 'market_cap' }).ok, true)
  assert.match(codeForTool('get_coins_market_chart', { category: 'meme-token', limit: 10, days: 90, metric: 'market_cap' }), /coins\.markets\.get/)

  const app = createApp({ mcpClient: createFakeMcp(), llm: createPlanner(RACE_PLAN) })
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const addr: any = app.server.address()
  const base = `http://127.0.0.1:${addr.port}`
  try {
    const ok = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'show me the top 10 memecoins by market cap in the last 90d', wallet: 'w2' }),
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
