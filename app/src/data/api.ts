import type { ChartSpec } from './charts'

export type Attribution = {
  source: 'coingecko' | 'geckoterminal'
  text: string
  href: string
  logo: { src: string; alt: string; width: number; height: number }
}

export type ChatResponse = {
  ok: boolean
  kind: 'chart' | 'decline' | 'limit' | 'invalid' | 'error'
  text?: string
  error?: string
  code?: string
  caption?: string
  chart?: ChartSpec
  alternativeMessage?: string
  attribution?: Attribution
  embed?: string
  remaining?: number
  paymentCredits?: number
  unlimited?: boolean
  quota?: { decision: string; showPaymentModal: boolean; reason: string }
  insight?: { deltaPct: number; direction: string; extreme: number; sharpMove: boolean }
  dataSource?: 'coingecko' | 'geckoterminal'
  dataTool?: string
  exports?: { gif: string; mp4?: string }
  errors?: string[]
}

export type QuotaInfo = {
  used: number
  remaining: number
  freeLimit: number
  paymentCredits: number
  unlimited: boolean
  plan: string | null
}

export type PaymentPlan = {
  id: 'pro' | 'flo'
  label: string
  priceUsd: number
  charts: number | null
  unlimited: boolean
  priceLamports: number
  priceSol: string
}

export type PaymentInfo = {
  network: 'solana'
  address: string | null
  priceLamports: number
  plans: PaymentPlan[]
  configured: boolean
}

export async function requestChart(prompt: string, wallet: string): Promise<ChatResponse> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, wallet }),
  })
  const body = (await res.json()) as ChatResponse
  if (!res.ok && body.kind !== 'invalid' && body.kind !== 'limit') {
    throw new Error(body.text || body.error || 'Zimmer is temporarily unavailable.')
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
  plan: 'pro' | 'flo',
): Promise<{
  ok: boolean
  error?: string
  plan?: 'pro' | 'flo'
  charts?: number | null
  unlimited?: boolean
  paymentCredits?: number
}> {
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ wallet, signature, plan }),
  })
  return (await res.json()) as any
}

