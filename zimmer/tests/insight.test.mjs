import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeInsight, buildInsightPrompt, CAPTION_TEMPLATE } from '../src/server/pipeline/insight.mjs'

const SERIES = [100, 104, 99, 130, 128, 145]

test('computes delta and flags in code', () => {
  const i = computeInsight(SERIES)
  assert.equal(i.first, 100)
  assert.equal(i.last, 145)
  assert.equal(i.delta, 45)
  assert.equal(i.deltaPct, 45)
  assert.equal(i.direction, 'up')
  assert.equal(i.extreme, 145)
  assert.equal(i.extremeDirection, 'high')
  assert.equal(typeof i.sharpMove, 'boolean')
  assert.equal(i.sharpMove, true)
})

test('detects a down move and the low extreme', () => {
  const i = computeInsight([200, 190, 150, 120])
  assert.equal(i.direction, 'down')
  assert.equal(i.extreme, 120)
  assert.equal(i.extremeDirection, 'low')
})

test('rejects empty / non-numeric series', () => {
  assert.throws(() => computeInsight([1]))
  assert.throws(() => computeInsight([1, 'x']))
  assert.throws(() => computeInsight([]))
})

test('caption prompt is fed the computed delta/flag, not the raw series', () => {
  const i = computeInsight(SERIES)
  const prompt = buildInsightPrompt(CAPTION_TEMPLATE, i)

  // Contains the computed numbers.
  assert.match(prompt, /\+45%/)
  assert.match(prompt, /145/)
  assert.match(prompt, /Sharp move: yes/)

  // Does NOT contain the raw series values / structure.
  assert.equal(prompt.includes(JSON.stringify(SERIES)), false)
  assert.equal(prompt.replace(/\s/g, '').includes('100,104,99'), false)
  assert.equal(prompt.includes('series'), false)
  assert.equal(prompt.includes('values'), false)
})

test('a zero-move series is not flagged as a sharp move', () => {
  const i = computeInsight([100, 100, 100])
  assert.equal(i.deltaPct, 0)
  assert.equal(i.sharpMove, false)
})
