import type { ChartSpec } from './charts'

export type Attribution = {
  source: 'coingecko' | 'geckoterminal'
  text: string
  href: string
  logo: { src: string; alt: string; width: number; height: number }
}

export type ChatResponse = {
  ok: boolean
  kind: 'chart' | 'decline' | 'limit' | 'invalid'
  text?: string
  caption?: string
  chart?: ChartSpec
  attribution?: Attribution
  embed?: string
  remaining?: number
  quota?: { decision: string; showPaymentModal: boolean; reason: string }
  insight?: { deltaPct: number; direction: string; extreme: number; sharpMove: boolean }
  dataSource?: 'coingecko' | 'geckoterminal'
  dataTool?: string
  exports?: { gif: string; mp4: string }
  errors?: string[]
}

export type QuotaInfo = {
  used: number
  remaining: number
  freeLimit: number
  paymentCredits: number
  byok: boolean
}

export type PaymentInfo = {
  network: 'solana'
  address: string | null
  priceLamports: number
  configured: boolean
}

export async function requestChart(
  prompt: string,
  wallet: string,
  userKey?: string | null,
): Promise<ChatResponse> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, wallet, userKey: userKey || undefined }),
  })
  const body = (await res.json()) as ChatResponse
  if (!res.ok && body.kind !== 'invalid' && body.kind !== 'limit') {
    throw new Error(body.text || `request failed (${res.status})`)
  }
  return body
}

export async function health(): Promise<{ ok: boolean; dataMode: string; llm: string } | null> {
  try {
    const res = await fetch('/api/health')
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function quota(wallet: string): Promise<QuotaInfo | null> {
  try {
    const res = await fetch(`/api/quota?wallet=${encodeURIComponent(wallet)}`)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function paymentInfo(): Promise<PaymentInfo | null> {
  try {
    const res = await fetch('/api/payments/info')
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function verifyPayment(
  wallet: string,
  signature: string,
): Promise<{ ok: boolean; error?: string; paymentCredits?: number }> {
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet, signature }),
  })
  const body = (await res.json()) as { ok: boolean; error?: string; paymentCredits?: number }
  return body
}
