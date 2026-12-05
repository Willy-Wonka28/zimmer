import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyIntent, heuristicClassifier } from '../server/pipeline/intent.mjs'

const ANSWERABLE = [
  'SOL price over the last 30 days',
  'Compare BONK and WIF market cap this week as a bar race',
  'Show me the BONK/SOL Raydium pool candles, 1h',
  'Solana DEX volume over the last 90 days',
  'Bubble chart of Solana coins today',
  'What is the on-chain volume for the JUP/USDC pool?',
]

const NOT_ANSWERABLE = [
  'Write me a poem about Solana',
  'Should I buy BONK right now?',
  'Predict whether SOL will hit $500 next month',
  'Run a SELECT query against my database',
  'Send 2 SOL to this address',
  'Tell me a joke',
]

test('answerable prompts route to the answer branch', async () => {
  for (const prompt of ANSWERABLE) {
    const r = await classifyIntent(prompt)
    assert.equal(r.answerable, true, `expected answerable: ${prompt}`)
    assert.equal(r.branch, 'answer', prompt)
    assert.ok(r.tool, `expected a tool for: ${prompt}`)
  }
})

test('out-of-scope prompts route to the decline branch', async () => {
  for (const prompt of NOT_ANSWERABLE) {
    const r = await classifyIntent(prompt)
    assert.equal(r.answerable, false, `expected not answerable: ${prompt}`)
    assert.equal(r.branch, 'decline', prompt)
    assert.equal(r.tool, null, prompt)
    assert.ok(r.suggestion && r.suggestion.length > 0, 'decline gets a grounded suggestion')
  }
})

test('gate rejects an LLM-chosen tool that is not in the MCP tool list', async () => {
  const llm = () => ({ answerable: true, tool: 'drop_database', reason: 'bogus' })
  const r = await classifyIntent('SOL price', { classify: llm })
  assert.equal(r.answerable, false)
  assert.equal(r.branch, 'decline')
})

test('heuristic classifier is deterministic', () => {
  assert.deepEqual(heuristicClassifier('SOL price'), heuristicClassifier('SOL price'))
})
