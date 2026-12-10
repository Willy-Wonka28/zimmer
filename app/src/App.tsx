import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

import Landing from './pages/Landing'
import Chat from './pages/Chat'
import Pricing from './pages/Pricing'
import { useWallet } from './wallet'

type Screen = 'landing' | 'chat' | 'pricing'

const SCREENS: Screen[] = ['landing', 'chat', 'pricing']

function screenFromHash(): Screen {
  if (typeof window === 'undefined') return 'landing'
  const raw = window.location.hash.replace(/^#\/?/, '')
  return (SCREENS as string[]).includes(raw) ? (raw as Screen) : 'landing'
}

export default function App() {
  const reduce = useReducedMotion()
  const wallet = useWallet()
  const [screen, setScreen] = useState<Screen>(screenFromHash)
  const [prompt, setPrompt] = useState<string | undefined>(undefined)
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }, [screen])

  // Keep the URL hash in sync so screens are deep-linkable and Back works.
  useEffect(() => {
    const onHash = () => setScreen(screenFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (s: Screen) => {
    setScreen(s)
    if (typeof window !== 'undefined' && screenFromHash() !== s) {
      window.history.pushState(null, '', `#${s}`)
    }
  }

  const toChat = (p?: string) => {
    setPrompt(p)
    setFresh(true)
    go('chat')
  }

  return (
    <div className="min-h-screen bg-bg">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={screen}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: screen === 'chat' ? 14 : 0, scale: screen === 'chat' ? 0.99 : 1 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: screen === 'landing' ? -8 : 0 }}
          transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
        >
          {screen === 'chat' ? (
            <Chat
              state={fresh ? 'empty' : 'conversation'}
              initialPrompt={prompt}
              wallet={wallet}
              onHome={() => go('landing')}
              onPricing={() => go('pricing')}
            />
          ) : screen === 'pricing' ? (
            <Pricing
              onHome={() => go('landing')}
              onGetStarted={() => toChat()}
              onPurchased={() => toChat()}
              wallet={wallet}
              walletError={wallet.error}
            />
          ) : (
            <Landing onHome={() => go('landing')} onGetStarted={toChat} onPricing={() => go('pricing')} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
