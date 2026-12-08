import React from 'react'

import { Wordmark } from './Wordmark'

type Props = {
  current?: 'home' | 'pricing'
  onHome?: () => void
  onPricing?: () => void
  onGetStarted?: () => void
}

export function SiteNav({ onHome, onGetStarted }: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:h-[72px] sm:gap-8 sm:px-8">
        <button onClick={onHome} aria-label="Zimmer home" className="-mb-1 leading-none">
          <Wordmark variant="sage" className="text-[34px] sm:text-[44px]" />
        </button>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={onGetStarted} className="btn btn-primary h-9 px-3 text-[12.5px] sm:px-4 sm:text-[13px]">
            Get Started
          </button>
        </div>
      </div>
    </header>
  )
}
