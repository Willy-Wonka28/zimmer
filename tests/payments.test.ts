import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createSolanaPaymentVerifier } from '../server/payments/solana.ts'

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

function base58Encode(bytes: Uint8Array): string {
  let n = BigInt(0)
  for (const b of bytes) n = n * BigInt(256) + BigInt(b)
  let out = ''
  while (n > BigInt(0)) {
    out = BASE58[Number(n % BigInt(58))] + out
    n /= BigInt(58)
  }
  let leading = 0
  while (bytes[leading] === 0) leading++
  return '1'.repeat(leading) + out
}

const NOW = 1_800_000_000_000
const wallet = base58Encode(randomBytes(32))
const destination = base58Encode(randomBytes(32))
const signature = '5'.repeat(88)

function verifier(tx, opts = {}) {
  return createSolanaPaymentVerifier({
    rpcUrl: 'http://rpc.test',
    destination,
    priceLamports: 10_000_000,
    now: () => NOW,
    fetchImpl: async () =>
      ({
        ok: true,
        json: async () => ({ jsonrpc: '2.0', id: 1, result: tx }),
      }) as any,
    ...opts,
  })
}

function paidTx(overrides = {}) {
  return {
    slot: 42,
    blockTime: Math.floor(NOW / 1000),
    meta: { err: null, preBalances: [2_000_000_000, 0], postBalances: [1_990_000_000, 10_000_000] },
    transaction: { message: { accountKeys: [{ pubkey: wallet }, { pubkey: destination }] } },
    ...overrides,
  }
}

test('a confirmed transfer to PAYMENT_WALLET_ADDRESS unlocks a credit', async () => {
  const result = await verifier(paidTx()).verify({ wallet, signature })
  assert.equal(result.ok, true)
  assert.equal(result.amountLamports, 10_000_000)
})

test('the same transaction signature cannot be reused', async () => {
  const v = verifier(paidTx())
  await v.verify({ wallet, signature })
  await assert.rejects(() => v.verify({ wallet, signature }), /already used/)
})

test('underpayment, wrong payer and missing destination are rejected', async () => {
  await assert.rejects(
    () => verifier(paidTx({ meta: { err: null, preBalances: [2_000_000_000, 0], postBalances: [1_999_000_000, 1_000_000] } })).verify({ wallet, signature }),
    /too small/,
  )
  await assert.rejects(
    () =>
      verifier(
        paidTx({
          meta: { err: null, preBalances: [0, 0], postBalances: [10_000_000, 0] },
          transaction: { message: { accountKeys: [{ pubkey: destination }, { pubkey: destination }] } },
        }),
      ).verify({ wallet, signature }),
    /not paid by the connected wallet/,
  )
  await assert.rejects(
    () => verifier(paidTx({ transaction: { message: { accountKeys: [{ pubkey: wallet }, { pubkey: wallet }] } } })).verify({ wallet, signature }),
    /does not pay the configured address/,
  )
})

test('failed and unknown transactions never unlock', async () => {
  await assert.rejects(
    () => verifier(paidTx({ meta: { err: { InstructionError: [0, 'Custom'] }, preBalances: [0, 0], postBalances: [0, 0] } })).verify({ wallet, signature }),
    /failed on-chain/,
  )
  await assert.rejects(() => verifier(null).verify({ wallet, signature }), /not found/)
  await assert.rejects(
    () => createSolanaPaymentVerifier({ rpcUrl: 'x', destination: '', fetchImpl: async () => ({}) as any }).verify({ wallet, signature }),
    /not configured/,
  )
})
