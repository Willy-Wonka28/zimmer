import React, { useState } from 'react'
import { motion } from 'framer-motion'
import { Key, Wallet } from 'iconoir-react'

type Props = {
  open: boolean
  onClose: () => void
  onBringKey: () => void
  onPay: () => void
}

/**
 * Limit-hit modal. Two options, NO default pre-selected:
 * A) bring your own LLM key (no payment)  B) pay via Solana (Zimmer's model).
 */
export function LimitModal({ open, onClose, onBringKey, onPay }: Props) {
  const [choice, setChoice] = useState<'key' | 'pay' | null>(null)
  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4" role="dialog" aria-modal="true">
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-[0_30px_70px_-30px_rgba(20,30,70,0.5)]"
      >
        <h2 className="text-[19px] font-semibold tracking-[-0.01em]">You've used your 3 free charts</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          Keep generating with either option. Nothing is pre-selected.
        </p>

        <div className="mt-5 grid gap-3">
          <button
            onClick={() => setChoice('key')}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-[border-color,background-color] duration-200 ease-in-out ${
              choice === 'key' ? 'border-blue bg-blue-soft' : 'border-line-strong hover:bg-sunken'
            }`}
          >
            <Key className="mt-0.5 h-5 w-5 shrink-0 text-violet" />
            <span>
              <span className="block text-[14.5px] font-semibold">Bring your own LLM key</span>
              <span className="mt-0.5 block text-[13px] text-muted">Keep generating, no payment.</span>
            </span>
          </button>

          <button
            onClick={() => setChoice('pay')}
            className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-[border-color,background-color] duration-200 ease-in-out ${
              choice === 'pay' ? 'border-blue bg-blue-soft' : 'border-line-strong hover:bg-sunken'
            }`}
          >
            <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-teal" />
            <span>
              <span className="block text-[14.5px] font-semibold">Pay with Solana</span>
              <span className="mt-0.5 block text-[13px] text-muted">Continue on Zimmer's model, per chart.</span>
            </span>
          </button>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button className="btn btn-secondary h-10 px-4 text-[13.5px]" onClick={onClose}>
            Not now
          </button>
          <button
            className="btn btn-primary h-10 px-4 text-[13.5px] disabled:opacity-40"
            disabled={choice === null}
            onClick={() => {
              if (choice === 'key') onBringKey()
              if (choice === 'pay') onPay()
            }}
          >
            Continue
          </button>
        </div>
      </motion.div>
    </div>
  )
}
