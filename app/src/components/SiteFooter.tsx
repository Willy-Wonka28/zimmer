import React from 'react'

/** Full-width "Zimmer" footer, fading into the page (per the footer reference). */
export function SiteFooter({ onPricing, onGetStarted }: { onPricing?: () => void; onGetStarted?: () => void }) {
  return (
    <footer className="mt-32 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 pt-8 text-[13px] text-faint sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <span>Data from CoinGecko and GeckoTerminal. Not financial advice.</span>
        <div className="flex gap-6">
          <button onClick={onPricing} className="transition-colors duration-200 ease-in-out hover:text-ink">
            Pricing
          </button>
          <button onClick={onGetStarted} className="transition-colors duration-200 ease-in-out hover:text-ink">
            Get Started
          </button>
        </div>
      </div>
      <div className="overflow-hidden px-3 pt-6 sm:px-6" aria-hidden>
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
