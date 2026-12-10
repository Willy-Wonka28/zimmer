import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createCoinGeckoMcpClient } from '../server/mcp/client.ts'

/**
 * A miniature CoinGecko MCP server that enforces the Streamable HTTP rules that
 * broke production:
 *   - requests need an `initialize` handshake and a `Mcp-Session-Id` header;
 *   - `execute` returns its value wrapped in `{ result: ... }`.
 */
let server
let base
const seen = { missingSession: 0, initialized: false, executed: 0 }

before(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const rpc = JSON.parse(body || '{}')
      const session = req.headers['mcp-session-id']

      if (rpc.method === 'initialize') {
        seen.initialized = true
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
        // Newer servers wrap the run() return value under `result`.
        const text = JSON.stringify({
          result: {
            market_caps: [
              [1700000000000, 100],
              [1700086400000, 111],
              [1700172800000, 105],
            ],
          },
        })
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
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${server.address().port}`
})

after(() => new Promise<void>((resolve) => server.close(() => resolve())))

test('client initializes a session before calling tools', async () => {
  const client = createCoinGeckoMcpClient({ url: base })
  const data = await client.call('get_coin_market_chart', { coinId: 'solana', days: 30 })
  assert.equal(seen.initialized, true)
  assert.equal(seen.missingSession, 0)
  assert.ok(seen.executed >= 1)
  assert.ok(data.series.length > 1)
  assert.equal(data.series[1], 111)
})

test('client unwraps the execute result envelope', async () => {
  const client = createCoinGeckoMcpClient({ url: base })
  const data = await client.call('get_coin_market_chart', { coinId: 'solana', days: 30 })
  assert.equal(data.series.length, 3)
  assert.equal(data.xLabels.length, 3)
})

test('session is reused across calls', async () => {
  const client = createCoinGeckoMcpClient({ url: base })
  await client.call('get_coin_market_chart', { coinId: 'solana', days: 30 })
  const before = seen.missingSession
  await client.call('get_coins_market_chart', { coins: ['solana'], days: 7 })
  assert.equal(seen.missingSession, before)
})
