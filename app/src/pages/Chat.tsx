import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Key, Lock, Wallet, Xmark } from 'iconoir-react'

import { ChartCard } from '../components/ChartCard'
import { Wordmark } from '../components/Wordmark'
import { Composer } from '../components/Composer'
import { LimitModal } from '../components/LimitModal'
import { UsageRing } from '../components/UsageRing'
import { respond, SEED_THREAD, type Message } from '../data/respond'
import { quota, requestChart } from '../data/api'
import type { ChartSpec } from '../data/charts'
import type { WalletState } from '../wallet'

const FREE_LIMIT = 10

type Props = {
  state: 'empty' | 'conversation'
  initialPrompt?: string
  wallet: WalletState
  onHome?: () => void
  onPricing?: () => void
}

function deviceWallet(): string {
  try {
    const existing = localStorage.getItem('zimmer.wallet')
    if (existing) return existing
    const id = `guest_${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem('zimmer.wallet', id)
    return id
  } catch {
    return 'guest_wallet'
  }
}

export default function Chat({ state, initialPrompt, wallet, onHome, onPricing }: Props) {
  const [messages, setMessages] = useState<Message[]>(() => (state === 'empty' ? [] : SEED_THREAD))
  const [left, setLeft] = useState(FREE_LIMIT)
  const [used, setUsed] = useState(0)
  const [credits, setCredits] = useState(0)
  const [userKey, setUserKey] = useState<string | null>(null)
  const [modal, setModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentInitial = useRef(false)
  const accountId = useRef(deviceWallet())

  const outOfFree = left <= 0
  const hasKey = Boolean(userKey)
  const limited = outOfFree && !hasKey && credits <= 0

  useEffect(() => {
    setMessages(state === 'empty' ? [] : SEED_THREAD)
  }, [state])

  // Authoritative free-chart count: read it from the backend rather than guessing.
  useEffect(() => {
    let cancelled = false
    const account = wallet.address ?? accountId.current
    void quota(account).then((q) => {
      if (!cancelled && q) {
        setLeft(Math.max(0, Math.min(FREE_LIMIT, q.remaining)))
        setUsed(Math.max(0, Math.min(FREE_LIMIT, q.used)))
        setCredits(q.paymentCredits ?? 0)
      }
    })
    return () => {
      cancelled = true
    }
  }, [wallet.address, modal])

  const firstScroll = useRef(true)
  useEffect(() => {
    // Deep-linking to #chat should start at the top; only auto-follow new messages.
    if (firstScroll.current) {
      firstScroll.current = false
      return
    }
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (initialPrompt && !sentInitial.current) {
      sentInitial.current = true
      void send(initialPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt])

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
    if (!prompt || busy) return
    if (outOfFree && !hasKey && credits <= 0) {
      setModal(true)
      return
    }
    setDraft('')
    setBusy(true)
    const id = Date.now()
    const account = wallet.address ?? accountId.current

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

    let reply: { text: string; chart?: ChartSpec; decline?: boolean }
    let remaining: number | undefined
    let showModal = false

    try {
      const res = await requestChart(prompt, account, userKey)
      if (res.kind === 'limit') {
        showModal = true
        reply = { text: 'You have used your 10 free charts. Choose an option to keep charting.' }
      } else if (res.kind === 'invalid') {
        reply = { text: `I couldn't build that chart: ${(res.errors ?? []).join('; ')}` }
      } else {
        reply = {
          text: res.text ?? res.caption ?? 'Here is your chart.',
          chart: res.chart,
          decline: res.kind === 'decline',
        }
        remaining = res.remaining
        if (typeof remaining === 'number') {
          setLeft(remaining)
          setUsed(Math.max(0, FREE_LIMIT - remaining))
        }
        if (res.quota?.decision === 'zimmer-paid') {
          setCredits((c) => Math.max(0, c - 1))
        }
      }
    } catch {
      // Backend unreachable (e.g. running only the Vite app): local demo mirror.
      const local = respond(prompt)
      reply = { text: local.text, chart: local.chart, decline: local.decline }
    }

    streamText(id + 1, reply.text, () => {
      setMessages((m) =>
        m.map((msg) =>
          msg.id === id + 1
            ? { ...msg, phase: 'done', text: reply.text, chart: reply.chart, decline: reply.decline }
            : msg,
        ),
      )
      if (reply.chart) {
        setLeft((l) => {
          const next = typeof remaining === 'number' ? remaining : Math.max(0, l - 1)
          setUsed(Math.max(0, FREE_LIMIT - next))
          return next
        })
      } else if (typeof remaining === 'number') {
        setLeft(remaining)
      }
      setBusy(false)
      if (showModal) setModal(true)
    })
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-bg text-ink">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:gap-3 sm:px-5">
        <button onClick={onHome} className="-mb-1 leading-none">
          <Wordmark className="text-[22px] sm:text-[26px]" />
        </button>

        <div className="ml-auto flex min-w-0 items-center gap-2">
          <UsageRing used={used} total={FREE_LIMIT} compact />

          {hasKey && (
            <span className="hidden items-center gap-1.5 rounded-lg bg-teal-soft px-2.5 py-1.5 text-[11.5px] font-medium text-teal sm:flex">
              <Key className="h-3 w-3" />
              Own key
              <button
                onClick={() => setUserKey(null)}
                className="ml-0.5 text-teal/70 hover:text-teal"
                aria-label="Stop using your key"
              >
                <Xmark className="h-3 w-3" />
              </button>
            </span>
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
              <span className="hidden sm:inline">{wallet.connecting ? 'Connecting…' : 'Connect Wallet'}</span>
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
                  onClick={() => void send(s)}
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
                      {m.text}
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
                  <p className="mt-0.5 text-[14px] text-muted">
                    Bring your own key, or pay per chart with Solana.
                    {credits > 0 ? ` ${credits} paid credit${credits === 1 ? '' : 's'} ready.` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button onClick={onPricing} className="btn btn-secondary h-10 px-4 text-[13.5px]">
                    Pricing
                  </button>
                  <button onClick={() => setModal(true)} className="btn btn-primary h-10 px-4 text-[13.5px]">
                    Continue
                  </button>
                </div>
              </motion.div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 px-3 pb-3 pt-2 sm:px-6 sm:pb-5">
        <div className="mx-auto max-w-3xl">
          <Composer value={draft} onChange={setDraft} onSend={() => void send(draft)} busy={busy} />
          <p className="mt-2 text-center text-[11.5px] text-faint">
            Data from CoinGecko and GeckoTerminal. Not financial advice.
          </p>
        </div>
      </div>

      <LimitModal
        open={modal}
        onClose={() => setModal(false)}
        wallet={wallet}
        onSubmitKey={(key) => setUserKey(key)}
        onVerified={() => {
          setCredits((c) => c + 1)
        }}
      />
    </div>
  )
}

const SUGGESTIONS = [
  'SOL vs JUP price, last 30 days',
  'Show BONK/SOL pool candles, 1h',
  'Bubble chart of Solana movers this week',
  'Solana DEX volume, last 90 days',
]


