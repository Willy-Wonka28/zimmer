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

function friendlyError(err: any): string {
  const message = String(err?.message ?? '')
  if (/reject|denied|cancel/i.test(message)) return 'Wallet connection was cancelled.'
  return 'Could not connect to your wallet. Try again.'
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
      setError('No Solana wallet found. Install Phantom or Solflare to sign in.')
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
      setError(friendlyError(err))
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
