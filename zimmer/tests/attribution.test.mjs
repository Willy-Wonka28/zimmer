import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  pickAttribution,
  attributionFooter,
  assertSingleAttribution,
} from '../src/server/pipeline/attribution.mjs'

test('CoinGecko source picks CoinGecko attribution only', () => {
  const a = pickAttribution('coingecko')
  assert.equal(a.text, 'Zimmer . Powered by CoinGecko API')
  assert.equal(a.href, 'https://www.coingecko.com/en/api')
  assert.equal(a.logo.src, '/brand/coingecko.svg')
  assert.equal(a.source, 'coingecko')
})

test('GeckoTerminal source picks GeckoTerminal attribution only', () => {
  const a = pickAttribution('geckoterminal')
  assert.equal(a.text, 'Zimmer . Powered by GeckoTerminal')
  assert.equal(a.href, 'https://www.geckoterminal.com')
  assert.equal(a.logo.src, '/brand/geckoterminal.svg')
  assert.equal(a.source, 'geckoterminal')
})

test('aliases and casing resolve to the right source', () => {
  assert.equal(pickAttribution('GT').source, 'geckoterminal')
  assert.equal(pickAttribution('on-chain').source, 'geckoterminal')
  assert.equal(pickAttribution('CoinGecko').source, 'coingecko')
})

test('never both and never neither', () => {
  const cg = pickAttribution('coingecko')
  const gt = pickAttribution('geckoterminal')
  assert.equal(assertSingleAttribution(cg.text), 'coingecko')
  assert.equal(assertSingleAttribution(gt.text), 'geckoterminal')

  const both = `${cg.text} + ${gt.text}`
  assert.throws(() => assertSingleAttribution(both))
  assert.throws(() => assertSingleAttribution('no attribution here'))
})

test('unknown source flags throw rather than silently rendering nothing', () => {
  assert.throws(() => pickAttribution('defillama'))
  assert.throws(() => pickAttribution(undefined))
})

test('footer helper matches the official wording', () => {
  assert.equal(attributionFooter('coingecko'), 'Zimmer . Powered by CoinGecko API')
  assert.equal(attributionFooter('geckoterminal'), 'Zimmer . Powered by GeckoTerminal')
})
