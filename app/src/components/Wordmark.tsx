import React from 'react'

/** Frosted-glass wordmark: a translucent glass face over a soft depth layer. */
export function Wordmark({ className = '', text = 'Zimmer' }: { className?: string; text?: string }) {
  return (
    <span className={`glass-word select-none ${className}`} aria-label={text} role="img">
      <span className="glass-depth" aria-hidden>
        {text}
      </span>
      <span className="glass-face" aria-hidden>
        {text}
      </span>
    </span>
  )
}
