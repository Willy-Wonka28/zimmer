import React, { useEffect, useRef } from 'react'
import { ArrowUp, Wallet } from 'iconoir-react'

type Props = {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  busy?: boolean
  disabled?: boolean
  connected?: boolean
  connecting?: boolean
  onConnect?: () => void
}

/** The message box pinned to the bottom of the chat. Enter sends, Shift+Enter breaks a line. */
export function Composer({
  value,
  onChange,
  onSend,
  busy,
  disabled,
  connected = true,
  connecting,
  onConnect,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [value])

  const locked = !connected
  const canSend = connected && !!value.trim() && !busy && !disabled

  return (
    <div
      className={`flex items-end gap-2 rounded-xl border bg-surface py-2 pl-4 pr-2 shadow-[0_1px_2px_rgba(15,20,40,0.05),0_10px_28px_-18px_rgba(20,30,70,0.3)] transition-[border-color] duration-200 ease-in-out focus-within:border-blue ${locked || disabled ? 'border-line opacity-60' : 'border-line-strong'}`}
    >
      <textarea
        ref={ref}
        rows={1}
        autoFocus={!locked}
        value={value}
        disabled={locked || disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (canSend) onSend()
          }
        }}
        placeholder={locked ? 'Sign in to start charting' : 'Ask for a chart - "ETH vs SOL, last 7 days"'}
        className="min-w-0 flex-1 resize-none bg-transparent py-2 text-[15px] leading-snug text-ink outline-none placeholder:text-faint"
      />
      {locked ? (
        <button
          onClick={onConnect}
          disabled={connecting}
          className="btn btn-primary h-10 shrink-0 gap-1.5 px-3 text-[12.5px]"
        >
          <Wallet className="h-3.5 w-3.5" />
          {connecting ? 'Connecting...' : 'Sign In'}
        </button>
      ) : (
        <button
          onClick={onSend}
          disabled={!canSend}
          aria-label="Send"
          className="btn btn-primary h-10 w-10 shrink-0 px-0 disabled:pointer-events-none disabled:opacity-40"
        >
          <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2} />
        </button>
      )}
    </div>
  )
}
