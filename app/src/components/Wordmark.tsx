import React from 'react'

/** Frosted-glass wordmark: a flat #cddee1 face over a soft depth layer. */
export function Wordmark({
  className = '',
  text = 'Zimmer',
}: {
  className?: string
  text?: string
}) {
  return (
    <span
      className={`glass-word ${className} select-none`}
      aria-label={text}
      role="img"
    >
      <span className="glass-depth" aria-hidden>
        {text}
      </span>
      <span className="glass-face" aria-hidden>
        {text}
      </span>
    </span>
  )
}
