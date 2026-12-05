import React from 'react'

/** Per-character wordmark. On hover each character gets a moving gradient border strip. */
export function Wordmark({ className = '', text = 'Zimmer' }: { className?: string; text?: string }) {
  return (
    <span className={`wordmark ${className}`} aria-label={text} role="img">
      {[...text].map((ch, i) => (
        <span
          key={`${ch}-${i}`}
          className="wordmark-char"
          aria-hidden
          style={
            {
              // Every character moves its strip differently.
              '--char-delay': `${(i * 0.13) % 0.9}s`,
              '--char-dur': `${2.1 + (i % 4) * 0.35}s`,
            } as React.CSSProperties
          }
        >
          {ch}
        </span>
      ))}
    </span>
  )
}
