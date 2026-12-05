import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { EditPencil, HalfMoon, Lock, SunLight, Wallet } from 'iconoir-react'

import { ChartCard } from '../components/ChartCard'
import { Wordmark } from '../components/Wordmark'
import { Composer } from '../components/Composer'
import { LimitModal } from '../components/LimitModal'
import { respond, SEED_THREAD, type Message } from '../data/respond'
import type { WalletState } from '../wallet'

const FREE_LIMIT = 3

type Props = {
  theme: string
  state: 'empty' | 'conversation'
  initialPrompt?: string
  wallet: WalletState
  onHome?: () => void
  onPricing?: () => void
  onToggleTheme?: () => void
}

export default function Chat({ theme, state, initialPrompt, wallet, onHome, onPricing, onToggleTheme }: Props) {
  const [messages, setMessages] = useState<Message[]>(() => (state === 'empty' ? [] : SEED_THREAD))
  const [left, setLeft] = useState(FREE_LIMIT)
  const [hasKey, setHasKey] = useState(false)
  const [modal, setModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentInitial = useRef(false)

  const outOfFree = left <= 0
  const limited = outOfFree && !hasKey && !wallet.connected

  useEffect(() => {
    setMessages(state === 'empty' ? [] : SEED_THREAD)
  }, [state])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (initialPrompt && !sentInitial.current) {
      sentInitial.current = true
      send(initialPrompt)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt])

  function send(text: string) {
    const prompt = text.trim()
    if (!prompt || busy) return
    if (outOfFree && !hasKey && !wallet.connected) {
      setModal(true)
      return
    }
    setDraft('')
    setBusy(true)
    const reply = respond(prompt)
    const id = Date.now()
    setMessages((m) => [
      ...m,
      { id, role: 'user', text: prompt },
      { id: id + 1, role: 'assistant', text: '', status: reply.status, phase: 'fetching' },
    ])

    const words = reply.text.split(' ')
    setTimeout(() => {
      let i = 0
      const timer = setInterval(() => {
        i++
        setMessages((m) =>
          m.map((msg) => (msg.id === id + 1 ? { ...msg, phase: 'streaming', text: words.slice(0, i).join(' ') } : msg)),
        )
        if (i >= words.length) {
          clearInterval(timer)
          setMessages((m) =>
            m.map((msg) => (msg.id === id + 1 ? { ...msg, phase: 'done', chart: reply.chart, decline: reply.decline } : msg)),
          )
          if (!wallet.connected && !hasKey) setLeft((l) => Math.max(0, l - 1))
          setBusy(false)
        }
      }, 38)
    }, 700)
  }

  const dark = theme === 'dark'

  return (
    <div className={`${dark ? 'dark' : 'light'} flex h-screen flex-col bg-bg text-ink`}>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 sm:px-5">
        <button onClick={onHome} className="-mb-1 leading-none">
          <Wordmark className="text-[26px]" />
        </button>
        <button
          onClick={() => {
            setMessages([])
            setDraft('')
          }}
          className="btn btn-secondary ml-2 h-8 px-3 text-[12.5px]"
        >
          <EditPencil className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New chart</span>
        </button>

        <div className="ml-auto flex items-center gap-2">
          {wallet.connected ? (
            <span className="hidden items-center gap-2 rounded-lg bg-blue-soft px-3 py-1.5 text-[12.5px] font-medium text-blue sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-bright" />
              {wallet.address?.slice(0, 6)}…{wallet.address?.slice(-4)}
            </span>
          ) : (
            <FreeMeter left={left} total={FREE_LIMIT} />
          )}
          <button
            onClick={onToggleTheme}
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="btn btn-secondary h-8 w-8 px-0"
          >
            {dark ? <SunLight className="h-4 w-4" /> : <HalfMoon className="h-4 w-4" />}
          </button>
          {!wallet.connected && (
            <button onClick={wallet.connect} className="btn btn-primary h-8 px-3 text-[12.5px]">
              <Wallet className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Connect Wallet</span>
            </button>
          )}
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-5 pb-10 text-center">
            <Wordmark className="text-[76px] sm:text-[104px]" />
            <p className="mt-6 text-[17px] text-muted">What do you want to chart?</p>
            <div className="mt-8 grid w-full gap-2 sm:grid-cols-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-lg border border-line bg-surface px-4 py-3 text-left text-[14px] leading-snug text-ink transition-[border-color,background-color] duration-200 ease-in-out hover:border-line-strong hover:bg-sunken"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-7 px-4 py-8 sm:px-6">
            {messages.map((m) =>
              m.role === 'user' ? (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  className="ml-auto max-w-[85%] rounded-xl rounded-br-sm bg-blue px-4 py-2.5 text-[15px] leading-snug text-white"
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
                  <p className="text-[15px] font-semibold">You've used your 3 free charts</p>
                  <p className="mt-0.5 text-[14px] text-muted">Bring your own key, or pay per chart with Solana.</p>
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

      <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
        <div className="mx-auto max-w-3xl">
          <Composer value={draft} onChange={setDraft} onSend={() => send(draft)} busy={busy} />
          <p className="mt-2 text-center text-[11.5px] text-faint">
            Data from CoinGecko and GeckoTerminal. Not financial advice.
          </p>
        </div>
      </div>

      <LimitModal
        open={modal}
        onClose={() => setModal(false)}
        onBringKey={() => {
          setHasKey(true)
          setModal(false)
        }}
        onPay={() => {
          void wallet.connect()
          setModal(false)
        }}
      />
    </div>
  )
}

const SUGGESTIONS = [
  'SOL vs JUP price, last 30 days',
  'Bitcoin price over the last 90 days',
  'BONK pool volume this week',
  'WIF vs BONK vs JTO, % change',
]

function FreeMeter({ left, total }: { left: number; total: number }) {
  return (
    <span className="hidden items-center gap-2 text-[12.5px] text-muted sm:flex" title={`${left} of ${total} free charts left`}>
      <span className="flex gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 w-4 rounded-sm transition-colors duration-200 ease-in-out ${i < left ? 'bg-blue' : 'bg-line-strong'}`}
          />
        ))}
      </span>
      {left} free left
    </span>
  )
}
