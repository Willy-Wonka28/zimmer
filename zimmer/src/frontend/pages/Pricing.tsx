import React from 'react'
import { ArrowRight, Check, Wallet } from 'iconoir-react'

import { SiteNav } from '../components/SiteNav'
import { SiteFooter } from '../components/SiteFooter'

type Props = {
  theme: string
  onGetStarted?: () => void
  onConnectWallet?: () => void
  onHome?: () => void
  onToggleTheme?: () => void
}

export default function Pricing({ theme, onGetStarted, onConnectWallet, onHome, onToggleTheme }: Props) {
  return (
    <div className={`${theme === 'dark' ? 'dark' : 'light'} min-h-full bg-bg text-ink`}>
      <SiteNav
        current="pricing"
        theme={theme}
        onHome={onHome}
        onPricing={() => {}}
        onGetStarted={onGetStarted}
        onToggleTheme={onToggleTheme}
      />

      <section className="mx-auto max-w-4xl px-5 pt-16 text-center sm:px-8 sm:pt-24">
        <h1 className="font-serif text-[52px] leading-[1.02] tracking-[-0.01em] sm:text-[72px]">Plans for every chart habit.</h1>
        <p className="mx-auto mt-5 max-w-lg text-[17px] leading-relaxed text-muted">
          Try Zimmer free. Move up for more charts, live refreshes and on-chain depth.
        </p>
      </section>

      <section className="mx-auto mt-14 grid max-w-6xl gap-5 px-5 sm:px-8 md:grid-cols-3">
        {/* Free */}
        <article className="grid grid-rows-[auto_auto_auto_1fr] rounded-xl border border-line-strong bg-surface p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Free</h2>
          <p className="mt-2 min-h-[48px] text-[15px] leading-snug text-muted">Three charts, no key and no sign-up.</p>
          <div className="mt-6 flex h-[60px] items-baseline gap-2">
            <span className="text-[44px] font-semibold tracking-[-0.03em]">$0</span>
            <span className="text-[14px] text-faint">forever</span>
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

        {/* Pro */}
        <article className="grid grid-rows-[auto_auto_auto_1fr] rounded-xl border-2 border-blue bg-surface p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Pro</h2>
          <p className="mt-2 min-h-[48px] text-[15px] leading-snug text-muted">For writers, analysts and communities who chart daily.</p>
          <div className="mt-6 flex h-[60px] flex-col justify-end">
            <div className="flex items-baseline gap-2">
              <span className="text-[44px] font-semibold tracking-[-0.03em]">$1</span>
              <span className="text-[14px] text-faint">/mo</span>
            </div>
          </div>
          <div className="mt-6 flex flex-col">
            <button onClick={onConnectWallet} className="btn btn-primary h-12 w-full text-[15px]">
              <Wallet className="h-[18px] w-[18px]" />
              Connect Wallet
            </button>
            <ul className="mt-7 border-t border-line">
              {PRO.map((f) => (
                <Feature key={f} text={f} />
              ))}
            </ul>
          </div>
        </article>

        {/* Flo */}
        <article className="grid grid-rows-[auto_auto_auto_1fr] rounded-xl border border-line-strong bg-surface p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em]">Flo</h2>
          <p className="mt-2 min-h-[48px] text-[15px] leading-snug text-muted">Live data, refreshed continuously on every embed.</p>
          <div className="mt-6 flex h-[60px] flex-col justify-end">
            <div className="flex items-baseline gap-2">
              <span className="text-[44px] font-semibold tracking-[-0.03em]">$5</span>
              <span className="text-[14px] text-faint">/mo</span>
            </div>
          </div>
          <div className="mt-6 flex flex-col">
            <button onClick={onConnectWallet} className="btn btn-secondary h-12 w-full text-[15px]">
              <Wallet className="h-[18px] w-[18px]" />
              Connect Wallet
            </button>
            <ul className="mt-7 border-t border-line">
              {FLO.map((f) => (
                <Feature key={f} text={f} />
              ))}
            </ul>
          </div>
        </article>
      </section>

      <section className="mx-auto mt-28 max-w-4xl px-5 sm:px-8">
        <h2 className="font-serif text-[36px] leading-tight sm:text-[44px]">Questions</h2>
        <dl className="mt-8 border-t border-line">
          {FAQ.map((q) => (
            <div key={q.q} className="grid gap-2 border-b border-line py-6 md:grid-cols-[1fr_1.4fr] md:gap-10">
              <dt className="text-[16px] font-semibold">{q.q}</dt>
              <dd className="text-[15px] leading-relaxed text-muted">{q.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <SiteFooter onPricing={() => {}} onGetStarted={onGetStarted} />
    </div>
  )
}

const FREE = ['3 chart generations', 'Every chart type and both data sources', 'GIF + MP4 export', 'Embed snippets']

const PRO = ['Unlimited chart generations', 'GIF + MP4 export on every chart', 'No Zimmer badge on embeds']

const FLO = ['Everything in Pro', 'Live data refreshes on every embed', 'On-chain Solana pools deep coverage']

const FAQ = [
  {
    q: 'What is the difference between Pro and Flo?',
    a: 'Pro removes limits on new charts. Flo keeps every embed refreshing against live data on its own.',
  },
  {
    q: 'Which wallets work?',
    a: 'Phantom, Solflare and Backpack. You approve a small SOL transfer for each chart; nothing is debited without your signature.',
  },
  {
    q: 'Where does the data come from?',
    a: 'Prices, market caps and volumes come from CoinGecko. Solana pool, liquidity and on-chain trade data come from GeckoTerminal.',
  },
  {
    q: 'Do embeds keep working if I stop paying?',
    a: 'Yes. Any chart you generated stays embeddable — you only pay to make new ones, or to keep its data live.',
  },
]

function Feature({ text }: { text: string }) {
  return (
    <li className="flex items-start gap-3 border-b border-line py-3 text-[14.5px] leading-snug text-ink last:border-b-0">
      <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal" strokeWidth={2} />
      {text}
    </li>
  )
}
