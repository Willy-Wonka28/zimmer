import React from 'react'
import { ArrowRight, Code, Copy } from 'iconoir-react'

import { SiteNav } from '../components/SiteNav'
import { SiteFooter } from '../components/SiteFooter'
import { Wordmark } from '../components/Wordmark'
import { LiveChart } from '../components/LiveChart'
import { ChartCard } from '../components/ChartCard'
import { GALLERY, EMBED_CHART, HERO_CHART } from '../data/charts'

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

      {/* Hero — Flourish-style editorial headline, no oversized wordmark. */}
      <section className="mx-auto max-w-5xl px-5 pt-16 text-center sm:px-8 sm:pt-24">
        <h1 className="mx-auto max-w-4xl text-[38px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[56px] lg:text-[66px]">
          Type what you want to see. Get a{' '}
          <span className="relative inline-block whitespace-nowrap">
            <span className="absolute inset-x-[-0.12em] inset-y-[0.04em] -z-10 bg-blue-soft" aria-hidden />
            <span className="relative text-blue-deep">live, animated</span>
          </span>{' '}
          crypto chart you can{' '}
          <span className="whitespace-nowrap text-violet">
            <span className="mr-[0.06em] inline-block h-[0.72em] w-[0.12em] translate-y-[0.04em] bg-violet-soft align-baseline" aria-hidden />
            embed anywhere
          </span>
          .
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-muted sm:text-[20px]">
          Prices and volumes from CoinGecko, on-chain Solana pools from GeckoTerminal — drawn the moment you ask.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <button className="btn btn-primary h-12 px-6 text-[15px]" onClick={() => onGetStarted?.()}>
            Get Started
            <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2} />
          </button>
          <button className="btn btn-secondary h-12 px-6 text-[15px]" onClick={onPricing}>
            See pricing
          </button>
        </div>
        <p className="mt-4 text-[13px] text-faint">3 free charts. No sign-up, no API key.</p>
      </section>

      {/* Product shot */}
      <section className="mx-auto mt-16 max-w-5xl px-5 sm:mt-20 sm:px-8">
        <ProductShot />
      </section>

      {/* Sources */}
      <section className="mx-auto mt-14 flex max-w-5xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 text-[14px] text-muted sm:px-8">
        <span className="text-faint">Live data from</span>
        <span className="flex items-center gap-2 font-semibold text-ink">
          <span className="h-2 w-2 rounded-full bg-teal-bright" />
          CoinGecko
        </span>
        <span className="flex items-center gap-2 font-semibold text-ink">
          <span className="h-2 w-2 rounded-full bg-violet" />
          GeckoTerminal · Solana
        </span>
      </section>

      {/* How it works */}
      <section className="mx-auto mt-28 max-w-6xl px-5 sm:mt-36 sm:px-8">
        <div className="max-w-xl">
          <h2 className="font-serif text-[44px] leading-[1.02] tracking-[-0.01em] sm:text-[56px]">
            From sentence to chart in one message.
          </h2>
        </div>
        <ol className="mt-12 grid gap-10 border-t border-line pt-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col">
              <span className="font-mono text-[13px] text-faint">{i + 1}</span>
              <h3 className="mt-3 text-[19px] font-semibold tracking-[-0.01em]">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.body}</p>
              <p className="mt-5 rounded-lg bg-sunken px-3.5 py-2.5 font-mono text-[13px] leading-relaxed text-ink">{s.example}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Gallery */}
      <section className="mt-28 border-y border-line bg-surface py-20 sm:mt-36 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <div className="max-w-lg">
              <h2 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">Asked, then drawn.</h2>
              <p className="mt-3 text-[16px] leading-relaxed text-muted">
                Real prompts and the charts they produced. Open one to remix it in chat.
              </p>
            </div>
            <button className="btn btn-secondary h-11 self-start px-5 text-[14px] sm:self-auto" onClick={() => onGetStarted?.()}>
              Write your own
            </button>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {GALLERY.map((g) => (
              <button
                key={g.id}
                onClick={() => onGetStarted?.(g.prompt)}
                className="group grid grid-rows-[auto_1fr] overflow-hidden rounded-xl border border-line bg-bg text-left transition-[border-color,box-shadow] duration-200 ease-in-out hover:border-line-strong hover:shadow-[0_10px_30px_-12px_rgba(20,30,70,0.22)]"
              >
                <div className="border-b border-line bg-surface p-4">
                  <LiveChart chart={g.chart} compact />
                </div>
                <div className="flex flex-col p-4">
                  <p className="text-[14px] leading-snug text-ink">“{g.prompt}”</p>
                  <span className="mt-auto flex items-center gap-1.5 pt-4 text-[13px] font-medium text-blue">
                    Open in chat
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 ease-in-out group-hover:translate-x-0.5" strokeWidth={2} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Embed */}
      <section className="mx-auto mt-28 grid max-w-6xl items-center gap-12 px-5 sm:mt-36 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
        <div>
          <h2 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">Drop it anywhere. It stays live.</h2>
          <p className="mt-4 max-w-md text-[16px] leading-relaxed text-muted">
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
  src="https://zimmer.chat/e/bonk-sol-volume"
  width="640" height="360"
  frameborder="0" loading="lazy">
</iframe>`}
            </pre>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-[0_30px_60px_-30px_rgba(20,30,70,0.25)] sm:p-7">
          <ChartCard chart={EMBED_CHART} />
        </div>
      </section>

      {/* Closing */}
      <section className="mx-auto mt-32 max-w-3xl px-5 text-center sm:mt-40 sm:px-8">
        <h2 className="font-serif text-[48px] leading-[1.02] sm:text-[64px]">What do you want to chart?</h2>
        <button
          onClick={() => onGetStarted?.()}
          className="mx-auto mt-9 flex w-full max-w-xl items-center gap-3 rounded-xl border border-line-strong bg-surface py-2 pl-5 pr-2 text-left shadow-[0_1px_2px_rgba(15,20,40,0.06),0_12px_30px_-16px_rgba(20,30,70,0.25)] transition-[border-color] duration-200 ease-in-out hover:border-blue"
        >
          <span className="min-w-0 flex-1 truncate text-[15px] text-faint">BONK vs WIF volume, last 7 days…</span>
          <span className="btn btn-primary h-10 px-4 text-[14px]">Get Started</span>
        </button>
      </section>

      <SiteFooter onPricing={onPricing} onGetStarted={() => onGetStarted?.()} />
    </div>
  )
}

function ProductShot() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-[0_1px_2px_rgba(15,20,40,0.05),0_40px_80px_-40px_rgba(20,30,70,0.35)]">
      <div className="flex items-center gap-3 border-b border-line bg-sunken px-4 py-2.5">
        <Wordmark className="text-[18px]" />
        <span className="mx-auto rounded-md border border-line bg-surface px-3 py-1 font-mono text-[11px] text-faint">zimmer.chat</span>
        <span className="hidden w-[52px] sm:block" />
      </div>
      <div className="bg-bg px-4 py-7 sm:px-10 sm:py-9">
        <div className="mx-auto flex max-w-2xl flex-col gap-5">
          <div className="ml-auto max-w-[85%] rounded-xl rounded-br-sm bg-blue px-4 py-2.5 text-[14.5px] leading-snug text-white">
            Compare SOL and JUP over the last 30 days
          </div>
          <p className="text-[14.5px] leading-relaxed text-ink">
            Over 30 days SOL moved {signed(last(HERO_CHART.series[0].values))} and JUP {signed(last(HERO_CHART.series[1].values))}.
            I plotted both as % change so the two price scales line up.
          </p>
          <ChartCard chart={HERO_CHART} />
        </div>
      </div>
    </div>
  )
}

const last = (v: number[]) => v[v.length - 1]
const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`

const STEPS = [
  {
    title: 'Ask in plain words',
    body: 'Name the tokens, the window and the metric. Tickers, pool addresses and mint addresses all work.',
    example: 'SOL vs JUP price, last 30 days',
  },
  {
    title: 'Watch it draw',
    body: 'Zimmer fetches the series, picks a chart type that fits, and animates it into the thread.',
    example: '→ line chart · 2 series · 30 points',
  },
  {
    title: 'Refine or embed',
    body: 'Reply to change it — “make it a bar chart”, “add BONK” — or copy the embed when it’s right.',
    example: 'make it a bar chart and add BONK',
  },
]
