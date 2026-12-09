import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Code, Copy, Download, Refresh } from 'iconoir-react'

import { LiveChart } from './LiveChart'
import type { ChartSpec } from '../data/charts'

const TIMEFRAMES = ['7d', '30d', '90d'] as const

type ChartCardProps = {
  chart: ChartSpec
  /** Landing product shots are screenshots: the controls should not respond. */
  interactive?: boolean
  /** A shorter, landscape preview for marketing shots — same UI, tighter chrome. */
  compact?: boolean
}

/** A generated chart as it sits in the thread: chart, controls, export, embed, attribution. */
export function ChartCard({ chart, interactive = true, compact = false }: ChartCardProps) {
  const [replay, setReplay] = useState(0)
  const [embedOpen, setEmbedOpen] = useState(false)
  const [embedReady, setEmbedReady] = useState(false)
  const [copied, setCopied] = useState(false)
  const [timeframe, setTimeframe] = useState<(typeof TIMEFRAMES)[number]>('30d')
  const [busy, setBusy] = useState<'gif' | 'mp4' | null>(null)

  // Server returns the canonical snippet (PUBLIC_BASE_URL in prod). The local
  // origin is only the pre-registration placeholder.
  const [embed, setEmbed] = useState(
    `<iframe src="${location.origin}/e/${chart.id}" width="640" height="360" frameborder="0" loading="lazy" title="Zimmer chart"></iframe>`,
  )

  /** Demo charts need to be handed to the server before /e/:id exists. */
  const ensureRegistered = async () => {
    if (embedReady) return
    try {
      const res = await fetch(`/api/charts/${encodeURIComponent(chart.id)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(chart),
      })
      if (res.ok) {
        const body = await res.json().catch(() => null)
        if (body?.snippet) setEmbed(body.snippet)
        setEmbedReady(true)
      }
    } catch {
      /* embed stays unavailable; export still works */
    }
  }

  const openEmbed = () => {
    setEmbedOpen((open) => {
      if (!open) void ensureRegistered()
      return !open
    })
  }

  const copy = async () => {
    await ensureRegistered()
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
      const path = `/api/charts/${encodeURIComponent(chart.id)}/export?format=${format}`
      let res = await fetch(path)
      // Demo charts exist only in the browser; ask the server to render the
      // posted spec instead of failing with "chart not found".
      if (res.status === 404) {
        res = await fetch(path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(chart),
        })
      }
      if (!res.ok) throw new Error('export failed')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${chart.id}.${format}`
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      /* keep the UI calm; a toast could live here */
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className={compact ? 'min-w-0 p-2.5 sm:p-3' : 'min-w-0 p-3 sm:p-5'}>
        <LiveChart chart={chart} replayKey={replay} compact={compact} />
      </div>

      <div
        className={`flex flex-wrap items-center gap-2 border-t border-line ${
          compact ? 'px-2.5 py-1.5 sm:px-3' : 'px-3 py-2.5 sm:px-4'
        } ${interactive ? '' : 'pointer-events-none select-none'}`}
      >
        {interactive && (
          <div className="flex items-center gap-1">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                aria-label={`Show ${tf}`}
                className={`btn h-8 px-2.5 text-[12.5px] ${tf === timeframe ? 'btn-primary' : 'btn-secondary'}`}
              >
                {tf}
              </button>
            ))}
          </div>
        )}

        <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          <button
            className={`btn btn-secondary ${compact ? 'h-7 px-2 text-[11.5px]' : 'h-8 px-3 text-[12.5px]'}`}
            disabled={!interactive}
            onClick={() => setReplay((r) => r + 1)}
          >
            <Refresh className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
            Replay
          </button>
          <button
            className={`btn btn-secondary ${compact ? 'h-7 px-2 text-[11.5px]' : 'h-8 px-3 text-[12.5px]'}`}
            disabled={!interactive}
            onClick={openEmbed}
            aria-expanded={embedOpen}
          >
            <Code className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
            Embed
          </button>
          <button
            className={`btn btn-secondary ${compact ? 'h-7 px-2 text-[11.5px]' : 'h-8 px-3 text-[12.5px]'}`}
            disabled={!interactive || busy !== null}
            onClick={() => exportAs('gif')}
          >
            <Download className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
            {busy === 'gif' ? '…' : 'GIF'}
          </button>
          <button
            className={`btn btn-secondary ${compact ? 'h-7 px-2 text-[11.5px]' : 'h-8 px-3 text-[12.5px]'}`}
            disabled={!interactive || busy !== null}
            onClick={() => exportAs('mp4')}
          >
            <Download className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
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

      <AttributionFooter sourceKind={chart.sourceKind} compact={compact} />
    </div>
  )
}

/**
 * Exactly one official attribution line — never both sources, never neither.
 * The attribution surface is always white so the CoinGecko lockup reads correctly.
 */
export function AttributionFooter({
  sourceKind,
  compact = false,
}: {
  sourceKind: ChartSpec['sourceKind']
  compact?: boolean
}) {
  const href = sourceKind === 'coingecko' ? 'https://www.coingecko.com/en/api' : 'https://www.geckoterminal.com'

  return (
    <div className={`flex justify-center border-t border-line bg-white ${compact ? 'px-3 py-1.5' : 'px-3 py-2.5 sm:px-4'}`}>
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className={`inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 text-faint transition-colors duration-200 ease-in-out hover:text-ink ${
          compact ? 'text-[11.5px]' : 'text-[13px]'
        }`}
      >
        <span className={`font-serif leading-none text-ink ${compact ? 'text-[14px]' : 'text-[16px] sm:text-[20px]'}`}>Zimmer</span>
        <span className="leading-none text-faint">;</span>
        <img
          src="/brand/powered-by-coingecko.avif"
          alt="Powered by CoinGecko"
          className={`w-auto max-w-[65vw] object-contain ${
            compact ? 'h-[24px] sm:h-[28px]' : 'h-[30px] sm:h-[45px] sm:max-w-none'
          }`}
        />
      </a>
    </div>
  )
}
