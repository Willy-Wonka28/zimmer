import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPipeline } from '../server/pipeline/pipeline.ts'
import { createAccountStore } from '../server/pipeline/quota.ts'
import { createMcpServer } from '../server/mcp/server.ts'
import {
  BUBBLE_PLAN,
  LINE_PLAN,
  LINE_PLAN_DIRECT,
  POOL_CANDLE_PLAN,
  createFakeMcp,
  createPlanner,
  pipelineDeps,
} from './support/fakes.ts'

test('web front door: the model plans once, then the backend resolves and executes', async () => {
  const { deps, calls } = pipelineDeps()
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Solana market cap over the last 30 days', wallet: 'w1', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.kind, 'chart')
  assert.equal(r.chartType, 'line')
  assert.ok(r.chart.series[0].values.length > 1)
  assert.ok(r.chart.xLabels.length > 1)
  assert.equal(r.attribution.source, 'coingecko')
  assert.equal(r.attribution.text, 'Zimmer; Powered by CoinGecko API')
  assert.equal(r.attribution.prefix, 'Powered by')
  assert.equal(r.attribution.style, 'logo')
  assert.equal(r.attribution.logo.src, '/brand/coingecko-api-lockup.svg')
  assert.match(r.embed, /<iframe/)
  assert.match(r.exports.gif, /\/api\/charts\/.+\/export\?format=gif$/)
  assert.match(r.exports.mp4, /\/api\/charts\/.+\/export\?format=mp4$/)
  assert.equal(r.remaining, 9)

  // The model resolved "Solana" first, then the data adapter ran with a canonical id.
  assert.deepEqual(calls.map((c) => c.tool), ['resolve_coin', 'get_coin_market_chart'])
  assert.equal(calls[1].params.coinId, 'solana')
  assert.equal(calls[1].params.coinQuery, undefined)

  // One planning call, with the discovered upstream catalogue and adapters.
  assert.equal(deps.llm.calls.length, 1)
  assert.ok(deps.llm.calls[0].catalogue.upstream.some((t: any) => t.name === 'execute'))
  assert.equal(deps.llm.calls[0].catalogue.adapters.length, 11)

  // The caption is computed in code, not written by a second LLM call.
  assert.equal(r.caption, 'Solana market cap increased by 45% over the observed period.')
})

