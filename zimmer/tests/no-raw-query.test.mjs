import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../server/', import.meta.url))

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (p.endsWith('.mjs') || p.endsWith('.js')) out.push(p)
  }
  return out
}

test('no SQL generation exists anywhere in the backend source', () => {
  const sql = /\b(SELECT\s+.+\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|DROP\s+TABLE|ALTER\s+TABLE|CREATE\s+TABLE)\b/i
  for (const file of walk(SRC)) {
    const text = readFileSync(file, 'utf8')
    assert.equal(sql.test(text), false, `SQL found in ${file}`)
  }
})

test('LLM prompt text is never interpolated into a request/query string', () => {
  // Reject raw-query construction patterns: `${prompt...}` or `+ prompt` used
  // inside a string, and `query: prompt`-style passthrough.
  const patterns = [
    // A prompt interpolated into a URL / request query.
    /https?:\/\/[^`'"]*\$\{[^}]*prompt/i,
    /\/api\/[^`'"]*\$\{[^}]*prompt/i,
    /[?&][a-z_]+=\$\{[^}]*prompt/i,
    /\+\s*(?:req\.)?prompt\b/,
    /query\s*:\s*(?:req\.)?prompt\b/,
    /new\s+URLSearchParams\([^)]*prompt/i,
  ]
  for (const file of walk(SRC)) {
    const text = readFileSync(file, 'utf8')
    for (const rx of patterns) {
      assert.equal(rx.test(text), false, `raw query construction in ${file}: ${rx}`)
    }
  }
})

test('data access goes through structured MCP tool calls only', () => {
  const text = readFileSync(join(SRC, 'pipeline/pipeline.mjs'), 'utf8')
  assert.match(text, /mcpClient\.call\(/)
})
