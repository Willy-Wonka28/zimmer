import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createLlm, parsePlan } from '../server/llm/openrouter.ts'

const VALID_PLAN = {
  action: 'generate_chart',
  chart_type: 'line',
  data_tool: 'get_coin_market_chart',
  params: { coinId: 'solana', metric: 'coin_market_cap', days: 30 },
  title: 'Solana market cap',
  caption_template: '{asset} {direction} by {absolute_change_pct}% over the observed period.',
}

function jsonResponse(content: string, status = 200) {
  return new Response(JSON.stringify({ choices: [{ finish_reason:'tool_calls', message: { content:null,tool_calls:[{type:'function',function:{name:'submit_plan',arguments:content}}] } }] }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test('a 429 rotates to the next key and retries the same planning request', async () => {
  const used: string[] = []
  let calls = 0
  const fakeFetch = async (_url: string, init: any) => {
    used.push(init.headers.authorization.replace('Bearer ', ''))
    calls++
    if (calls <= 2) return jsonResponse('rate limited', 429)
    return jsonResponse(JSON.stringify(VALID_PLAN))
  }

  const llm = createLlm({ apiKeys: ['key-a', 'key-b', 'key-c'], model: 'test', fetchImpl: fakeFetch as any })
  assert.equal(llm.keyCount, 3)

  const out: any = await llm.plan('Solana market cap', { upstream: [], adapters: [] })
  assert.equal(out.action, 'generate_chart')
  assert.equal(out.chartType, 'line')
  assert.equal(out.dataTool, 'get_coin_market_chart')
  assert.equal(out.params.coinId, 'solana')
  assert.deepEqual(used, ['key-a', 'key-b', 'key-c'])
})

test('the cursor stays on the key that worked for the next call', async () => {
  const used: string[] = []
  let firstCall = true
  const fakeFetch = async (_url: string, init: any) => {
    used.push(init.headers.authorization.replace('Bearer ', ''))
    if (firstCall) {
      firstCall = false
      return jsonResponse('rate limited', 429)
    }
    return jsonResponse(JSON.stringify(VALID_PLAN))
  }

  const llm = createLlm({ apiKeys: ['key-a', 'key-b'], model: 'test', fetchImpl: fakeFetch as any })
  await llm.plan('one', {})
  await llm.plan('two', {})
  assert.deepEqual(used, ['key-a', 'key-b', 'key-b'])
})

test('all keys rate limited surfaces a 429 instead of inventing content', async () => {
  const llm = createLlm({
    apiKeys: ['key-a', 'key-b', 'key-c'],
    model: 'test',
    fetchImpl: (async () => jsonResponse('rate limited', 429)) as any,
  })
  await assert.rejects(() => llm.plan('x', {}), /429/)
})

test('numbered keys and a comma list collapse into one deduped ping-pong list', () => {
  const llm = createLlm({
    apiKeys: ['one,two', 'two', 'three'],
    model: 'test',
    fetchImpl: (async () => jsonResponse('{}')) as any,
  })
  assert.equal(llm.keyCount, 3)
})

test('no keys disables the planner instead of falling back to heuristics', () => {
  const llm = createLlm({ apiKeys: [], model: 'test' })
  assert.equal(llm.enabled, false)
  assert.equal((llm as any).plan, undefined)
})

test('parsePlan accepts a strict chart plan and rejects unknown fields', () => {
  const plan: any = parsePlan(JSON.stringify(VALID_PLAN))
  assert.equal(plan.chartType, 'line')
  assert.equal(plan.dataTool, 'get_coin_market_chart')
  assert.equal(plan.captionTemplate, VALID_PLAN.caption_template)

  assert.throws(() => parsePlan(JSON.stringify({ ...VALID_PLAN, surprise: true })), /Unexpected plan fields/)
  assert.throws(() => parsePlan(JSON.stringify({ ...VALID_PLAN, action: 'generate_chart', message: 'why' })), /Unexpected alternative explanation/)
})

test('parsePlan keeps declines tiny and rejects invented fields', () => {
  const decline: any = parsePlan(JSON.stringify({ action: 'decline_request', reason: 'Future data is unavailable.' }))
  assert.equal(decline.action, 'decline_request')
  assert.equal(decline.reason, 'Future data is unavailable.')

  assert.throws(() => parsePlan(JSON.stringify({ action: 'decline_request', reason: 'x', tool: 'sql' })), /Unexpected decline fields/)
  assert.throws(() => parsePlan(JSON.stringify({ action: 'generate_chart', chart_type: 'pie', data_tool: 'x', params: {}, title: 'x', caption_template: 'x' })), /Unsupported caption template/)
})

test('planner uses one forced function call, bounded reasoning and a compact catalogue', async () => {
  let count = 0
  const llm = createLlm({apiKey:'test',model:'test',fetchImpl:(async (_url,init)=>{
    count++
    const body=JSON.parse(String(init.body))
    assert.equal(body.max_tokens,4096)
    assert.equal(body.reasoning.effort,'low')
    assert.equal(body.tool_choice.function.name,'submit_plan')
    assert.equal(body.tools.length,1)
    assert.equal(body.response_format,undefined)
    assert.equal(body.messages[0].content.includes('huge-unused-transport-schema'),false)
    return jsonResponse(JSON.stringify({...VALID_PLAN,params:{...VALID_PLAN.params,days:90}}))
  }) as any})
  const result=await llm.plan('Solana market cap over the last 90 days',{upstream:[{name:'execute',description:'huge-unused-transport-schema'}],adapters:[]})
  assert.equal(result.params.days,90)
  assert.equal(count,1)
})

test('truncated or missing tool calls fail closed without an extra model turn',async()=>{
  for (const choice of [{finish_reason:'length',message:{content:null}},{finish_reason:'stop',message:{content:'{}'}}]) {
    let count=0
    const llm=createLlm({apiKey:'test',model:'test',fetchImpl:(async()=>{count++;return new Response(JSON.stringify({choices:[choice]}))}) as any})
    await assert.rejects(()=>llm.plan('Bitcoin price',{}),/token budget|exactly one submit_plan/)
    assert.equal(count,1)
  }
})

test('clarification and decline messages are limited to 160 characters',()=>{
  assert.equal(parsePlan(JSON.stringify({action:'clarify_request',reason:'Which network do you mean?'})).action,'clarify_request')
  assert.throws(()=>parsePlan(JSON.stringify({action:'decline_request',reason:'x'.repeat(161)})),/Invalid decline/)
})