test('candlestick pool plans route to the pool adapter and on-chain attribution', async () => {
  const { deps, calls } = pipelineDeps({ llm: createPlanner(POOL_CANDLE_PLAN) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Candles for the specified test pool, 1h', wallet: 'w2', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.chart.kind, 'candlestick')
  assert.equal(calls[0].tool, 'get_pool_ohlcv')
  assert.equal(r.attribution.source, 'geckoterminal')
  assert.equal(r.attribution.text, 'Zimmer; On-chain data provided by CoinGecko API')
  assert.equal(r.attribution.prefix, 'On-chain data provided by')
  assert.equal(r.attribution.style, 'logo')
  assert.equal(r.attribution.logo.src, '/brand/coingecko-api-lockup.svg')
  assert.equal(r.attribution.href, 'https://www.coingecko.com/en/api')
})

test('a web caller cannot inject chartType or params to bypass the planner', async () => {
  const declined = { action: 'decline_request', reason: 'Not a data request.', suggestion: 'Ask for market data.' }
  const { deps, calls } = pipelineDeps({ llm: createPlanner(declined) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({
    prompt: 'hello',
    wallet: 'w3',
    surface: 'web',
    chartType: 'bubble',
    params: { coins: ['solana', 'bitcoin'], window: '7d', metric: 'market_cap' },
  })

  assert.equal(r.ok, true)
  assert.equal(r.kind, 'decline')
  assert.equal(calls.length, 0)
  assert.equal(deps.llm.calls.length, 1)
})

test('decline is a normal chat message and still consumes quota', async () => {
  const declined = { action: 'decline_request', reason: 'Future predictions are not supported.' }
  const { deps } = pipelineDeps({ llm: createPlanner(declined) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Will SOL moon?', wallet: 'w4', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.kind, 'decline')
  assert.ok(r.text.length > 0)
  assert.equal(r.remaining, 9)
  assert.equal(deps.store.get('w4').generationsUsed, 1)
})

test('a plan naming an incompatible adapter is rejected before any data call', async () => {
  const badPlan = { ...LINE_PLAN_DIRECT, dataTool: 'get_coin_bubbles' }
  const { deps, calls } = pipelineDeps({ llm: createPlanner(badPlan) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Solana market cap', wallet: 'w5', surface: 'web' })

  assert.equal(r.ok, false)
  assert.equal(r.kind, 'error')
  assert.equal(r.code, 'INVALID_PLAN')
  assert.equal(calls.length, 0)
})

test('without a planning model the pipeline fails closed', async () => {
  const { deps, calls } = pipelineDeps({ llm: undefined })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Solana market cap', wallet: 'w6', surface: 'web' })

  assert.equal(r.ok, false)
  assert.equal(r.kind, 'error')
  assert.equal(r.code, 'AI_UNAVAILABLE')
  assert.equal(calls.length, 0)
})

test('an unresolved asset fails closed before the data adapter runs', async () => {
  const plan = { ...LINE_PLAN, params: { coinQuery: 'not-a-real-coin', metric: 'coin_market_cap', days: 30 } }
  const { deps, calls } = pipelineDeps({ llm: createPlanner(plan) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'chart that coin', wallet: 'w7', surface: 'web' })

  assert.equal(r.ok, false)
  assert.equal(r.code, 'ASSET_NOT_RESOLVED')
  assert.deepEqual(calls.map((c) => c.tool), ['resolve_coin'])
})

test('limit gate: the eleventh free generation is rejected before planning', async () => {
  const { deps } = pipelineDeps()
  deps.store = createAccountStore({ w8: { wallet: 'w8', generationsUsed: 10 } })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'SOL price', wallet: 'w8', surface: 'web' })

  assert.equal(r.ok, false)
  assert.equal(r.kind, 'limit')
  assert.equal(r.quota.showPaymentModal, true)
  assert.equal(deps.llm.calls.length, 0)
})

test('limit gate: verified payment continues on the paid path', async () => {
  const { deps } = pipelineDeps({ verifyPayment: () => true })
  deps.store = createAccountStore({ w9: { wallet: 'w9', generationsUsed: 10 } })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'SOL price', wallet: 'w9', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.kind, 'chart')
  assert.equal(r.quota.decision, 'zimmer-paid')
})

test('MCP front door returns only the artifact reference', async () => {
  const { deps, stored } = pipelineDeps({ llm: undefined })
  const pipeline = createPipeline(deps)
  const server = createMcpServer(pipeline)
  const res = await server.callTool(
    'generate_chart',
    { chart_type: 'line', params: LINE_PLAN_DIRECT.params },
    { wallet: 'w10' },
  )

  assert.equal(res.isError, false)
  const artifact = JSON.parse(res.content[0].text)
  assert.ok(artifact.id)
  assert.match(artifact.artifact, /format=gif$/)
  assert.match(artifact.exports.mp4, /format=mp4$/)
  assert.equal(artifact.chart, undefined)
  assert.equal(artifact.export, undefined)
  assert.equal(stored.get(artifact.id).chart.kind, 'line')
})

test('MCP decline_request returns a normal text message', async () => {
  const pipeline = createPipeline(pipelineDeps().deps)
  const server = createMcpServer(pipeline)
  const res = await server.callTool('decline_request', { reason: 'No.', suggestion: 'Try market data.' })
  assert.equal(res.isError, false)
  assert.match(res.content[0].text, /market data/)
})

test('generate_alternative keeps the original request and prepends the explanation', async () => {
  const alternative = {
    action: 'generate_alternative',
    chartType: 'line',
    dataTool: 'get_coin_market_chart',
    params: LINE_PLAN_DIRECT.params,
    captionTemplate: LINE_PLAN.captionTemplate,
    message: 'Showing this as a line chart.',
  }
  const { deps } = pipelineDeps({ llm: createPlanner(alternative) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Make this a pie chart', wallet: 'w11', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.kind, 'chart')
  assert.match(r.text, /^Showing this as a line chart\./)
  assert.equal(r.alternativeMessage, 'Showing this as a line chart.')
  assert.doesNotMatch(r.chart.caption, /Showing this as a line chart/)
})

test('bubble plans keep their own computed caption and market source', async () => {
  const { deps, calls } = pipelineDeps({ llm: createPlanner(BUBBLE_PLAN) })
  const pipeline = createPipeline(deps)
  const r: any = await pipeline.run({ prompt: 'Bubble chart of Solana movers', wallet: 'w12', surface: 'web' })

  assert.equal(r.ok, true)
  assert.equal(r.chart.kind, 'bubble')
  assert.equal(calls[0].tool, 'get_coin_bubbles')
  assert.equal(r.attribution.source, 'coingecko')
  assert.match(r.caption, /Bubble size:/)
  assert.equal(r.chart.bubbles.length, 2)
})

test('a malformed plan is rejected at the parser boundary', async () => {
  const { createLlm } = await import('../server/llm/openrouter.ts')
  const llm = createLlm({
    apiKeys: ['k'],
    model: 'test',
    fetchImpl: (async () =>
      new Response(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name:'plan_history', arguments:'{}' } }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as any,
  })
  await assert.rejects(() => (llm as any).plan('x', { upstream: [], adapters: [{name:'get_coin_market_chart'},{name:'resolve_coin'}] }), /Missing required fields/)
})

test('dependent token and pool lookups execute without another model call',async()=>{
  for(const [plan,lookup,expected] of [
    [{...LINE_PLAN_DIRECT,dataTool:'get_token_holders_chart',params:{metric:'holder_history',coinId:'jupiter-exchange-solana',network:'solana',days:30}},'resolve_token',{tokenAddress:'test-token-address'}],
    [{...POOL_CANDLE_PLAN,params:{network:'ethereum',poolQuery:'WETH/DAI',timeframe:'1h',limit:24}},'resolve_pool',{poolAddress:'test-pool-address'}],
  ] as any[]) {
    const {deps,calls}=pipelineDeps({llm:createPlanner(plan)})
    const original=deps.mcpClient.call.bind(deps.mcpClient)
    deps.mcpClient.call=async(tool,params)=>{if(tool===lookup){calls.push({tool,params});return expected}return original(tool,params)}
    const result=await createPipeline(deps).run({prompt:'historical chart',wallet:'lookup',surface:'web'})
    assert.equal(result.ok,true)
    assert.equal(deps.llm.calls.length,1)
    assert.deepEqual(calls.map(c=>c.tool),[lookup,plan.dataTool])
    assert.equal(calls[1].params.coinId,undefined)
    assert.equal(calls[1].params.poolQuery,undefined)
  }
})

test('clarification returns one concise message and preserves intentional quota charging',async()=>{
  const {deps,calls}=pipelineDeps({llm:createPlanner({action:'clarify_request',reason:'Which network do you mean?'})})
  const result=await createPipeline(deps).run({prompt:'token holders',wallet:'clarify',surface:'web'})
  assert.equal(result.text,'Which network do you mean?')
  assert.equal(result.decision,'clarify_request')
  assert.equal(result.remaining,9)
  assert.equal(calls.length,0)
})
