import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SKIP = new Set(['node_modules', '.git', 'dist', 'app', 'app/dist'])

function walk(dir, base = ROOT) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const rel = p.slice(base.length).replaceAll('\\', '/')
    if ([...SKIP].some((s) => rel === s || rel.startsWith(s + '/'))) continue
    if (statSync(p).isDirectory()) out.push(...walk(p, base))
    else out.push(p)
  }
  return out
}

test('.env.example exists and contains placeholders only', () => {
  const p = join(ROOT, '.env.example')
  assert.equal(existsSync(p), true)
  const text = readFileSync(p, 'utf8')
  const entries = text
    .split(/\r?\n/)
    .filter((l) => l && !l.trim().startsWith('#') && l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])

  assert.ok(entries.length > 0)
  for (const [key, value] of entries) {
    if (!/KEY|SECRET|TOKEN|TREASURY/i.test(key)) continue
    const placeholder = /^your_.*_here$/.test(value)
    assert.ok(placeholder, `non-placeholder secret in .env.example: ${key}=${value}`)
    assert.ok(value.length < 80, `suspiciously long secret in .env.example: ${key}`)
  }
})

test('no .env file is committed / present', () => {
  assert.equal(existsSync(join(ROOT, '.env')), false)
})

test('no real API key or key-shaped token in source or config', () => {
  const keyShapes = [
    /CG-[A-Za-z0-9]{20,}/, // CoinGecko pro key shape
    /sk-or-v1-[A-Za-z0-9]{20,}/, // OpenRouter key shape
    /COINGECKO_API_KEY\s*=\s*["']?(?!your_)[A-Za-z0-9_-]{16,}/,
  ]
  for (const file of walk(ROOT)) {
    if (/\.(png|jpg|jpeg|gif|zip|pdf|ico|woff2?)$/i.test(file)) continue
    if (file.endsWith('.test.mjs')) continue // this file names the shapes only
    const text = readFileSync(file, 'utf8')
    for (const rx of keyShapes) {
      assert.equal(rx.test(text), false, `key-shaped secret in ${file}`)
    }
  }
})
