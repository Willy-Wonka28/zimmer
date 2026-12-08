import React from 'react'

/** Frosted-glass wordmark: a translucent glass face over a soft depth layer. */
export function Wordmark({
  className = '',
  text = 'Zimmer',
  variant = 'default',
}: {
  className?: string
  text?: string
  /** `sage` is the blue-to-sage header treatment; leave default elsewhere. */
  variant?: 'default' | 'sage'
}) {
  return (
    <span
      className={`glass-word ${variant === 'sage' ? 'glass-word--sage' : ''} ${className} select-none`}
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
