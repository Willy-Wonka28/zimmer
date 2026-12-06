import { useCallback, useState } from 'react'

export type WalletState = {
  connected: boolean
  authenticated: boolean
  address: string | null
  connecting: boolean
  error: string | null
  connect: () => Promise<void>
  disconnect: () => Promise<void>
}

type SolanaProvider = {
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: { toString(): string } } | void>
  disconnect?: () => Promise<void>
  publicKey?: { toString(): string }
  signMessage?: (message: Uint8Array, encoding?: string) => Promise<{ signature: Uint8Array } | Uint8Array>
}

type ProviderWindow = {
  phantom?: { solana?: SolanaProvider }
  solflare?: SolanaProvider
}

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

function getProvider(): SolanaProvider | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as ProviderWindow
  if (w.phantom?.solana) return w.phantom.solana
  if (w.solflare) return w.solflare
  return null
}

async function signIn(provider: SolanaProvider, address: string) {
  if (typeof provider.signMessage !== 'function') {
    throw new Error('This wallet cannot sign messages. Use Phantom or Solflare.')
  }
  const challengeRes = await fetch('/api/auth/challenge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet: address }),
  })
  const challenge = (await challengeRes.json()) as { ok?: boolean; message?: string; error?: string }
  if (!challengeRes.ok || !challenge.message) {
    throw new Error(challenge.error || 'Could not start wallet sign-in.')
  }

  const signed = await provider.signMessage(new TextEncoder().encode(challenge.message), 'utf8')
  const signature = base58Encode(signed instanceof Uint8Array ? signed : signed.signature)
  const verifyRes = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet: address, message: challenge.message, signature }),
  })
  const verified = (await verifyRes.json()) as { ok?: boolean; error?: string }
  if (!verifyRes.ok || !verified.ok) {
    throw new Error(verified.error || 'Wallet signature was rejected.')
  }
}

/**
 * Solana sign-in (Phantom/Solflare). Connecting alone is not enough: the wallet
 * signs a one-time challenge and the backend verifies the Ed25519 signature
 * before creating the account. The demo fallback exists only for local dev with
 * no extension installed.
 */
export function useWallet(): WalletState {
  const [address, setAddress] = useState<string | null>(null)
  const [authenticated, setAuthenticated] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const connect = useCallback(async () => {
    setError(null)
    setConnecting(true)
    const provider = getProvider()
    if (!provider) {
      // Local/demo: no extension installed. Free charts still work as a guest.
      setAddress('7xKpDemoWallet9f3Qa')
      setAuthenticated(false)
      setConnecting(false)
      return
    }
    try {
      const connected = await provider.connect()
      const pk = connected?.publicKey?.toString() ?? provider.publicKey?.toString()
      if (!pk) throw new Error('Wallet did not return a public key.')
      await signIn(provider, pk)
      setAddress(pk)
      setAuthenticated(true)
    } catch (err: any) {
      setAddress(null)
      setAuthenticated(false)
      setError(err?.message ?? 'Wallet connection failed.')
    } finally {
      setConnecting(false)
    }
  }, [])

  const disconnect = useCallback(async () => {
    const provider = getProvider()
    try {
      await provider?.disconnect?.()
    } catch {
      /* ignore */
    }
    setAddress(null)
    setAuthenticated(false)
    setError(null)
  }, [])

  return { connected: address !== null, authenticated, address, connecting, error, connect, disconnect }
}
