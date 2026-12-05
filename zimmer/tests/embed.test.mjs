import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildEmbedSnippet, assertIframeOnly } from '../src/server/export/snippet.mjs'

const SRC = fileURLToPath(new URL('../src/server/', import.meta.url))

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (p.endsWith('.mjs') || p.endsWith('.js')) out.push(p)
  }
  return out
}

test('embed snippet is valid iframe HTML', () => {
  const html = buildEmbedSnippet('sol-jup-30d')
  assert.match(html, /^<iframe\b/)
  assert.match(html, /<\/iframe>$/)
  assert.match(html, /src="https:\/\/zimmer\.chat\/e\/sol-jup-30d"/)
  assert.match(html, /width="640"/)
  assert.match(html, /height="360"/)
  assert.equal(assertIframeOnly(html), true)
})

test('snippet has no script-tag embed path', () => {
  const html = buildEmbedSnippet('abc')
  assert.equal(/<script/i.test(html), false)
  assert.equal(/javascript:/i.test(html), false)
})

test('no source file contains a script-embed code path', () => {
  for (const file of walk(SRC)) {
    const text = readFileSync(file, 'utf8')
    assert.equal(/<script\b/i.test(text), false, `script embed code in ${file}`)
  }
})

test('snippet rejects unsafe chart ids and unknown sources', () => {
  assert.throws(() => buildEmbedSnippet(''))
  assert.throws(() => buildEmbedSnippet('x"><' + 'script>'))
  assert.throws(() => buildEmbedSnippet('ok', { source: 'defillama' }))
})
