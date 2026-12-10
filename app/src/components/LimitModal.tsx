import React, { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Check, Copy, Key, Wallet, Xmark } from 'iconoir-react'

import { paymentInfo, verifyPayment, type PaymentInfo, type PaymentPlan } from '../data/api'
import type { WalletState } from '../wallet'

type Props = {
  open: boolean
  onClose: () => void
  onVerified: (plan: 'pro' | 'flo') => void
  wallet: WalletState
  /** Preselect a pack when the modal is opened from the pricing page. */
  initialPlan?: 'pro' | 'flo' | null
  /** Pricing reads as a checkout; the quota path explains the free limit. */
  mode?: 'limit' | 'pricing'
}

type Choice = 'pro' | 'flo' | null

const FALLBACK_PLANS: PaymentPlan[] = [
  { id: 'pro', label: 'Pro', priceUsd: 1, charts: 30, unlimited: false, priceLamports: 10_000_000, priceSol: '0.01' },
  { id: 'flo', label: 'Flo', priceUsd: 5, charts: null, unlimited: true, priceLamports: 50_000_000, priceSol: '0.05' },
]

/**
 * Limit-hit modal. The own-key option is visible but disabled as coming soon.
 * The working paths are the two verified Solana chart packs.
 */
export function LimitModal({
  open,
  onClose,
  onVerified,
  wallet,
  initialPlan = null,
  mode = 'limit',
}: Props) {
  const [choice, setChoice] = useState<Choice>(null)
  const [info, setInfo] = useState<PaymentInfo | null>(null)
  const [signature, setSignature] = useState('')
  const [payBusy, setPayBusy] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    setChoice(initialPlan)
    setPayError(null)
    setSignature('')
    void paymentInfo().then(setInfo)
  }, [open, initialPlan])

  if (!open) return null

  const plans = info?.plans?.length ? info.plans : FALLBACK_PLANS
  const selected = plans.find((p) => p.id === choice) ?? null

  const checkPayment = async () => {
    const value = signature.trim()
    if (!wallet.address) {
      setPayError('Sign in first.')
      return
    }
    if (!selected) {
      setPayError('Pick a chart pack first.')
      return
    }
    if (value.length < 80) {
      setPayError('Paste the full Solana transaction signature.')
      return
    }
    setPayBusy(true)
    setPayError(null)
    const res = await verifyPayment(wallet.address, value, selected.id)
    setPayBusy(false)
    if (!res.ok) {
      setPayError(res.error || 'Payment could not be verified.')
      return
    }
    onVerified((res.plan ?? selected.id) as 'pro' | 'flo')
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/40 px-3 py-6 backdrop-blur-[2px] sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="limit-title"
    >
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
        className="relative max-h-[92dvh] w-full max-w-[500px] overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-[0_30px_70px_-30px_rgba(20,30,70,0.55)] sm:p-7"
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-faint transition-colors hover:bg-sunken hover:text-ink"
        >
          <Xmark className="h-4 w-4" />
        </button>

        <div className="pt-2 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center">
            <LoopMark />
          </span>
          <h2 id="limit-title" className="mt-2 text-[20px] font-semibold tracking-[-0.01em] sm:text-[21px]">
            {mode === 'pricing' ? 'Buy a chart pack' : 'Keep charting with Solana'}
          </h2>
          <p className="mx-auto mt-2 max-w-[370px] text-[13.5px] leading-relaxed text-muted">
            {mode === 'pricing'
              ? 'Pro adds 30 charts, Flo is unlimited. Pay in SOL and unlock as soon as the transaction verifies.'
              : "You've used all 10 free charts. Pick a pack: Pro adds 30 charts, Flo is unlimited."}
          </p>
        </div>

        <div className="mt-5 grid gap-3">
          <Option
            disabled
            badge="Coming soon"
            icon={<Key className="h-5 w-5" />}
            title="Use your own LLM key"
            subtitle="Bring your own OpenRouter key."
          />

          {plans.map((plan) => (
            <Option
              key={plan.id}
              active={choice === plan.id}
              onClick={() => {
                setChoice(plan.id)
                setPayError(null)
              }}
              icon={<Wallet className="h-5 w-5" />}
              title={`${plan.label} - ${plan.unlimited ? 'Unlimited charts' : `${plan.charts} charts`}`}
              subtitle={`${plan.priceSol} SOL (~$${plan.priceUsd}) one-time. Continue on Zimmer's model.`}
            />
          ))}

          {selected && (
            <div className="rounded-xl border border-line bg-bg p-3 text-[12.5px]">
              {!info?.configured ? (
                <p className="text-down">
                  Payments are not configured on this server yet. Set PAYMENT_WALLET_ADDRESS before
                  accepting SOL.
                </p>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium uppercase tracking-wide text-faint">Send exactly</p>
                      <p className="mt-0.5 font-mono text-[15px] font-medium text-ink">{selected.priceSol} SOL</p>
                      <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-faint">To</p>
                      <p className="mt-0.5 break-all font-mono text-[11.5px] leading-snug text-ink">{info.address}</p>
                    </div>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(info.address ?? '')
                          setCopied(true)
                          setTimeout(() => setCopied(false), 1400)
                        } catch {
                          /* clipboard unavailable */
                        }
                      }}
                      className="btn btn-secondary h-8 shrink-0 px-2.5 text-[11.5px]"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      className="btn btn-primary h-9 px-3 text-[12.5px]"
                      href={`solana:${info.address}?amount=${selected.priceSol}&label=Zimmer&message=Zimmer%20${encodeURIComponent(selected.label)}%20pack`}
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Open in wallet
                    </a>
                    {!wallet.connected && (
                      <button
                        className="btn btn-secondary h-9 px-3 text-[12.5px]"
                        onClick={() => void wallet.connect()}
                        disabled={wallet.connecting}
                      >
                        {wallet.connecting ? 'Connecting...' : 'Sign In'}
                      </button>
                    )}
                  </div>
                  {wallet.error && <p className="mt-2 text-[12px] text-down">{wallet.error}</p>}

                  <label htmlFor="pay-sig" className="mt-3 block text-[11px] font-medium uppercase tracking-wide text-faint">
                    Transaction signature
                  </label>
                  <input
                    id="pay-sig"
                    value={signature}
                    onChange={(e) => {
                      setSignature(e.target.value)
                      setPayError(null)
                    }}
                    placeholder="Paste the signature after paying"
                    className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3 font-mono text-[12px] text-ink outline-none transition-colors focus:border-blue focus:ring-2 focus:ring-blue/15"
                  />
                  <button
                    className="btn btn-primary mt-2 h-10 w-full text-[13.5px] disabled:opacity-50"
                    onClick={() => void checkPayment()}
                    disabled={payBusy}
                  >
                    {payBusy ? 'Checking Solana...' : `Verify ${selected.label} payment`}
                  </button>
                  <p className="mt-1.5 text-[11px] leading-snug text-faint">
                    Zimmer checks the transaction against {info.address?.slice(0, 4)}...
                    {info.address?.slice(-4)} on Solana before unlocking.
                  </p>
                </>
              )}
              {payError && <p className="mt-2 text-[12px] text-down">{payError}</p>}
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-[11.5px] text-faint">
          Payments are verified on chain. No key is required.
        </p>
      </motion.div>
    </div>
  )
}

