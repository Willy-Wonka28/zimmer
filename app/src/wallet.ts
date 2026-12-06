import { useCallback, useState } from 'react'

export type WalletState = {
  connected: boolean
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
}

type ProviderWindow = {
  phantom?: { solana?: SolanaProvider }
  solflare?: SolanaProvider
}

function getProvider(): SolanaProvider | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as ProviderWindow
  if (w.phantom?.solana) return w.phantom.solana
  if (w.solflare) return w.solflare
  return null
}

/** No extension installed: use a stable per-browser demo wallet for local judging. */
function demoWallet(): string {
  try {
    const existing = localStorage.getItem('zimmer.demoWallet')
    if (existing) return existing
    const id = `demo_${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem('zimmer.demoWallet', id)
    return id
  } catch {
    return 'demo_wallet'
  }
}

/**
 * Solana wallet connection (Phantom/Solflare). Connecting is the only sign-in
 * step. The connected address identifies the account and its free chart quota.
 */
export function useWallet(): WalletState {
  const [address, setAddress] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const connect = useCallback(async () => {
    setError(null)
    setConnecting(true)
    const provider = getProvider()
    if (!provider) {
      // Local/demo: no extension installed. Free charts still work per browser.
      setAddress(demoWallet())
      setConnecting(false)
      return
    }
    try {
      const connected = await provider.connect()
      const pk = connected?.publicKey?.toString() ?? provider.publicKey?.toString()
      if (!pk) throw new Error('Wallet did not return a public key.')
      setAddress(pk)
    } catch (err: any) {
      setAddress(null)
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
    setError(null)
  }, [])

  return { connected: address !== null, address, connecting, error, connect, disconnect }
}
