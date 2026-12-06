/**
 * Solana wallet sign-in.
 *
 * Connecting Phantom/Solflare is not an account by itself: the wallet must sign
 * a one-time challenge, which we verify with Node's built-in Ed25519 verifier.
 * Only then does Zimmer create/return the account tied to that public key.
 */
import { createPublicKey, randomBytes, verify } from 'node:crypto'

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')
const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function createWalletAuth({ store, ttlMs = 5 * 60_000, now = () => Date.now() }) {
  const challenges = new Map<string, { message: string; nonce: string; expiresAt: number }>()

  return {
    challenge(wallet: string) {
      const address = String(wallet ?? '').trim()
      if (!isSolanaAddress(address)) throw new Error('invalid Solana wallet address')
      const nonce = randomBytes(16).toString('hex')
      const issuedAt = new Date(now()).toISOString()
      const message = [
        'Zimmer wants you to sign in with your Solana wallet.',
        '',
        `Wallet: ${address}`,
        `Nonce: ${nonce}`,
        `Issued At: ${issuedAt}`,
        '',
        'This request proves you own the wallet. It does not send a transaction or cost fees.',
      ].join('\n')
      const expiresAt = now() + ttlMs
      challenges.set(address, { message, nonce, expiresAt })
      return { wallet: address, message, nonce, expiresAt }
    },

    verify({ wallet, message, signature }: { wallet: string; message: string; signature: string }) {
      const address = String(wallet ?? '').trim()
      const entry = challenges.get(address)
      if (!entry) throw new Error('no sign-in challenge for this wallet')
      if (entry.expiresAt < now()) {
        challenges.delete(address)
        throw new Error('sign-in challenge expired')
      }
      if (message !== entry.message) throw new Error('sign-in message does not match the challenge')

      let publicKeyBytes: Buffer
      let signatureBytes: Buffer
      try {
        publicKeyBytes = base58Decode(address)
        signatureBytes = base58Decode(signature)
      } catch {
        throw new Error('wallet or signature is not valid base58')
      }
      if (publicKeyBytes.length !== 32) throw new Error('wallet must be a 32-byte Ed25519 public key')
      if (signatureBytes.length !== 64) throw new Error('signature must be 64 bytes')

      const key = createPublicKey({
        key: Buffer.concat([ED25519_SPKI_PREFIX, publicKeyBytes]),
        format: 'der',
        type: 'spki',
      })
      const ok = verify(null, Buffer.from(message, 'utf8'), key, signatureBytes)
      if (!ok) throw new Error('wallet signature did not verify')

      challenges.delete(address)
      const account = store.ensure(address)
      return { ok: true, wallet: address, account }
    },
  }
}

export function isSolanaAddress(value: string) {
  try {
    return base58Decode(value).length === 32
  } catch {
    return false
  }
}

export function base58Decode(input: string): Buffer {
  if (typeof input !== 'string' || input.length === 0) throw new Error('empty base58 value')
  let n = BigInt(0)
  for (const ch of input) {
    const i = BASE58_ALPHABET.indexOf(ch)
    if (i < 0) throw new Error('invalid base58 character')
    n = n * BigInt(58) + BigInt(i)
  }
  const bytes: number[] = []
  while (n > BigInt(0)) {
    bytes.push(Number(n % BigInt(256)))
    n /= BigInt(256)
  }
  bytes.reverse()
  let leading = 0
  while (input[leading] === '1') leading++
  return Buffer.from([...Array(leading).fill(0), ...bytes])
}

export function base58Encode(bytes: Uint8Array): string {
  let n = BigInt(0)
  for (const b of bytes) n = n * BigInt(256) + BigInt(b)
  let out = ''
  while (n > BigInt(0)) {
    out = BASE58_ALPHABET[Number(n % BigInt(58))] + out
    n /= BigInt(58)
  }
  let leading = 0
  while (bytes[leading] === 0) leading++
  return '1'.repeat(leading) + out
}
