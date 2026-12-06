import React from 'react'

/** Full-width "Zimmer" footer, fading into the page (per the footer reference). */
export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line sm:mt-32">
      <div className="overflow-hidden px-2 pt-4 sm:px-6 sm:pt-6" aria-hidden>
        <svg viewBox="0 0 1000 250" className="block w-full">
          <defs>
            <linearGradient id="zimmer-footer-fade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--footer-word)" />
              <stop offset="55%" stopColor="var(--footer-word)" stopOpacity="0.75" />
              <stop offset="100%" stopColor="var(--footer-word)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <text
            x="500"
            y="232"
            textAnchor="middle"
            textLength="990"
            lengthAdjust="spacingAndGlyphs"
            fontFamily="'Instrument Serif', Georgia, serif"
            fontSize="318"
            fill="url(#zimmer-footer-fade)"
          >
            Zimmer
          </text>
        </svg>
      </div>
    </footer>
  )
}
