import React, { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

/** The eight sans faces the hero cycles through, in order. */
const MORPHS = [
  'sans',
  'manrope',
  'grotesk',
  'jakarta',
  'dmsans',
  'instrument',
  'onest',
  'bricolage',
] as const

const INTERVAL_MS = 1000

/**
 * One word, eight typefaces. Only a single span is mounted at a time, so the
 * glyphs can never ghost or overlap; each change replays that face's entrance.
 */
export function MorphWord({ word = 'animated' }: { word?: string }) {
  const reduce = useReducedMotion()
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (reduce) return
    const id = window.setInterval(() => setIndex((n) => (n + 1) % MORPHS.length), INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [reduce])

  const face = reduce ? MORPHS[0] : MORPHS[index]

  return (
    <span className="word-morph" aria-label={word}>
      <span key={face} className={`morph-word morph-${face}`} aria-hidden>
        {word}
      </span>
    </span>
  )
}
