/**
 * Per-account quota + two-path limit flow.
 *
 * Account identity = connected Solana wallet. First `freeLimit` (10) chart
 * generations run on Zimmer's own free-credit model, no key required. Past that:
 *   (a) user-supplied LLM key -> use it, bypass payment entirely (byok)
 *   (b) no key + verified Solana payment -> continue on Zimmer's model (paid)
 *   (c) neither -> reject / limit-hit modal
 */

export const FREE_LIMIT = 10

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
  const accounts = new Map<string, any>()

  const hydrate = (wallet: string, value: any = {}) => ({
    wallet,
    generationsUsed: Number.isInteger(value.generationsUsed) ? value.generationsUsed : 0,
    paymentCredits: Number.isInteger(value.paymentCredits) ? value.paymentCredits : 0,
    byok: value.byok === true,
    createdAt: value.createdAt ?? Date.now(),
  })

  for (const [wallet, value] of Object.entries(initial)) accounts.set(wallet, hydrate(wallet, value))

  const ensure = (wallet: string) => {
    let acct = accounts.get(wallet)
    if (!acct) {
      acct = hydrate(wallet)
      accounts.set(wallet, acct)
    }
    return acct
  }

  return {
    get(wallet) {
      return ensure(wallet)
    },
    /** Create/return the account record for an authenticated wallet. */
    ensure,
    increment(wallet) {
      const acct = ensure(wallet)
      acct.generationsUsed += 1
      return acct
    },
    addPaymentCredits(wallet, credits = 1) {
      const acct = ensure(wallet)
      acct.paymentCredits += Math.max(0, Math.floor(credits))
      return acct
    },
    /** Consume one paid credit after a verified-payment generation succeeds. */
    consumePaymentCredit(wallet) {
      const acct = ensure(wallet)
      if (acct.paymentCredits > 0) acct.paymentCredits -= 1
      return acct
    },
    setByok(wallet, enabled) {
      const acct = ensure(wallet)
      acct.byok = Boolean(enabled)
      return acct
    },
  }
}
