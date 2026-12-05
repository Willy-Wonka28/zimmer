import { createApp } from './http.mjs'
import { loadConfig, hasRealKey } from './config.mjs'

const config = loadConfig()
const { server } = createApp({ config })

server.listen(config.port, () => {
  const mode = hasRealKey(config.coingeckoApiKey) ? 'CoinGecko MCP (live key)' : 'demo data (no key set)'
  const llm = hasRealKey(config.openrouterApiKey) ? `OpenRouter (${config.openrouterModel})` : 'heuristic fallback'
  console.log(`Zimmer server  -> http://localhost:${config.port}`)
  console.log(`  data:  ${mode}`)
  console.log(`  llm:   ${llm}`)
  console.log(`  mcp:   POST http://localhost:${config.port}/mcp`)
})
