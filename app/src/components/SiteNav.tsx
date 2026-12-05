import React from 'react'

import { Wordmark } from './Wordmark'

type Props = {
  current: 'home' | 'pricing'
  onHome?: () => void
  onPricing?: () => void
  onGetStarted?: () => void
}

export function SiteNav({ current, onHome, onPricing, onGetStarted }: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-6xl items-center gap-8 px-5 sm:px-8">
        <button onClick={onHome} aria-label="Zimmer home" className="-mb-1 leading-none">
          <Wordmark className="text-[40px] sm:text-[44px]" />
        </button>
        <nav className="hidden items-center gap-6 text-[14px] sm:flex">
          <button
            onClick={onPricing}
            className={`transition-colors duration-200 ease-in-out hover:text-ink ${current === 'pricing' ? 'font-medium text-ink' : 'text-muted'}`}
          >
            Pricing
          </button>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={onPricing} className="btn btn-secondary h-9 px-3.5 text-[13px] sm:hidden">
            Pricing
          </button>
          <button onClick={onGetStarted} className="btn btn-primary h-9 px-4 text-[13px]">
            Get Started
          </button>
        </div>
      </div>
    </header>
  )
}
