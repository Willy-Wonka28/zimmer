import React from 'react'

/**
 * The hero's one-off "animated" word: solid pink, italic, tilted upward and
 * written on once (no loop) at roughly the pace of the live highlight sweep.
 *
 * Real text in a chalky display face (Fredericka the Great) — no SVG image or
 * filter — so it flows inline with the rest of the headline and scales with it.
 */
export function ChalkWord({ word = 'animated' }: { word?: string }) {
  return (
    <span className="chalk-word" aria-label={word}>
      <span className="chalk-ink" aria-hidden>
        {word}
      </span>
    </span>
  )
}
