import React from 'react'
import { ArrowRight, Code, Copy } from 'iconoir-react'

import { SiteNav } from '../components/SiteNav'
import { SiteFooter } from '../components/SiteFooter'
import { Wordmark } from '../components/Wordmark'
import { ChalkWord } from '../components/ChalkWord'
import { ChartCard } from '../components/ChartCard'
import { EMBED_CHART, HERO_CHART } from '../data/charts'

type Props = {
  onGetStarted?: (prompt?: string) => void
  onPricing?: () => void
  onHome?: () => void
}

/** Landing is light-only by design. */
export default function Landing({ onGetStarted, onPricing, onHome }: Props) {
  return (
    <div className="light min-h-full bg-bg text-ink">
      <SiteNav current="home" onHome={onHome} onPricing={onPricing} onGetStarted={() => onGetStarted?.()} />

      {/* Hero — headline and live product shot side by side from laptop width up. */}
      <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 pt-8 sm:px-8 sm:pt-10 lg:min-h-[calc(100dvh-72px)] lg:grid-cols-[0.9fr_1.1fr] lg:gap-10 lg:py-10 xl:gap-14">
        <div className="text-center lg:text-left">
          <h1 className="mx-auto max-w-4xl text-balance text-[32px] font-semibold leading-[1.12] tracking-[-0.035em] text-ink sm:text-[40px] lg:mx-0 lg:text-[42px] xl:text-[50px]">
            Type what you want to see. Get a{' '}
            <span className="whitespace-nowrap">
              <span className="live-highlight">live</span>,
            </span>{' '}
            <ChalkWord />{' '}
            crypto chart you can embed anywhere.
          </h1>
          <div className="mx-auto mt-7 flex max-w-xs flex-col items-stretch justify-center gap-3 sm:mt-8 sm:max-w-none sm:flex-row sm:items-center lg:mx-0 lg:justify-start">
            <button className="btn btn-primary h-12 w-full px-6 text-[15px] sm:w-auto" onClick={() => onGetStarted?.()}>
              Get Started
              <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>
            <button className="btn btn-secondary h-12 w-full px-6 text-[15px] sm:w-auto" onClick={onPricing}>
              See pricing
            </button>
          </div>
          <p className="mt-4 text-[13px] text-faint">10 free charts with wallet sign-in. No API key.</p>
        </div>

        {/* Product shot — a static screenshot of the chat, nothing is clickable. */}
        <div className="min-w-0">
          <ProductShot />
        </div>
      </section>

      {/* Sources — official CoinGecko attribution lockup, centered. */}
      <section className="mx-auto mt-10 flex max-w-5xl justify-center px-4 sm:mt-14 sm:px-8">
        <a
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-faint transition-colors duration-200 ease-in-out hover:text-ink"
        >
          <span className="font-serif text-[24px] leading-none text-ink sm:text-[30px]">Zimmer</span>
          <span className="leading-none text-faint">;</span>
          <span className="text-[15px] sm:text-[19px]">Powered by</span>
          <img
            src="/brand/coingecko-api-lockup.svg"
            alt="CoinGecko API"
            className="h-[34px] w-auto sm:h-[48px] lg:h-[54px]"
          />
        </a>
      </section>

      {/* How it works */}
      <section className="mx-auto mt-20 max-w-6xl px-4 sm:mt-36 sm:px-8">
        <div className="max-w-xl">
          <h2 className="text-balance font-serif text-[36px] leading-[1.02] tracking-[-0.01em] sm:text-[56px]">
            From sentence to chart in one message.
          </h2>
        </div>
        <ol className="mt-8 grid items-stretch gap-8 border-t border-line pt-8 sm:mt-12 sm:gap-10 sm:pt-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex h-full flex-col">
              <span className="font-mono text-[13px] text-faint">{i + 1}</span>
              <h3 className="mt-3 text-[19px] font-semibold tracking-[-0.01em]">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
              <p className="mt-auto rounded-lg bg-sunken px-3.5 py-2.5 pt-2.5 font-mono text-[13px] leading-relaxed text-ink">
                {s.example}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Embed */}
      <section className="mx-auto mt-20 grid max-w-6xl items-center gap-10 px-4 sm:mt-36 sm:px-8 sm:gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
        <div className="min-w-0">
          <h2 className="text-balance font-serif text-[34px] leading-[1.05] sm:text-[48px]">Drop it anywhere. It stays live.</h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted sm:text-[16px]">
            Every chart gets an embed snippet. Paste it into a blog, a Notion page or a Discord bot — it replays its animation on
            load.
          </p>
          <div className="mt-7 overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="flex items-center gap-2 text-[13px] font-medium text-muted">
                <Code className="h-4 w-4" />
                Embed
              </span>
              <button className="btn btn-secondary h-8 px-3 text-[12px]">
                <Copy className="h-3.5 w-3.5" />
                Copy
              </button>
            </div>
            <pre className="no-scrollbar overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-relaxed text-ink">
{`<iframe
  src="https://zimmer.chat/e/sol-usdc-volume"
  width="640" height="360"
  frameborder="0" loading="lazy">
</iframe>`}
            </pre>
          </div>
        </div>
        <div className="min-w-0 rounded-2xl border border-line bg-surface p-3 shadow-[0_30px_60px_-30px_rgba(20,30,70,0.25)] sm:p-7">
          <ChartCard chart={EMBED_CHART} interactive={false} />
        </div>
      </section>

      {/* Closing */}
      <section className="mx-auto mt-24 max-w-3xl px-4 text-center sm:mt-40 sm:px-8">
        <h2 className="text-balance font-serif text-[38px] leading-[1.02] sm:text-[64px]">What do you want to chart?</h2>
        <button
          onClick={() => onGetStarted?.()}
          className="mx-auto mt-9 flex w-full max-w-xl items-center gap-3 rounded-xl border border-line-strong bg-surface py-2 pl-5 pr-2 text-left shadow-[0_1px_2px_rgba(15,20,40,0.06),0_12px_30px_-16px_rgba(20,30,70,0.25)] transition-[border-color] duration-200 ease-in-out hover:border-blue"
        >
          <span className="min-w-0 flex-1 truncate text-[15px] text-faint">SOL/USDC pool volume, last 7 days…</span>
          <span className="btn btn-primary h-10 px-4 text-[14px]">Get Started</span>
        </button>
      </section>

      <SiteFooter />
    </div>
  )
}

