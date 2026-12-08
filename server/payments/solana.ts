/**
 * Real Solana payment verification.
 *
 * The browser sends a transaction signature (and optionally the plan it paid
 * for). We ask the configured Solana RPC for that transaction and only credit
 * the account when:
 *   - the transaction succeeded,
 *   - the configured PAYMENT_WALLET_ADDRESS received at least the plan price,
 *   - the connected wallet signed / paid it, and
 *   - the signature has not been used before.
 * No "trust the client" path exists.
 */
import { PLAN_DEFS, type PlanId } from './plans.ts'

type Prices = Partial<Record<PlanId, number>>

export function createSolanaPaymentVerifier({
  rpcUrl,
  destination,
  priceLamports = 10_000_000,
  prices = undefined,
  fetchImpl = fetch,
  now = () => Date.now(),
  windowMs = 30 * 60_000,
  usedSignatures = new Set<string>(),
  onSignatureUsed = undefined,
}: {
  rpcUrl: string
  destination: string
  priceLamports?: number
  prices?: Prices
  fetchImpl?: typeof fetch
  now?: () => number
  windowMs?: number
  usedSignatures?: Set<string>
  onSignatureUsed?: (signature: string) => void
}) {
  // Back-compat: a single price means "Pro pack".
  const tiers: { id: PlanId; price: number }[] = Object.entries(
    prices && Object.keys(prices).length > 0 ? prices : { pro: priceLamports },
  )
    .filter(([, value]) => Number.isFinite(value) && Number(value) > 0)
    .map(([id, value]) => ({ id: id as PlanId, price: Number(value) }))
    .sort((a, b) => a.price - b.price)

  const cheapest = tiers[0]

  return {
    destination,
    priceLamports: prices?.pro ?? cheapest?.price ?? priceLamports,
    prices,
    async verify({ wallet, signature, plan }: { wallet: string; signature: string; plan?: PlanId | string }) {
      if (!destination) throw new Error('PAYMENT_WALLET_ADDRESS is not configured')
      if (!wallet) throw new Error('connect a Solana wallet first')
      if (!signature || signature.length < 80) throw new Error('missing transaction signature')
      if (usedSignatures.has(signature)) throw new Error('this transaction was already used')

      const tx = await rpc(rpcUrl, 'getTransaction', [
        signature,
        { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
      ], fetchImpl)

      if (!tx) throw new Error('transaction not found on Solana')
      if (tx.meta?.err) throw new Error('transaction failed on-chain')

      const accountKeys: string[] = (tx.transaction?.message?.accountKeys ?? []).map((k: any) =>
        typeof k === 'string' ? k : k.pubkey,
      )
      const destinationIndex = accountKeys.indexOf(destination)
      if (destinationIndex < 0) throw new Error('transaction does not pay the configured address')

      const pre = Number(tx.meta?.preBalances?.[destinationIndex] ?? 0)
      const post = Number(tx.meta?.postBalances?.[destinationIndex] ?? 0)
      const received = post - pre

      const tier = resolveTier(tiers, received, plan)
      if (!tier) {
        const wanted = plan ? tiers.find((t) => t.id === plan) : null
        const need = wanted?.price ?? cheapest?.price ?? priceLamports
        throw new Error(`payment too small: received ${received} lamports, need ${need}`)
      }

      const payer = accountKeys[0]
      if (payer !== wallet) throw new Error('transaction was not paid by the connected wallet')

      const blockTime = Number(tx.blockTime ?? 0) * 1000
      if (blockTime && now() - blockTime > windowMs) throw new Error('transaction is too old')

      usedSignatures.add(signature)
      if (onSignatureUsed) onSignatureUsed(signature)

      const def = PLAN_DEFS[tier.id]
      return {
        ok: true,
        signature,
        amountLamports: received,
        plan: tier.id,
        charts: def.charts,
        unlimited: def.unlimited,
        slot: tx.slot,
        blockTime: tx.blockTime,
      }
    },
  }
}

/**
 * Pick the plan the payment covers.
 * - If the browser named a plan, the transfer must meet that plan's price.
 * - Otherwise credit the most expensive plan the amount covers.
 */
function resolveTier(
  tiers: { id: PlanId; price: number }[],
  received: number,
  plan?: PlanId | string,
) {
  if (plan) {
    const wanted = tiers.find((t) => t.id === plan)
    if (!wanted) throw new Error(`unknown plan: ${plan}`)
    return received >= wanted.price ? wanted : null
  }
  let best: { id: PlanId; price: number } | null = null
  for (const tier of tiers) {
    if (received >= tier.price && (!best || tier.price > best.price)) best = tier
  }
  return best
}

async function rpc(url: string, method: string, params: unknown[], fetchImpl: typeof fetch) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`)
  const body: any = await res.json()
  if (body?.error) throw new Error(body.error.message || 'Solana RPC error')
  return body?.result
}
