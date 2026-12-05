import { useCallback, useEffect, useState } from 'react'

export type WalletState = {
  connected: boolean
  address: string | null
  connect: () => Promise<void>
  disconnect: () => void
}

type PhantomProvider = { connect: () => Promise<{ publicKey: { toString(): string } }>; disconnect?: () => Promise<void> }
type SolflareProvider = { connect: () => Promise<void>; publicKey?: { toString(): string }; disconnect?: () => Promise<void> }

function getProvider(): PhantomProvider | SolflareProvider | null {
  const w = window as unknown as { phantom?: { solana?: PhantomProvider }; solflare?: SolflareProvider }
  if (w.phantom?.solana) return w.phantom.solana
  if (w.solflare) return w.solflare
  return null
}

/** Solana wallet connect (Phantom/Solflare) with a demo fallback for local dev. */
export function useWallet(): WalletState {
  const [address, setAddress] = useState<string | null>(null)

  useEffect(() => {
    const w = window as unknown as { phantom?: { solana?: { publicKey?: { toString(): string } } } }
    const pk = w.phantom?.solana?.publicKey?.toString()
    if (pk) setAddress(pk)
  }, [])

  const connect = useCallback(async () => {
    const provider = getProvider()
    if (!provider) {
      // Local/demo: no extension installed.
      setAddress('7xKpDemoWallet9f3Qa')
      return
    }
    try {
      await provider.connect()
      const pk =
        (provider as PhantomProvider).connect
          ? ((provider as { publicKey?: { toString(): string } }).publicKey?.toString() ?? null)
          : null
      setAddress(pk ?? '7xKpConnectedWallet')
    } catch {
      /* user rejected */
    }
  }, [])

  const disconnect = useCallback(() => {
    const provider = getProvider()
    void provider?.disconnect?.()
    setAddress(null)
  }, [])

  return { connected: address !== null, address, connect, disconnect }
}
