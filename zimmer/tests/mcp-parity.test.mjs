import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zimmerToolDefinitions } from '../src/server/mcp/tools.mjs'
import { createMcpServer } from '../src/server/mcp/server.mjs'

/** Minimal pipeline stub — parity is about schemas, not behaviour. */
const pipeline = { run: async () => ({ ok: true, kind: 'artifact', artifact: { id: 'x' } }) }

test('MCP tools/list is identical to the website tool-calling schema', () => {
  const websiteSchema = zimmerToolDefinitions()
  const mcpSchema = createMcpServer(pipeline).listTools().tools
  assert.deepEqual(mcpSchema, websiteSchema)
})

test('there is exactly one exported tool-definition factory', async () => {
  // Both front doors import the same module, never a copy.
  const serverSrc = await import('node:fs').then((fs) =>
    fs.readFileSync(new URL('../src/server/mcp/server.mjs', import.meta.url), 'utf8'),
  )
  assert.match(serverSrc, /import \{ zimmerToolDefinitions \} from '\.\/tools\.mjs'/)
  assert.equal(/inputSchema\s*:\s*\{/.test(serverSrc), false, 'MCP server must not inline a second schema')
})

test('tool names and chart-type enum match the canonical definitions', () => {
  const tools = zimmerToolDefinitions()
  const gen = tools.find((t) => t.name === 'generate_chart')
  assert.ok(gen)
  assert.deepEqual(gen.inputSchema.properties.chart_type.enum, ['bar_race', 'bubble', 'line', 'candlestick'])
  assert.equal(gen.inputSchema.required.includes('params'), true)
})
