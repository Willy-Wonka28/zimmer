import React from 'react'

/**
 * The hero's one-off "animated" word: chalky, italic, tilted upward and written
 * on once (no loop) at roughly the same pace as the live highlighter sweep.
 *
 * The turbulence filter roughens the glyph edges so the gradient reads like
 * chalk/pigment rather than flat vector text.
 */
export function ChalkWord({ word = 'animated' }: { word?: string }) {
  return (
    <span className="chalk-word" aria-label={word}>
      <svg className="chalk-filter" aria-hidden="true" focusable="false">
        <defs>
          <filter id="chalk-rough" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.4" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <span className="chalk-ink" aria-hidden>
        {word}
      </span>
    </span>
  )
}
