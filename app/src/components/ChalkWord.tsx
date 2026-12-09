import React from 'react'

/**
 * The hero's "animated" word: solid pink, italic, tilted slightly, and waving
 * like a flag forever.
 *
 * The word is split into per-letter spans. A negative animation delay per
 * letter turns the same keyframes into a travelling wave. A hidden sizer sits
 * in the same grid cell as the animated copy, so the layout width is fixed to
 * the still word and the headline never reflows while it waves.
 */
export function ChalkWord({ word = 'animated' }: { word?: string }) {
  const letters = Array.from(word)

  return (
    <span className="chalk-word" aria-label={word}>
      <span className="chalk-sizer" aria-hidden>
        {word}
      </span>
      <span className="chalk-ink" aria-hidden>
        {letters.map((letter, index) => (
          <span key={`${letter}-${index}`} className="chalk-char" style={{ '--i': index } as React.CSSProperties}>
            {letter}
          </span>
        ))}
      </span>
    </span>
  )
}
