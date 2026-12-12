import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Infinite, Lock, Wallet } from 'iconoir-react'

import { ChartCard } from '../components/ChartCard'
import { Wordmark } from '../components/Wordmark'
import { Composer } from '../components/Composer'
import { UsageRing } from '../components/UsageRing'
import { type Message } from '../data/respond'
import { quota, requestChart } from '../data/api'
import type { ChartSpec } from '../data/charts'
import type { WalletState } from '../wallet'

const FREE_LIMIT = 10

/** The thread survives navigation within the tab. */
const THREAD_KEY = 'zimmer.chat.thread.v2'

function loadThread(): Message[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(THREAD_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    // Only keep well-formed, settled messages; never restore a half-stream.
    return parsed.filter(
      (m): m is Message =>
        m &&
        typeof m.id === 'number' &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.text === 'string' &&
        (m.role === 'user' || m.phase === 'done'),
    )
  } catch {
    return null
  }
}

type Props = {
  state: 'empty' | 'conversation'
  initialPrompt?: string
  wallet: WalletState
  onHome?: () => void
  onPricing?: () => void
}

export default function Chat({ state, initialPrompt, wallet, onHome, onPricing }: Props) {
  const [messages, setMessages] = useState<Message[]>(() => loadThread() ?? [])
  const [left, setLeft] = useState(FREE_LIMIT)
  const [used, setUsed] = useState(0)
  const [credits, setCredits] = useState(0)
  const [unlimited, setUnlimited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentInitial = useRef(false)

  const outOfFree = left <= 0
  const limited = outOfFree && credits <= 0 && !unlimited

  // Restored threads stay where the reader left off; brand-new ones start empty.
  const firstScroll = useRef(true)
  useEffect(() => {
    const el = scrollRef.current
    if (firstScroll.current) {
      firstScroll.current = false
      if (el && messages.length > 0) el.scrollTo({ top: el.scrollHeight })
      return
    }
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages])

  // Persist settled turns so leaving #chat and coming back resumes the thread.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const settled = messages.filter((m) => m.role === 'user' || m.phase === 'done')
    try {
      window.sessionStorage.setItem(THREAD_KEY, JSON.stringify(settled))
    } catch {
      // Storage can be full or disabled; the in-memory thread still works.
    }
  }, [messages])

  // Authoritative free-chart count for the connected wallet.
  useEffect(() => {
    if (!wallet.address) {
      setLeft(FREE_LIMIT)
      setUsed(0)
      setCredits(0)
      setUnlimited(false)
      return
    }
    let cancelled = false
    void quota(wallet.address).then((q) => {
      if (!cancelled && q) {
        setLeft(Math.max(0, Math.min(FREE_LIMIT, q.remaining)))
        setUsed(Math.max(0, Math.min(FREE_LIMIT, q.used)))
        setCredits(q.paymentCredits ?? 0)
        setUnlimited(q.unlimited === true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [wallet.address])

  useEffect(() => {
    if (initialPrompt && wallet.connected && !sentInitial.current) {
      sentInitial.current = true
      void send(initialPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, wallet.connected])

  function streamText(id: number, text: string, done: () => void) {
    const words = text.split(' ')
    let i = 0
    const timer = setInterval(() => {
      i++
      setMessages((m) =>
        m.map((msg) => (msg.id === id ? { ...msg, phase: 'streaming', text: words.slice(0, i).join(' ') } : msg)),
      )
      if (i >= words.length) {
        clearInterval(timer)
        done()
      }
    }, 24)
  }

  async function send(text: string) {
    const prompt = text.trim()
    const account = wallet.address
    if (!prompt || busy || !account) return
    if (outOfFree && credits <= 0 && !unlimited) return
    setDraft('')
    setBusy(true)
    const id = Date.now()

    setMessages((m) => [
      ...m,
      { id, role: 'user', text: prompt },
      {
        id: id + 1,
        role: 'assistant',
        text: '',
        status: 'Checking CoinGecko / GeckoTerminal data…',
        phase: 'fetching',
      },
    ])

    let reply: { text: string; chart?: ChartSpec; decline?: boolean; alternativeMessage?: string }

    try {
      const res = await requestChart(prompt, account)
      if (res.kind === 'limit') {
        reply = { text: 'You have used your 10 free charts. Paid chart packs are coming soon.' }
        if (typeof res.remaining === 'number') {
          setLeft(Math.max(0, res.remaining))
          setUsed(Math.max(0, FREE_LIMIT - res.remaining))
        }
        if (typeof res.unlimited === 'boolean') setUnlimited(res.unlimited)
        if (typeof res.paymentCredits === 'number') setCredits(res.paymentCredits)
      } else if (res.kind === 'invalid') {
        reply = { text: `I couldn't build that chart: ${(res.errors ?? []).join('; ')}` }
        if (typeof res.remaining === 'number') {
          setLeft(Math.max(0, res.remaining))
          setUsed(Math.max(0, FREE_LIMIT - res.remaining))
        }
        if (typeof res.unlimited === 'boolean') setUnlimited(res.unlimited)
        if (typeof res.paymentCredits === 'number') setCredits(res.paymentCredits)
      } else {
        reply = {
          text: res.text ?? res.caption ?? 'Zimmer could not complete the request.',
          chart: res.chart,
          alternativeMessage: res.alternativeMessage,
          decline: res.kind === 'decline',
        }
        if (typeof res.remaining === 'number') {
          setLeft(Math.max(0, res.remaining))
          setUsed(Math.max(0, FREE_LIMIT - res.remaining))
        }
        if (typeof res.unlimited === 'boolean') setUnlimited(res.unlimited)
        if (typeof res.paymentCredits === 'number') setCredits(res.paymentCredits)
      }
    } catch (err) {
      reply = { text: err instanceof Error && err.message !== 'Failed to fetch' ? err.message : 'Zimmer is temporarily unavailable. Please try again.' }

    }

    streamText(id + 1, reply.text, () => {
      setMessages((m) =>
        m.map((msg) =>
          msg.id === id + 1
            ? { ...msg, phase: 'done', text: reply.text, chart: reply.chart, decline: reply.decline, alternativeMessage: reply.alternativeMessage }
            : msg,
        ),
      )
      if (reply.chart) {
        // Refresh authoritative usage after a chart is generated.
        void quota(account).then((q) => {
          if (!q) return
          setLeft(Math.max(0, Math.min(FREE_LIMIT, q.remaining)))
          setUsed(Math.max(0, Math.min(FREE_LIMIT, q.used)))
          setCredits(q.paymentCredits ?? 0)
          setUnlimited(q.unlimited === true)
        })
      }
      setBusy(false)
    })
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-bg text-ink">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:gap-3 sm:px-5">
        <button onClick={onHome} className="-mb-1 leading-none">
          <Wordmark className="text-[22px] sm:text-[26px]" />
        </button>

        <div className="ml-auto flex min-w-0 items-center gap-2">
          {unlimited ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f1f9ec] px-2.5 py-1 text-[11.5px] font-medium text-[#2f7a12]">
              <Infinite className="h-3.5 w-3.5" strokeWidth={2} />
              Unlimited
            </span>
          ) : outOfFree ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-soft px-2.5 py-1 text-[11.5px] font-medium text-blue">
              {credits} credit{credits === 1 ? '' : 's'}
            </span>
          ) : (
            <UsageRing used={used} total={FREE_LIMIT} compact />
          )}

          {wallet.connected ? (
            <span className="hidden items-center gap-2 rounded-lg bg-blue-soft px-3 py-1.5 text-[12.5px] font-medium text-blue md:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-bright" />
              {wallet.address?.slice(0, 4)}…{wallet.address?.slice(-4)}
            </span>
          ) : (
            <button
              onClick={() => void wallet.connect()}
              disabled={wallet.connecting}
              className="btn btn-primary h-8 px-2.5 text-[12.5px] sm:px-3"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>{wallet.connecting ? 'Connecting...' : 'Sign In'}</span>
            </button>
          )}
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-4 pb-8 text-center sm:px-5 sm:pb-10">
            <Wordmark className="text-[64px] sm:text-[104px]" />
            <p className="mt-5 text-[16px] text-muted sm:mt-6 sm:text-[17px]">What do you want to chart?</p>
            <div className="mt-7 grid w-full gap-2 sm:mt-8 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    if (!wallet.connected) {
                      setDraft(s)
                      void wallet.connect()
                      return
                    }
                    void send(s)
                  }}
                  className="rounded-lg border border-line bg-surface px-4 py-3 text-left text-[14px] leading-snug text-ink transition-[border-color,background-color] duration-200 ease-in-out hover:border-line-strong hover:bg-sunken"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-3 py-6 sm:gap-7 sm:px-6 sm:py-8">
            {messages.map((m) =>
              m.role === 'user' ? (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  className="ml-auto max-w-[88%] rounded-xl rounded-br-sm bg-blue px-3.5 py-2.5 text-[14px] leading-snug text-white sm:max-w-[85%] sm:px-4 sm:text-[15px]"
                >
                  {m.text}
                </motion.div>
              ) : (
                <div key={m.id} className="flex flex-col gap-4">
                  {m.phase === 'fetching' && (
                    <p className="flex items-center gap-2 text-[14px] text-muted">
                      <motion.span
                        className="h-1.5 w-1.5 rounded-full bg-teal-bright"
                        animate={{ opacity: [1, 0.3, 1] }}
                        transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                      />
                      {m.status}
                    </p>
                  )}
                  {m.text && (
                    <p className={`text-[15.5px] leading-relaxed ${m.decline ? 'text-muted' : 'text-ink'}`}>
                      {m.phase === 'done' && m.alternativeMessage && m.text.startsWith(m.alternativeMessage) ? <><em>{m.alternativeMessage}</em><span className="block mt-2">{m.text.slice(m.alternativeMessage.length).trim()}</span></> : m.text}
                      {m.phase === 'streaming' && (
                        <span className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[3px] bg-ink/60" />
                      )}
                    </p>
                  )}
                  <AnimatePresence>
                    {m.chart && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.99 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
                      >
                        <ChartCard chart={m.chart} />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ),
            )}

            {limited && !busy && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-center"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-violet-soft text-violet">
                  <Lock className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">You've used your 10 free charts</p>
                  <p className="mt-0.5 text-[14px] text-muted">Paid chart packs are coming soon. You can still review charts you already made.</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button onClick={onPricing} className="btn btn-secondary h-10 px-4 text-[13.5px]">
                    Pricing
                  </button>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 px-3 pb-3 pt-2 sm:px-6 sm:pb-5">
        <div className="mx-auto max-w-3xl">
          <Composer
            value={draft}
            onChange={setDraft}
            onSend={() => void send(draft)}
            busy={busy}
            connected={wallet.connected}
            connecting={wallet.connecting}
            onConnect={() => void wallet.connect()}
          />
          {wallet.error && (
            <p role="alert" className="mt-2 text-center text-[12px] text-down">
              {wallet.error}
            </p>
          )}
          <p className="mt-2 text-center text-[11.5px] text-faint">
            Data from CoinGecko and GeckoTerminal. Not financial advice.
          </p>
        </div>
      </div>
    </div>
  )
}

const SUGGESTIONS = [
  'Solana market cap over the last 90 days',
  'Bitcoin 4-hour OHLC candles, last 7 days',
  'Which Solana tokens are moving the most this week? Bubble chart please',
  'Ethereum trading volume, last 30 days',
]
