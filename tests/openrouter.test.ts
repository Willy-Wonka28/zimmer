import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createLlm } from '../server/llm/openrouter.ts'

function jsonResponse(content: string, status = 200) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
    }),
    { status, headers: { 'content-type': 'application/json' } },
  )
}

test('a 429 rotates to the next key and retries the same request', async () => {
  const used: string[] = []
  let calls = 0
  const fakeFetch = async (_url: string, init: any) => {
    used.push(init.headers.authorization.replace('Bearer ', ''))
    calls++
    if (calls <= 2) return jsonResponse('rate limited', 429)
    return jsonResponse('{"answerable":true,"tool":"get_trending_pools","reason":"ok"}')
  }

  const llm = createLlm({ apiKeys: ['key-a', 'key-b', 'key-c'], model: 'test', fetchImpl: fakeFetch as any })
  assert.equal(llm.keyCount, 3)

  const out = await llm.classify('Solana movers', ['get_trending_pools'])
  assert.equal(out.answerable, true)
  assert.equal(out.tool, 'get_trending_pools')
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
    return jsonResponse('{"answerable":false,"tool":null,"reason":"no"}')
  }

  const llm = createLlm({ apiKeys: ['key-a', 'key-b'], model: 'test', fetchImpl: fakeFetch as any })
  await llm.classify('one', ['get_trending_pools'])
  await llm.classify('two', ['get_trending_pools'])
  assert.deepEqual(used, ['key-a', 'key-b', 'key-b'])
})

test('all keys rate limited surfaces a 429 instead of inventing content', async () => {
  const llm = createLlm({
    apiKeys: ['key-a', 'key-b', 'key-c'],
    model: 'test',
    fetchImpl: (async () => jsonResponse('rate limited', 429)) as any,
  })
  await assert.rejects(() => llm.classify('x', ['get_trending_pools']), /429/)
})

test('numbered keys and a comma list collapse into one deduped ping-pong list', () => {
  const llm = createLlm({
    apiKeys: ['one,two', 'two', 'three'],
    model: 'test',
    fetchImpl: (async () => jsonResponse('{}')) as any,
  })
  assert.equal(llm.keyCount, 3)
})

test('no keys keeps the deterministic fallback enabled=false', () => {
  const llm = createLlm({ apiKeys: [], model: 'test' })
  assert.equal(llm.enabled, false)
})
