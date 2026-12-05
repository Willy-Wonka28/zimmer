import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideQuota, createAccountStore, FREE_LIMIT, QUOTA_DECISIONS } from '../src/server/pipeline/quota.mjs'

test('first three generations are free and need no key', () => {
  for (const used of [0, 1, 2]) {
    const r = decideQuota({ generationsUsed: used })
    assert.equal(r.decision, QUOTA_DECISIONS.FREE)
    assert.equal(r.allowed, true)
    assert.equal(r.showPaymentModal, false)
  }
})

test('past the limit, a user key bypasses payment entirely', () => {
  const r = decideQuota({ generationsUsed: FREE_LIMIT, hasUserKey: true, paymentVerified: false })
  assert.equal(r.decision, QUOTA_DECISIONS.BYOK)
  assert.equal(r.allowed, true)
  assert.equal(r.showPaymentModal, false)
})

test('past the limit, a user key wins even if payment is also verified', () => {
  const r = decideQuota({ generationsUsed: 9, hasUserKey: true, paymentVerified: true })
  assert.equal(r.decision, QUOTA_DECISIONS.BYOK)
})

test('past the limit, verified payment continues on the Zimmer model', () => {
  const r = decideQuota({ generationsUsed: FREE_LIMIT, hasUserKey: false, paymentVerified: true })
  assert.equal(r.decision, QUOTA_DECISIONS.PAID)
  assert.equal(r.allowed, true)
  assert.equal(r.model, 'zimmer')
  assert.equal(r.showPaymentModal, false)
})

test('neither key nor payment is rejected with the limit modal', () => {
  const r = decideQuota({ generationsUsed: FREE_LIMIT, hasUserKey: false, paymentVerified: false })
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
