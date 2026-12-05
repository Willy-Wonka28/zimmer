/**
 * Per-account quota + two-path limit flow.
 *
 * Account identity = connected Solana wallet. First `freeLimit` (3) chart
 * generations run on Zimmer's own free-credit model, no key required. Past that:
 *   (a) user-supplied LLM key -> use it, bypass payment entirely (byok)
 *   (b) no key + verified Solana payment -> continue on Zimmer's model (paid)
 *   (c) neither -> reject / limit-hit modal
 */

export const FREE_LIMIT = 3

export const QUOTA_DECISIONS = {
  FREE: 'zimmer-free',
  BYOK: 'byok',
  PAID: 'zimmer-paid',
  REJECT: 'reject',
}

/**
 * @param {{
 *   generationsUsed: number,
 *   freeLimit?: number,
 *   hasUserKey?: boolean,
 *   paymentVerified?: boolean,
 * }} input
 */
export function decideQuota({ generationsUsed, freeLimit = FREE_LIMIT, hasUserKey = false, paymentVerified = false }) {
  if (!Number.isInteger(generationsUsed) || generationsUsed < 0) {
    throw new Error('generationsUsed must be a non-negative integer')
  }
  if (!Number.isInteger(freeLimit) || freeLimit < 0) {
    throw new Error('freeLimit must be a non-negative integer')
  }

  if (generationsUsed < freeLimit) {
    return {
      decision: QUOTA_DECISIONS.FREE,
      allowed: true,
      model: 'zimmer-free-credit',
      showPaymentModal: false,
      reason: 'within free tier',
    }
  }

  // Key-present bypasses payment entirely.
  if (hasUserKey) {
    return {
      decision: QUOTA_DECISIONS.BYOK,
      allowed: true,
      model: 'user-supplied',
      showPaymentModal: false,
      reason: 'user key present — payment bypassed',
    }
  }

  if (paymentVerified) {
    return {
      decision: QUOTA_DECISIONS.PAID,
      allowed: true,
      model: 'zimmer',
      showPaymentModal: false,
      reason: 'verified Solana payment — continue on Zimmer model',
    }
  }

  return {
    decision: QUOTA_DECISIONS.REJECT,
    allowed: false,
    model: null,
    showPaymentModal: true,
    reason: 'free tier exhausted; no key and no verified payment',
  }
}

/** In-memory account store (one shared store for website + MCP front doors). */
export function createAccountStore(initial: Record<string, any> = {}) {
  const accounts = new Map(Object.entries(initial))
  return {
    get(wallet) {
      return accounts.get(wallet) ?? { wallet, generationsUsed: 0 }
    },
    increment(wallet) {
      const acct = accounts.get(wallet) ?? { wallet, generationsUsed: 0 }
      acct.generationsUsed += 1
      accounts.set(wallet, acct)
      return acct
    },
  }
}
