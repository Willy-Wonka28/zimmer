import { createApp } from './http.ts'
import { loadConfig, hasRealKey } from './config.ts'

const config = loadConfig()
// Local dev/server runs persist by default; Railway overrides this with /data.
if (!config.dataDir) config.dataDir = 'data'
const { server } = createApp({ config })

server.listen(config.port, () => {
  const mode = hasRealKey(config.coingeckoApiKey) ? 'CoinGecko MCP (live key)' : 'demo data (no key set)'
  const realKeys = (config.openrouterApiKeys ?? [config.openrouterApiKey]).filter(hasRealKey)
  const llm =
    realKeys.length === 0
      ? 'heuristic fallback'
      : `OpenRouter (${config.openrouterModel}) · ${realKeys.length} key${realKeys.length === 1 ? '' : 's'} ping-pong`
  console.log(`Zimmer server  -> http://localhost:${config.port}`)
  console.log(`  data:  ${mode}`)
  console.log(`  llm:   ${llm}`)
  console.log(`  mcp:   POST http://localhost:${config.port}/mcp`)
  console.log(`  store: ${config.dataDir}`)
})
