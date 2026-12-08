/**
 * Paid chart packs. Prices are configured in lamports (SOL) and surfaced to the
 * browser so the Pricing page, the payment modal, and the on-chain amount all
 * describe the same purchase.
 *
 *   pro -> 30 chart credits
 *   flo -> unlimited charts for this account
 */

export const PLAN_DEFS = {
  pro: { id: 'pro', label: 'Pro', priceUsd: 1, charts: 30, unlimited: false },
  flo: { id: 'flo', label: 'Flo', priceUsd: 5, charts: null, unlimited: true },
} as const

export type PlanId = keyof typeof PLAN_DEFS

export const PLAN_IDS = Object.keys(PLAN_DEFS) as PlanId[]

export type PlanPrice = { id: PlanId; priceLamports: number }

/** Convert lamports to a short SOL string (0.01, 0.05, ...). */
export function lamportsToSol(lamports: number) {
  return String(Number((lamports / 1_000_000_000).toFixed(9)))
}

/**
 * Public plan list used by `/api/payments/info` and both paid UI surfaces.
 * `priceLamports` is the exact amount the verifier requires for that plan.
 */
export function paymentPlans(prices: Partial<Record<PlanId, number>>) {
  return PLAN_IDS.filter((id) => Number.isFinite(prices[id]) && Number(prices[id]) > 0).map((id) => {
    const def = PLAN_DEFS[id]
    const priceLamports = Number(prices[id])
    return {
      id,
      label: def.label,
      priceUsd: def.priceUsd,
      charts: def.charts,
      unlimited: def.unlimited,
      priceLamports,
      priceSol: lamportsToSol(priceLamports),
    }
  })
}
