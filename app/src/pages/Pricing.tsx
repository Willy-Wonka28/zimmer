import React from 'react'
import { ArrowRight, Check, Wallet } from 'iconoir-react'

import { SiteNav } from '../components/SiteNav'
import { SiteFooter } from '../components/SiteFooter'
import type { WalletState } from '../wallet'

type Props = {
  onGetStarted?: () => void
  onHome?: () => void
  onPurchased?: () => void
  wallet: WalletState
  walletError?: string | null
}

export default function Pricing({ onGetStarted, onHome, wallet, walletError }: Props) {
  return (
    <div className="min-h-full bg-bg text-ink">
      <SiteNav current="pricing" onHome={onHome} onPricing={() => {}} onGetStarted={onGetStarted} />

      <section className="mx-auto max-w-4xl px-4 pt-12 text-center sm:px-8 sm:pt-24">
        <h1 className="text-balance font-serif text-[40px] leading-[1.02] tracking-[-0.01em] sm:text-[72px]">Plans for every chart habit.</h1>
        <p className="mx-auto mt-4 max-w-lg text-[15.5px] leading-relaxed text-muted sm:mt-5 sm:text-[17px]">
          Try Zimmer free. Paid chart packs are coming soon.
        </p>
        {walletError && (
          <p role="alert" className="mx-auto mt-4 max-w-md text-[12.5px] leading-snug text-down">
            {walletError}
          </p>
        )}
      </section>

      <section className="mx-auto mt-10 grid max-w-6xl gap-4 px-4 sm:mt-14 sm:gap-5 sm:px-8 md:grid-cols-3">
        <article className="grid grid-rows-[auto_auto_auto_1fr] rounded-xl border border-line-strong bg-surface p-6 sm:p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Free</h2>
          <p className="mt-2 min-h-[48px] text-[15px] leading-snug text-muted">Ten charts with a Solana wallet. No API key.</p>
          <div className="mt-6 flex h-[60px] items-baseline gap-2">
            <span className="text-[44px] font-semibold tracking-[-0.03em]">10</span>
            <span className="text-[14px] text-faint">charts</span>
          </div>
          <div className="mt-6 flex flex-col">
            <button onClick={onGetStarted} className="btn btn-secondary h-12 w-full text-[15px]">
              Get Started
              <ArrowRight className="h-4 w-4" strokeWidth={2} />
            </button>
            <ul className="mt-7 border-t border-line">
              {FREE.map((f) => (
                <Feature key={f} text={f} />
              ))}
            </ul>
          </div>
        </article>

        <article className="grid grid-rows-[auto_auto_auto_1fr] rounded-xl border-2 border-blue bg-surface p-6 sm:p-7 opacity-90">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Pro</h2>
          <p className="mt-2 min-h-[48px] text-[15px] leading-snug text-muted">A 30-chart pack for analysts and communities.</p>
          <div className="mt-6 flex h-[60px] items-baseline gap-2">
            <span className="text-[44px] font-semibold tracking-[-0.03em]">30</span>
            <span className="text-[14px] text-faint">charts</span>
          </div>
          <div className="mt-6 flex flex-col">
            <button disabled className="btn btn-primary h-12 w-full text-[15px] opacity-60 cursor-not-allowed">
              <Wallet className="h-[18px] w-[18px]" />
              Coming soon
            </button>
            <ul className="mt-7 border-t border-line">
              {PRO.map((f) => (
                <Feature key={f} text={f} />
              ))}
            </ul>
          </div>
        </article>

        <article className="grid grid-rows-[auto_auto_auto_1fr] rounded-xl border border-line-strong bg-surface p-6 sm:p-7 opacity-90">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Flo</h2>
          <p className="mt-2 min-h-[48px] text-[15px] leading-snug text-muted">Unlimited charts for people who chart every day.</p>
          <div className="mt-6 flex h-[60px] items-baseline gap-2">
            <span className="text-[44px] font-semibold tracking-[-0.03em]">∞</span>
            <span className="text-[14px] text-faint">charts</span>
          </div>
          <div className="mt-6 flex flex-col">
            <button disabled className="btn btn-secondary h-12 w-full text-[15px] opacity-60 cursor-not-allowed">
              <Wallet className="h-[18px] w-[18px]" />
              Coming soon
            </button>
            <ul className="mt-7 border-t border-line">
              {FLO.map((f) => (
                <Feature key={f} text={f} />
              ))}
            </ul>
          </div>
        </article>
      </section>

      <SiteFooter />
    </div>
  )
}

const FREE = ['10 chart generations', 'Every chart type and both data sources', 'GIF + MP4 export', 'Embed snippets']
const PRO = ['30 chart generations', 'Every chart type and both data sources', 'GIF + MP4 export', 'Embed snippets']
const FLO = ['Unlimited chart generations', 'Every chart type and both data sources', 'GIF + MP4 export', 'Embed snippets']

function Feature({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-3 border-b border-line py-3 text-[14.5px] leading-snug text-ink last:border-b-0">
      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal" strokeWidth={2} />
      {text}
    </li>
  )
}
