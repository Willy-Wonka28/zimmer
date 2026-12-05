import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHART_TYPES, CHART_PARAM_SCHEMAS, validateChartRequest } from '../src/server/mcp/chart-schema.mjs'

const VALID = {
  bar_race: { coins: ['bonk', 'dogwifcoin', 'jupiter-exchange-solana'], days: 90, metric: 'market_cap' },
  bubble: { coins: ['solana', 'bonk'], window: '7d', metric: 'market_cap' },
  line: { metric: 'solana_market_cap', days: 30 },
  candlestick: { poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2', timeframe: '1h', limit: 100 },
}

const MALFORMED = {
  bar_race: [
    { coins: ['bonk'], days: 90, metric: 'market_cap' },
    { coins: ['bonk', 'wif'], days: 1, metric: 'market_cap' },
    { coins: ['bonk', 'wif'], days: 90, metric: 'price' },
    { coins: ['bonk', ''], days: 90, metric: 'market_cap' },
  ],
  bubble: [
    { coins: ['solana'], window: '7d' },
    { coins: ['solana', 'bonk'], window: '30d' },
    { coins: ['solana', 'bonk'], window: '7d', metric: 'price' },
  ],
  line: [
    { metric: 'tvl', days: 30 },
    { metric: 'solana_market_cap', days: 2 },
    { metric: 'solana_market_cap', days: 30.5 },
  ],
  candlestick: [
    { poolAddress: '', timeframe: '1h', limit: 100 },
    { poolAddress: 'pool', timeframe: '5m', limit: 100 },
    { poolAddress: 'pool', timeframe: '1h', limit: 2 },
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

test('unknown chart_type is rejected', () => {
  assert.equal(validateChartRequest('pie', {}).ok, false)
})

test('schemas expose the documented fields', () => {
  assert.ok(CHART_PARAM_SCHEMAS.bar_race.fields.days)
  assert.ok(CHART_PARAM_SCHEMAS.candlestick.fields.poolAddress)
})
