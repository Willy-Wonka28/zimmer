import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPipeline } from '../server/pipeline/pipeline.ts'
import { createAccountStore } from '../server/pipeline/quota.ts'
import { heuristicClassifier } from '../server/pipeline/intent.ts'
import { createMcpServer } from '../server/mcp/server.ts'

const SERIES = [100, 104, 99, 130, 128, 145]

function deps(overrides = {}) {
  const calls = []
  const mcpClient = {
    async call(tool, params) {
      calls.push({ tool, params })
      return { series: SERIES }
    },
  }
  const llm = {
    classify: heuristicClassifier,
    phrase: (prompt) => `caption from: ${prompt.includes('+45%') ? 'computed' : 'raw'}`,
  }
  return {
    calls,
    d: { mcpClient, llm, store: createAccountStore(), verifyPayment: () => false, ...overrides },
  }
}

test('website front door returns chart + exports + embed + attribution', async () => {
  const { d, calls } = deps()
  const pipeline = createPipeline(d)
  const r: any = await pipeline.run({ prompt: 'Solana DEX volume over the last 30 days', wallet: 'w1', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.kind, 'chart')
  assert.ok(r.chart.series[0].values.length > 1)
  assert.ok(r.chart.xLabels.length > 1)
  assert.equal(r.attribution.source, 'coingecko')
  assert.equal(r.attribution.text, 'Zimmer; Powered by CoinGecko')
  assert.equal(r.export.gif.toString('ascii', 0, 6), 'GIF89a')
  assert.equal(r.export.mp4.toString('ascii', 4, 8), 'ftyp')
  assert.match(r.embed, /<iframe/)
  assert.equal(r.remaining, 9)
  assert.equal(calls[0].tool, 'get_coin_market_chart')
  // Caption came from computed insight, not the raw series.
  assert.equal(r.caption, 'caption from: computed')
})

test('candlestick uses GeckoTerminal tool and attribution', async () => {
  const { d, calls } = deps()
  const pipeline = createPipeline(d)
  const r: any = await pipeline.run({
    prompt: 'SOL/USDC pool candles 1h',
    wallet: 'w2',
    chartType: 'candlestick',
    params: { poolAddress: 'pool1', timeframe: '1h', limit: 48 },
  })
  assert.equal(r.ok, true)
  assert.equal(calls[0].tool, 'get_pool_ohlcv')
  assert.equal(r.attribution.source, 'geckoterminal')
  assert.equal(r.attribution.text, 'Zimmer; Powered by GeckoTerminal')
})

test('the two reported prompts map to the right live tools and params', async () => {
  const marketCap = deps()
  const pipelineA = createPipeline(marketCap.d)
  const a = await pipelineA.run({ prompt: 'Solana market cap over the last 90 days', wallet: 'p1' })
  assert.equal(a.kind, 'chart')
  assert.equal(marketCap.calls[0].tool, 'get_coin_market_chart')
  assert.equal(marketCap.calls[0].params.metric, 'solana_market_cap')
  assert.equal(marketCap.calls[0].params.days, 90)

  const compare = deps()
  const pipelineB = createPipeline(compare.d)
  const b = await pipelineB.run({ prompt: 'ETH vs SOL, 7days', wallet: 'p2' })
  assert.equal(b.kind, 'chart')
  assert.equal(compare.calls[0].tool, 'get_coins_market_chart')
  assert.equal(compare.calls[0].params.days, 7)
  assert.deepEqual([...compare.calls[0].params.coins].sort(), ['ethereum', 'solana'])
})

test('decline is a normal chat message, not an error, and it still consumes quota', async () => {
  const { d } = deps()
  const pipeline = createPipeline(d)
  const r: any = await pipeline.run({ prompt: 'Write me a poem', wallet: 'w3' })
  assert.equal(r.ok, true)
  assert.equal(r.kind, 'decline')
  assert.ok(r.text.length > 0)
  assert.equal(r.remaining, 9)
  assert.equal(d.store.get('w3').generationsUsed, 1)
})

test('invalid params never reach the data layer', async () => {
  const { d, calls } = deps()
  const pipeline = createPipeline(d)
  const r = await pipeline.run({
    prompt: 'SOL price',
    wallet: 'w4',
    chartType: 'bar_race',
    params: { coins: ['solana'], days: 90, metric: 'market_cap' },
  })
  assert.equal(r.ok, false)
  assert.equal(r.kind, 'invalid')
  assert.equal(calls.length, 0)
})

test('limit gate: eleventh generation with neither key nor payment is rejected', async () => {
  const { d } = deps()
  d.store = createAccountStore({ w5: { wallet: 'w5', generationsUsed: 10 } })
  const pipeline = createPipeline(d)
  const r: any = await pipeline.run({ prompt: 'SOL price', wallet: 'w5' })
  assert.equal(r.ok, false)
  assert.equal(r.kind, 'limit')
  assert.equal(r.quota.showPaymentModal, true)
})

test('limit gate: verified payment continues', async () => {
  const { d } = deps()
  d.store = createAccountStore({ w6: { wallet: 'w6', generationsUsed: 10 } })
  d.verifyPayment = () => true
  const pipeline = createPipeline(d)
  const r: any = await pipeline.run({ prompt: 'SOL price', wallet: 'w6' })
  assert.equal(r.ok, true)
  assert.equal(r.quota.decision, 'zimmer-paid')
})

test('MCP front door returns only the artifact reference', async () => {
  const { d } = deps()
  const pipeline = createPipeline(d)
  const server = createMcpServer(pipeline)
  const res = await server.callTool(
    'generate_chart',
    { chart_type: 'line', params: { metric: 'solana_market_cap', days: 30 }, prompt: 'SOL market cap' },
    { wallet: 'w7' },
  )
  assert.equal(res.isError, false)
  const artifact = JSON.parse(res.content[0].text)
  assert.ok(artifact.id)
  assert.match(artifact.artifact, /format=gif$/)
  assert.equal(artifact.chart, undefined)
  assert.equal(artifact.export, undefined)
})

test('MCP artifacts land in the shared store and resolve like web exports', async () => {
  const stored = new Map()
  const artifacts = {
    set: (id, value) => stored.set(id, value),
    get: (id) => stored.get(id),
  }
  const { d } = deps({ artifacts })
  const pipeline = createPipeline(d)
  const server = createMcpServer(pipeline)
  const res = await server.callTool(
    'generate_chart',
    { chart_type: 'line', params: { metric: 'solana_market_cap', days: 30 }, prompt: 'SOL market cap' },
    { wallet: 'w8' },
  )
  const artifact = JSON.parse(res.content[0].text)
  const saved = stored.get(artifact.id)
  assert.ok(saved, 'MCP chart is registered for /e/:id and /export')
  assert.equal(saved.gif.toString('ascii', 0, 6), 'GIF89a')
  assert.equal(saved.attribution.source, 'coingecko')
  assert.match(artifact.exports.gif, /format=gif$/)
  assert.match(artifact.exports.mp4, /format=mp4$/)
})



