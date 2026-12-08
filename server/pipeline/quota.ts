/**
 * Per-account quota.
 *
 * Account identity = connected Solana wallet. First `freeLimit` (10) chart
 * generations are free. Past that:
 *   (a) Pro pack (30 charts) or Flo pack (unlimited) -> continue
 *   (b) no paid access -> reject / limit-hit modal
 */

import { PLAN_DEFS, type PlanId } from '../payments/plans.ts'

export const FREE_LIMIT = 10

export const QUOTA_DECISIONS = {
  FREE: 'zimmer-free',
  PAID: 'zimmer-paid',
  REJECT: 'reject',
}

/**
 * @param {{
 *   generationsUsed: number,
 *   freeLimit?: number,
 *   paymentVerified?: boolean,
 *   unlimited?: boolean,
 * }} input
 */
export function decideQuota({
  generationsUsed,
  freeLimit = FREE_LIMIT,
  paymentVerified = false,
  unlimited = false,
}: {
  generationsUsed: number
  freeLimit?: number
  paymentVerified?: boolean
  unlimited?: boolean
}) {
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

  if (unlimited || paymentVerified) {
    return {
      decision: QUOTA_DECISIONS.PAID,
      allowed: true,
      model: 'zimmer',
      showPaymentModal: false,
      reason: unlimited ? 'unlimited plan' : 'paid chart credits remaining',
    }
  }

  return {
    decision: QUOTA_DECISIONS.REJECT,
    allowed: false,
    model: null,
    showPaymentModal: true,
    reason: 'free tier exhausted; no paid access',
  }
}

/**
 * In-memory account store (one shared store for website + MCP front doors).
 * Pass `onChange` to mirror every mutation into durable storage.
 */
export function createAccountStore(initial: Record<string, any> = {}, opts: { onChange?: (accounts: Record<string, any>) => void } = {}) {
  const accounts = new Map<string, any>()

  const hydrate = (wallet: string, value: any = {}) => ({
    wallet,
    generationsUsed: Number.isInteger(value.generationsUsed) ? value.generationsUsed : 0,
    paymentCredits: Number.isInteger(value.paymentCredits) ? value.paymentCredits : 0,
    unlimited: value.unlimited === true,
    plan: typeof value.plan === 'string' ? value.plan : null,
    createdAt: value.createdAt ?? Date.now(),
  })

  const snapshot = () => Object.fromEntries(accounts)
  const notify = () => {
    if (opts.onChange) opts.onChange(snapshot())
  }

  for (const [wallet, value] of Object.entries(initial)) accounts.set(wallet, hydrate(wallet, value))

  const ensure = (wallet: string) => {
    let acct = accounts.get(wallet)
    if (!acct) {
      acct = hydrate(wallet)
      accounts.set(wallet, acct)
      notify()
    }
    return acct
  }

  return {
    get(wallet: string) {
      return ensure(wallet)
    },
    /** Create/return the account record for a connected wallet. */
    ensure,
    /** True when this wallet can chart past the free tier. */
    hasPaidAccess(wallet: string) {
      const acct = ensure(wallet)
      return acct.unlimited === true || acct.paymentCredits > 0
    },
    increment(wallet: string) {
      const acct = ensure(wallet)
      acct.generationsUsed += 1
      notify()
      return acct
    },
    addPaymentCredits(wallet: string, credits = 1) {
      const acct = ensure(wallet)
      acct.paymentCredits += Math.max(0, Math.floor(credits))
      notify()
      return acct
    },
    /** Consume one Pro credit after a paid generation succeeds. */
    consumePaymentCredit(wallet: string) {
      const acct = ensure(wallet)
      if (acct.paymentCredits > 0) acct.paymentCredits -= 1
      notify()
      return acct
    },
    /** Apply a verified purchase (Pro = 30 credits, Flo = unlimited). */
    applyPlan(wallet: string, plan: PlanId) {
      if (!(plan in PLAN_DEFS)) throw new Error(`unknown plan: ${plan}`)
      const acct = ensure(wallet)
      const def = PLAN_DEFS[plan]
      acct.plan = plan
      if (def.unlimited) {
        acct.unlimited = true
      } else {
        acct.paymentCredits += def.charts ?? 0
      }
      notify()
      return acct
    },
    snapshot,
  }
}
