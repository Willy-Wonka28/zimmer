import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createLlm, parsePlan, PLANNING_TOOLS } from '../server/llm/openrouter.ts'

const VALID_PLAN = {coinQuery:'Solana',metric:'coin_market_cap',days:30}
const CATALOGUE={upstream:[{name:'execute'}],adapters:[{name:'get_coin_market_chart'},{name:'resolve_coin'}]}

function jsonResponse(content: string, status = 200) {
  return new Response(JSON.stringify({ choices: [{ finish_reason:'tool_calls', message: { content:null,tool_calls:[{type:'function',function:{name:'plan_history',arguments:content}}] } }] }), {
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

  const out: any = await llm.plan('Solana market cap', CATALOGUE)
  assert.equal(out.action, 'generate_chart')
  assert.equal(out.chartType, 'line')
  assert.equal(out.dataTool, 'get_coin_market_chart')
  assert.equal(out.params.coinQuery, 'Solana')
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
  await llm.plan('one', CATALOGUE)
  await llm.plan('two', CATALOGUE)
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

test('a chart plan needs neither caption nor title nor duplicate adapter name',()=>{
  const plan=parsePlan(JSON.stringify(VALID_PLAN),'plan_history')
  assert.equal(plan.chartType,'line');assert.equal(plan.dataTool,'get_coin_market_chart');assert.equal(plan.captionTemplate,undefined)
  assert.throws(()=>parsePlan(JSON.stringify({...VALID_PLAN,surprise:true}),'plan_history'),/Unexpected plan fields/)
  assert.throws(()=>parsePlan(JSON.stringify({...VALID_PLAN,metric:'dex_volume'}),'plan_history'),/Invalid chart parameters/)
})
test('decline and clarify are dedicated tools',()=>{
  assert.equal(parsePlan(JSON.stringify({reason:'Future data is unavailable.'}),'decline_request').action,'decline_request')
  assert.throws(()=>parsePlan(JSON.stringify({reason:'x',tool:'sql'}),'decline_request'),/Unexpected plan fields/)
  assert.throws(()=>parsePlan('{}','plan_history'),/Missing required fields/)
})

test('planner uses one forced function call, bounded reasoning and a compact catalogue', async () => {
  let count = 0
  const llm = createLlm({apiKey:'test',model:'test',fetchImpl:(async (_url,init)=>{
    count++
    const body=JSON.parse(String(init.body))
    assert.equal(body.max_tokens,4096)
    assert.equal(body.reasoning.effort,'low')
    assert.equal(body.tool_choice,'required')
    assert.equal(body.tools.length,3)
    assert.equal(body.response_format,undefined)
    assert.equal(body.messages[0].content.includes('huge-unused-transport-schema'),false)
    return jsonResponse(JSON.stringify({...VALID_PLAN,days:90}))
  }) as any})
  const result=await llm.plan('Solana market cap over the last 90 days',{upstream:[{name:'execute',description:'huge-unused-transport-schema'}],adapters:CATALOGUE.adapters})
  assert.equal(result.params.days,90)
  assert.equal(count,1)
})

test('truncated or missing tool calls fail closed without an extra model turn',async()=>{
  for (const choice of [{finish_reason:'length',message:{content:null}},{finish_reason:'stop',message:{content:'{}'}}]) {
    let count=0
    const llm=createLlm({apiKey:'test',model:'test',fetchImpl:(async()=>{count++;return new Response(JSON.stringify({choices:[choice]}))}) as any})
    await assert.rejects(()=>llm.plan('Bitcoin price',{}),/token budget|exactly one available planning tool/)
    assert.equal(count,1)
  }
})

test('clarification and decline messages are limited to 160 characters',()=>{
  assert.equal(parsePlan(JSON.stringify({reason:'Which network do you mean?'}),'clarify_request').action,'clarify_request')
  assert.throws(()=>parsePlan(JSON.stringify({reason:'x'.repeat(161)}),'decline_request'),/Invalid decline/)
})
