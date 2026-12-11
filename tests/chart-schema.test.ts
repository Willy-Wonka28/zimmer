import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHART_TYPES, CHART_PARAM_SCHEMAS, adapterFor, validateChartRequest } from '../server/mcp/chart-schema.ts'

const POOL = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2'

const VALID = {
  bar_race: { coins: ['solana', 'bitcoin'], days: 90, metric: 'market_cap' },
  bubble: { coins: ['solana', 'dogwifcoin'], window: '7d', metric: 'market_cap' },
  line: { coinId: 'solana', metric: 'coin_market_cap', days: 30 },
  candlestick: { network: 'solana', poolAddress: POOL, timeframe: '1h', limit: 100 },
}

const MALFORMED = {
  bar_race: [
    { coins: ['solana'], days: 90, metric: 'market_cap' },
    { coins: ['solana', 'solana'], days: 1, metric: 'market_cap' },
    { coins: ['solana', 'bitcoin'], limit: 2, days: 90, metric: 'market_cap' },
    { category: 'meme-token', days: 90, metric: 'market_cap' },
    { coins: ['solana', 'bitcoin'], days: 90, metric: 'tvl' },
    { coins: ['solana', 'bitcoin'], days: 0, metric: 'market_cap' },
  ],
  bubble: [
    { coins: ['solana'], window: '7d', metric: 'market_cap' },
    { coins: ['solana', 'bitcoin'], window: '2d', metric: 'market_cap' },
    { coins: ['solana', 'bitcoin'], window: '7d', metric: 'price' },
    { category: 'meme-token', window: '7d', metric: 'market_cap' },
  ],
  line: [
    { metric: 'tvl', days: 30 },
    { coinId: 'solana', metric: 'holder_history', days: 7 },
    { coinId: 'solana', coinQuery: 'solana', metric: 'coin_price', days: 30 },
    { coinId: 'solana', metric: 'pool_volume', days: 30 },
    { coinId: 'solana', metric: 'coin_market_cap', days: 30.5 },
  ],
  candlestick: [
    { poolAddress: POOL, timeframe: '1h', limit: 100 },
    { network: 'solana', poolAddress: POOL, timeframe: '5m', limit: 100 },
    { network: 'solana', poolAddress: POOL, timeframe: '1h', limit: 2 },
    { coinId: 'solana', network: 'solana', poolAddress: POOL, timeframe: '1h', limit: 48 },
  ],
}

test('all four chart types are covered', () => {
  assert.deepEqual([...CHART_TYPES].sort(), ['bar_race', 'bubble', 'candlestick', 'line'])
})

for (const type of CHART_TYPES) {
  test(`${type}: accepts a valid parameter shape`, () => {
    const r = validateChartRequest(type, VALID[type])
    assert.deepEqual(r, { ok: true, errors: [] })
  })

  test(`${type}: rejects malformed parameter shapes`, () => {
    for (const bad of MALFORMED[type]) {
      const r = validateChartRequest(type, bad)
      assert.equal(r.ok, false, `${type} should reject ${JSON.stringify(bad)}`)
      assert.ok(r.errors.length > 0)
    }
  })

  test(`${type}: rejects non-object params and unknown keys`, () => {
    assert.equal(validateChartRequest(type, null).ok, false)
    assert.equal(validateChartRequest(type, []).ok, false)
    assert.equal(validateChartRequest(type, { ...VALID[type], surprise: 1 }).ok, false)
  })
}

test('line supports holder history and pool volume with explicit on-chain addresses', () => {
  assert.deepEqual(
    validateChartRequest('line', { metric: 'holder_history', network: 'solana', tokenAddress: 'token', days: 7 }),
    { ok: true, errors: [] },
  )
  assert.deepEqual(
    validateChartRequest('line', { metric: 'pool_volume', network: 'solana', poolAddress: POOL, days: 30 }),
    { ok: true, errors: [] },
  )
})

test('candlestick supports coin OHLC without a pool', () => {
  assert.deepEqual(validateChartRequest('candlestick', { coinId: 'bitcoin', timeframe: '4h', limit: 48 }), {
    ok: true,
    errors: [],
  })
})

test('bar_race accepts a category with a 2–10 limit', () => {
  assert.deepEqual(validateChartRequest('bar_race', { category: 'meme-token', limit: 10, days: 90, metric: 'market_cap' }), {
    ok: true,
    errors: [],
  })
  assert.equal(validateChartRequest('bar_race', { category: 'meme-token', limit: 11, days: 90, metric: 'market_cap' }).ok, false)
})

test('unknown chart_type is rejected', () => {
  assert.equal(validateChartRequest('pie', {}).ok, false)
})

test('schemas expose the documented fields', () => {
  assert.ok(CHART_PARAM_SCHEMAS.bar_race.fields.days)
  assert.ok(CHART_PARAM_SCHEMAS.candlestick.fields.poolAddress)
  assert.ok(CHART_PARAM_SCHEMAS.line.fields.tokenAddress)
})

test('adapterFor maps validated plans to registered deterministic adapters', () => {
  assert.equal(adapterFor('bubble', VALID.bubble), 'get_coin_bubbles')
  assert.equal(adapterFor('bar_race', VALID.bar_race), 'get_coins_market_chart')
  assert.equal(adapterFor('candlestick', { coinId: 'bitcoin' }), 'get_coin_ohlc')
  assert.equal(adapterFor('candlestick', { poolAddress: POOL }), 'get_pool_ohlcv')
  assert.equal(adapterFor('line', { metric: 'holder_history' }), 'get_token_holders_chart')
  assert.equal(adapterFor('line', { metric: 'pool_volume' }), 'get_pool_volume')
  assert.equal(adapterFor('line', { metric: 'coin_price' }), 'get_coin_market_chart')
})
