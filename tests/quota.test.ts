import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideQuota, createAccountStore, FREE_LIMIT, QUOTA_DECISIONS } from '../server/pipeline/quota.ts'

test('first ten generations are free', () => {
  for (const used of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const r = decideQuota({ generationsUsed: used })
    assert.equal(r.decision, QUOTA_DECISIONS.FREE)
    assert.equal(r.allowed, true)
    assert.equal(r.showPaymentModal, false)
  }
})

test('past the limit, verified payment continues on the Zimmer model', () => {
  const r = decideQuota({ generationsUsed: FREE_LIMIT, paymentVerified: true })
  assert.equal(r.decision, QUOTA_DECISIONS.PAID)
  assert.equal(r.allowed, true)
  assert.equal(r.model, 'zimmer')
  assert.equal(r.showPaymentModal, false)
})

test('past the limit without payment is rejected with the limit modal', () => {
  const r = decideQuota({ generationsUsed: FREE_LIMIT, paymentVerified: false })
  assert.equal(r.decision, QUOTA_DECISIONS.REJECT)
  assert.equal(r.allowed, false)
  assert.equal(r.showPaymentModal, true)
})

test('the shared store counts per connected wallet', () => {
  const store = createAccountStore()
  store.increment('walletA')
  store.increment('walletA')
  assert.equal(store.get('walletA').generationsUsed, 2)
  assert.equal(store.get('walletB').generationsUsed, 0)
})

test('invalid counters are rejected', () => {
  assert.throws(() => decideQuota({ generationsUsed: -1 }))
  assert.throws(() => decideQuota({ generationsUsed: 1.5 }))
})
