import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

import Landing from './pages/Landing'
import Chat from './pages/Chat'
import Pricing from './pages/Pricing'
import { useWallet } from './wallet'

type Screen = 'landing' | 'chat' | 'pricing'

export default function App() {
  const reduce = useReducedMotion()
  const wallet = useWallet()
  const [screen, setScreen] = useState<Screen>('landing')
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [prompt, setPrompt] = useState<string | undefined>(undefined)
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }, [screen])

  const go = (s: Screen) => setScreen(s)
  const toChat = (p?: string) => {
    setPrompt(p)
    setFresh(true)
    go('chat')
  }
  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))

  return (
    <div className={`${theme === 'dark' ? 'dark' : 'light'} min-h-screen bg-bg`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={screen}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: screen === 'chat' ? 12 : 0, scale: screen === 'chat' ? 0.99 : 1 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: screen === 'landing' ? -8 : 0 }}
          transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
        >
          {screen === 'chat' ? (
            <Chat
              theme={theme}
              state={fresh ? 'empty' : 'conversation'}
              initialPrompt={prompt}
              wallet={wallet}
              onHome={() => go('landing')}
              onPricing={() => go('pricing')}
              onToggleTheme={toggleTheme}
            />
          ) : screen === 'pricing' ? (
            <Pricing
              theme={theme}
              onHome={() => go('landing')}
              onGetStarted={() => toChat()}
              onConnectWallet={() => void wallet.connect()}
              onToggleTheme={toggleTheme}
            />
          ) : (
            <Landing
              onHome={() => go('landing')}
              onGetStarted={toChat}
              onPricing={() => go('pricing')}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