const last = (v: number[]) => v[v.length - 1]
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`

function ProductShot() {
  const sol = last(HERO_CHART.series[0].values)
  const jup = last(HERO_CHART.series[1].values)

  return (
    <div className="overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(15,20,40,0.05),0_40px_80px_-40px_rgba(20,30,70,0.35)]">
      <div className="flex items-center gap-3 border-b border-line bg-sunken px-3 py-2.5 sm:px-4">
        <Wordmark className="text-[17px] sm:text-[18px]" />
        <span className="mx-auto rounded-md border border-line bg-surface px-2.5 py-1 font-mono text-[10px] text-faint sm:px-3 sm:text-[11px]">zimmer.chat</span>
        <span className="hidden w-[52px] sm:block" />
      </div>
      <div className="bg-bg px-3 py-3 sm:px-4 sm:py-3.5">
        <div className="mx-auto flex max-w-2xl flex-col gap-2.5">
          <div className="ml-auto max-w-[88%] rounded-xl rounded-br-sm bg-blue px-3 py-2 text-[12.5px] leading-snug text-white sm:px-3.5 sm:text-[13px]">
            Compare SOL and JUP over the last 30 days
          </div>
          <p className="text-[12.5px] leading-relaxed text-ink sm:text-[13px]">
            Over 30 days SOL moved {signed(sol)} and JUP {signed(jup)}. I plotted both as{' '}
            <span className="font-medium">% change</span> so the two price scales line up.
          </p>
          <ChartCard chart={HERO_CHART} interactive={false} compact />
        </div>
      </div>
    </div>
  )
}

const STEPS = [
  {
    title: 'Ask in plain words',
    body: 'Name the tokens, the window and the metric. Tickers, pool addresses and mint addresses all work.',
    example: 'SOL vs JUP price, last 30 days',
  },
  {
    title: 'Watch it draw',
    body: 'Zimmer fetches the series, picks a chart type that fits, and animates it into the thread.',
    example: '→ line chart • 2 series • 30 points',
  },
  {
    title: 'Refine or embed',
    body: "Reply to change it — \"make it a bar chart\", \"add JUP\" — or copy the embed when it's right.",
    example: 'make it a bar chart and add JUP',
  },
]
