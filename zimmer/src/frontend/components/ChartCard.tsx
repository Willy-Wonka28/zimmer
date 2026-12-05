import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Code, Copy, Download, Refresh } from 'iconoir-react'

import { LiveChart } from './LiveChart'
import type { ChartSpec } from '../data/charts'

const TIMEFRAMES = ['7d', '30d', '90d'] as const

/** A generated chart as it sits in the thread: chart, two controls, export, embed, attribution. */
export function ChartCard({ chart }: { chart: ChartSpec }) {
  const [replay, setReplay] = useState(0)
  const [embedOpen, setEmbedOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [timeframe, setTimeframe] = useState<(typeof TIMEFRAMES)[number]>('30d')
  const [dark, setDark] = useState(false)
  const [busy, setBusy] = useState<'gif' | 'mp4' | null>(null)

  const embed = `<iframe src="${location.origin}/e/${chart.id}" width="640" height="360" frameborder="0" loading="lazy" title="Zimmer chart"></iframe>`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(embed)
    } catch {
      /* clipboard unavailable */
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1400)
  }

  const exportAs = async (format: 'gif' | 'mp4') => {
    setBusy(format)
    try {
      const res = await fetch(`/api/charts/${encodeURIComponent(chart.id)}/export?format=${format}`)
      if (!res.ok) throw new Error('export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${chart.id}.${format}`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      /* keep the UI calm; a toast could live here */
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={`overflow-hidden rounded-xl border border-line bg-surface ${dark ? 'dark' : ''}`}>
      <div className="p-4 sm:p-5">
        <LiveChart chart={chart} replayKey={replay} />
      </div>

      {/* Exactly two controls: timeframe + theme. */}
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2.5 sm:px-4">
        <button
          className="btn btn-secondary h-8 px-3 text-[12.5px]"
          onClick={() => setTimeframe(TIMEFRAMES[(TIMEFRAMES.indexOf(timeframe) + 1) % TIMEFRAMES.length])}
          aria-label="Change timeframe"
        >
          {timeframe}
        </button>
        <button
          className="btn btn-secondary h-8 px-3 text-[12.5px]"
          onClick={() => setDark((d) => !d)}
          aria-label="Toggle chart theme"
        >
          {dark ? 'Light' : 'Dark'}
        </button>

        <span className="ml-auto flex items-center gap-2">
          <button className="btn btn-secondary h-8 px-3 text-[12.5px]" onClick={() => setReplay((r) => r + 1)}>
            <Refresh className="h-3.5 w-3.5" />
            Replay
          </button>
          <button className="btn btn-secondary h-8 px-3 text-[12.5px]" onClick={() => setEmbedOpen((o) => !o)} aria-expanded={embedOpen}>
            <Code className="h-3.5 w-3.5" />
            Embed
          </button>
          <button
            className="btn btn-secondary h-8 px-3 text-[12.5px]"
            onClick={() => exportAs('gif')}
            disabled={busy !== null}
          >
            <Download className="h-3.5 w-3.5" />
            {busy === 'gif' ? '…' : 'GIF'}
          </button>
          <button
            className="btn btn-secondary h-8 px-3 text-[12.5px]"
            onClick={() => exportAs('mp4')}
            disabled={busy !== null}
          >
            <Download className="h-3.5 w-3.5" />
            {busy === 'mp4' ? '…' : 'MP4'}
          </button>
        </span>
      </div>

      <AnimatePresence initial={false}>
        {embedOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden"
          >
            <div className="flex items-center gap-3 border-t border-line bg-sunken px-4 py-3">
              <code className="no-scrollbar min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[12px] text-ink">{embed}</code>
              <button className="btn btn-primary h-8 shrink-0 px-3 text-[12.5px]" onClick={copy}>
                {copied ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AttributionFooter sourceKind={chart.sourceKind} />
    </div>
  )
}

/** Exactly one official attribution line — never both sources, never neither. */
export function AttributionFooter({ sourceKind }: { sourceKind: ChartSpec['sourceKind'] }) {
  const cg = sourceKind === 'coingecko'
  const href = cg ? 'https://www.coingecko.com/en/api' : 'https://www.geckoterminal.com'
  const logoSrc = cg ? '/brand/coingecko.svg' : '/brand/geckoterminal.svg'
  const text = cg ? 'Zimmer . Powered by CoinGecko API' : 'Zimmer . Powered by GeckoTerminal'

  return (
    <div className="border-t border-line bg-sunken px-4 py-2">
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1.5 text-[11.5px] text-faint transition-colors duration-200 ease-in-out hover:text-ink"
      >
        <img src={logoSrc} alt="" width={13} height={13} />
        {text}
      </a>
    </div>
  )
}
