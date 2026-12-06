/**
 * Real Solana payment verification.
 *
 * The browser sends a transaction signature. We ask the configured Solana RPC
 * for that transaction and only credit the account when:
 *   - the transaction succeeded,
 *   - the configured PAYMENT_WALLET_ADDRESS received at least the price,
 *   - the connected wallet signed / paid it, and
 *   - the signature has not been used before.
 * No "trust the client" path exists.
 */

export function createSolanaPaymentVerifier({
  rpcUrl,
  destination,
  priceLamports = 10_000_000,
  fetchImpl = fetch,
  now = () => Date.now(),
  windowMs = 30 * 60_000,
}: {
  rpcUrl: string
  destination: string
  priceLamports?: number
  fetchImpl?: typeof fetch
  now?: () => number
  windowMs?: number
}) {
  const usedSignatures = new Set<string>()

  return {
    destination,
    priceLamports,
    async verify({ wallet, signature }: { wallet: string; signature: string }) {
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
      if (!(received >= priceLamports)) {
        throw new Error(`payment too small: received ${received} lamports, need ${priceLamports}`)
      }

      const payer = accountKeys[0]
      if (payer !== wallet) throw new Error('transaction was not paid by the connected wallet')

      const blockTime = Number(tx.blockTime ?? 0) * 1000
      if (blockTime && now() - blockTime > windowMs) throw new Error('transaction is too old')

      usedSignatures.add(signature)
      return {
        ok: true,
        signature,
        amountLamports: received,
        slot: tx.slot,
        blockTime: tx.blockTime,
      }
    },
  }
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