function Option({
  active = false,
  disabled = false,
  onClick,
  icon,
  title,
  subtitle,
  badge,
}: {
  active?: boolean
  disabled?: boolean
  onClick?: () => void
  icon: React.ReactNode
  title: string
  subtitle: string
  badge?: string
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-disabled={disabled}
      className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left transition-[border-color,background-color,opacity] duration-200 ease-in-out ${
        disabled
          ? 'cursor-not-allowed border-line bg-sunken/60 opacity-50 grayscale'
          : active
            ? 'border-[#40AA19] bg-[#f1f9ec]'
            : 'border-line-strong bg-surface hover:bg-sunken'
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          active ? 'bg-[#40AA19] text-white' : 'bg-sunken text-muted'
        }`}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`block text-[14.5px] font-semibold ${disabled ? 'text-muted' : 'text-ink'}`}>{title}</span>
          {badge && (
            <span className="rounded-full border border-line-strong bg-surface px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-faint">
              {badge}
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{subtitle}</span>
      </span>
      {!disabled && <ArrowRight className={`h-4 w-4 shrink-0 ${active ? 'text-[#40AA19]' : 'text-faint'}`} />}
    </button>
  )
}

function LoopMark() {
  return (
    <svg width="42" height="42" viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <path
        d="M25.5 9.5c5 0 8 3.4 8 8.2 0 7.6-7.2 14.8-15.8 14.8-4.8 0-8.2-3-8.2-7.6 0-7.4 7.4-15.4 16-15.4Z"
        stroke="#0f7a12"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M16.5 32.5c-5 0-8-3.4-8-8.2 0-7.6 7.2-14.8 15.8-14.8 4.8 0 8.2 3 8.2 7.6 0 7.4-7.4 15.4-16 15.4Z"
        stroke="#40AA19"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
