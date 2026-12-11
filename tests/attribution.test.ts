import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  pickAttribution,
  attributionFooter,
  assertSingleAttribution,
} from '../server/pipeline/attribution.ts'

test('CoinGecko source uses the CoinGecko API lockup with the market-data prefix', () => {
  const a = pickAttribution('coingecko')
  assert.equal(a.text, 'Zimmer; Powered by CoinGecko API')
  assert.equal(a.prefix, 'Powered by')
  assert.equal(a.href, 'https://www.coingecko.com/en/api')
  assert.equal(a.style, 'logo')
  assert.equal(a.logo.src, '/brand/coingecko-api-lockup.svg')
  assert.equal(a.source, 'coingecko')
})

test('On-chain source uses the same lockup with the on-chain prefix', () => {
  const a = pickAttribution('geckoterminal')
  assert.equal(a.text, 'Zimmer; On-chain data provided by CoinGecko API')
  assert.equal(a.prefix, 'On-chain data provided by')
  assert.equal(a.href, 'https://www.coingecko.com/en/api')
  assert.equal(a.style, 'logo')
  assert.equal(a.logo.src, '/brand/coingecko-api-lockup.svg')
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
  assert.equal(attributionFooter('coingecko'), 'Zimmer; Powered by CoinGecko API')
  assert.equal(attributionFooter('geckoterminal'), 'Zimmer; On-chain data provided by CoinGecko API')
})
