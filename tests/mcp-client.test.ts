import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createCoinGeckoMcpClient } from '../server/mcp/client.ts'

/**
 * Miniature CoinGecko MCP servers that reproduce the live protocol:
 *   - requests need an `initialize` handshake and a `Mcp-Session-Id` header;
 *   - `execute` returns its value wrapped in `{ result: ... }` inside text content;
 *   - the Pro host rejects a key that is not on the Pro plan with 401.
 */
function mcpServer({ rejectKey = false } = {}) {
  const seen = { missingSession: 0, initialized: 0, executed: 0, rejected: 0 }

  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const rpc = JSON.parse(body || '{}')
      const session = req.headers['mcp-session-id']

      if (rpc.method === 'initialize') {
        if (rejectKey) {
          seen.rejected++
          res.writeHead(401, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: 'invalid_token', error_description: 'Missing or invalid access token' }))
          return
        }
        seen.initialized++
        res.writeHead(200, {
          'content-type': 'application/json',
          'mcp-session-id': 'test-session-123',
        })
        res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2024-11-05' } }))
        return
      }

      if (!session) {
        seen.missingSession++
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32000, message: 'Bad Request: Mcp-Session-Id header is required' },
          }),
        )
        return
      }

      if (rpc.method === 'notifications/initialized') {
        res.writeHead(202)
        res.end()
        return
      }

      if (rpc.method === 'tools/list') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: { tools: [{ name: 'execute' }, { name: 'search_docs' }] } }),
        )
        return
      }

      if (rpc.method === 'tools/call' && rpc.params?.name === 'execute') {
        seen.executed++
        const code = String(rpc.params?.arguments?.code ?? '')
        const ids = [...code.matchAll(/ids:"([^"]+)"/g)].flatMap((m) => m[1].split(','))
        const primary = ids[0] ?? 'solana'
        const points = [
          [1700000000000, 100],
          [1700086400000, 111],
          [1700172800000, 105],
        ]
        const value = code.includes('holdersChart')
          ? {
              // Live shape: ISO date strings, not epoch ms.
              holders: [
                ['2026-11-14T00:00:00.000Z', 10],
                ['2026-11-15T00:00:00.000Z', 12],
              ],
            }
          : code.includes('series:out')
            ? {
                series: ids.map((id) => ({ id, name: id, symbol: id.slice(0, 5).toUpperCase(), image: '', points })),
              }
            : {
                // Mirrors the snippet's return contract: points plus the confirmed coin.
                points,
                coin: { id: primary, name: primary },
              }
        const text = JSON.stringify({ result: value })
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: rpc.id,
            result: { content: [{ type: 'text', text }], isError: false },
          }),
        )
        return
      }

      res.writeHead(404)
      res.end()
    })
  })

  return { server, seen }
}

let ok
let pro
let okBase
let proBase

before(async () => {
  ok = mcpServer()
  pro = mcpServer({ rejectKey: true })
  await new Promise<void>((resolve) => ok.server.listen(0, '127.0.0.1', resolve))
  await new Promise<void>((resolve) => pro.server.listen(0, '127.0.0.1', resolve))
  okBase = `http://127.0.0.1:${ok.server.address().port}`
  proBase = `http://127.0.0.1:${pro.server.address().port}`
})

after(async () => {
  await Promise.all(
    [ok, pro].map(({ server }) => new Promise<void>((resolve) => server.close(() => resolve()))),
  )
})

test('client initializes a session before calling tools', async () => {
  const before = ok.seen.initialized
  const client = createCoinGeckoMcpClient({ url: okBase, freeUrl: okBase })
  const data = await client.call('get_coin_market_chart', { coinId: 'solana', metric: 'coin_market_cap', days: 30 })
  assert.equal(ok.seen.initialized - before, 1)
  assert.equal(ok.seen.missingSession, 0)
  assert.ok(ok.seen.executed >= 1)
  assert.ok(data.series.length > 1)
  assert.equal(data.series[1], 111)
})

test('client unwraps the execute result envelope', async () => {
  const client = createCoinGeckoMcpClient({ url: okBase, freeUrl: okBase })
  const data = await client.call('get_coin_market_chart', { coinId: 'solana', metric: 'coin_market_cap', days: 30 })
  assert.equal(data.series.length, 3)
  assert.equal(data.xLabels.length, 3)
})

test('token-holder history keeps ISO-date rows instead of dropping them', async () => {
  const client = createCoinGeckoMcpClient({ url: okBase, freeUrl: okBase })
  const data = await client.call('get_token_holders_chart', {
    network: 'solana',
    tokenAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    days: 30,
  })
  assert.deepEqual(data.series, [10, 12])
  assert.equal(data.xLabels.length, 2)
  assert.equal(data.xLabels[0], '2026-11-14 00:00 UTC')
})

test('session is reused across calls', async () => {
  const client = createCoinGeckoMcpClient({ url: okBase, freeUrl: okBase })
  await client.call('get_coin_market_chart', { coinId: 'solana', metric: 'coin_market_cap', days: 30 })
  const before = ok.seen.missingSession
  await client.call('get_coins_market_chart', { coins: ['solana', 'ethereum'], metric: 'market_cap', days: 7 })
  assert.equal(ok.seen.missingSession, before)
})

test('a key the Pro host rejects falls back to the public MCP host', async () => {
  // This is the production 401: a Demo-plan key sent to the Pro host.
  const rejectedBefore = pro.seen.rejected
  const initializedBefore = ok.seen.initialized
  const client = createCoinGeckoMcpClient({ url: proBase, freeUrl: okBase, apiKey: 'CG-demo-plan-key' })
  const data = await client.call('get_coin_market_chart', { coinId: 'solana', metric: 'coin_market_cap', days: 30 })
  assert.equal(pro.seen.rejected - rejectedBefore, 1, 'Pro host should be tried exactly once')
  assert.equal(ok.seen.initialized - initializedBefore, 1, 'public host should complete the handshake')
  assert.equal(data.series.length, 3)
})

test('fallback is remembered, not retried on every call', async () => {
  const client = createCoinGeckoMcpClient({ url: proBase, freeUrl: okBase, apiKey: 'CG-demo-plan-key' })
  await client.call('get_coin_market_chart', { coinId: 'solana', metric: 'coin_market_cap', days: 30 })
  const rejected = pro.seen.rejected
  await client.call('get_coin_market_chart', { coinId: 'ethereum', metric: 'coin_market_cap', days: 7 })
  assert.equal(pro.seen.rejected, rejected)
})

test('pool lookup rejects ambiguity and token lookup uses the requested network platform',async()=>{
  const {normalizeExecute,codeForTool}=await import('../server/mcp/client.ts')
  const payload=(v)=>({content:[{type:'text',text:JSON.stringify({result:v})}]})
  const row=(id,name,dex)=>({id:'eth_'+id,attributes:{address:id,name},relationships:{dex:{data:{id:dex}}}})
  const pools=[row('a','WETH / DAI 0.05%','dex_a'),row('b','WETH / DAI 0.3%','dex_b')]
  assert.equal(normalizeExecute('resolve_pool',payload({pools}),{network:'eth',query:'WETH/DAI'}).reason,'ambiguous')
  assert.equal(normalizeExecute('resolve_pool',payload({pools}),{network:'eth',query:'WETH/DAI',dex:'dex_a'}).poolAddress,'a')
  assert.match(codeForTool('resolve_token',{coinId:'test',network:'eth'}),/coins\.getID/)
  assert.equal(normalizeExecute('resolve_token',payload({tokenAddress:'test-address'}),{}).tokenAddress,'test-address')
})
