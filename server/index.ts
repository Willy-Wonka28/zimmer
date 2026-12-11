import { createApp } from './http.ts'
import { loadConfig, hasRealKey } from './config.ts'
import { log, mask } from './logger.ts'

const config = loadConfig()
// Local dev/server runs persist by default; Railway overrides this with /data.
if (!config.dataDir) config.dataDir = 'data'
const { server } = createApp({ config })

server.listen(config.port, () => {
  const mode = hasRealKey(config.coingeckoApiKey) ? 'coingecko-mcp-live' : 'coingecko-mcp-public'
  const realKeys = (config.openrouterApiKeys ?? [config.openrouterApiKey]).filter(hasRealKey)
  // There is no heuristic interpreter: without a planning model the pipeline
  // fails closed rather than guessing chart intent from the prompt.
  const llmMode = realKeys.length === 0 ? 'unavailable' : 'openrouter'
  log.info('server.start', {
    port: config.port,
    dataMode: mode,
    llm: llmMode,
    model: config.openrouterModel,
    openrouterKeys: realKeys.length,
    mcp: `/mcp`,
    dataDir: config.dataDir || null,
    paymentConfigured: Boolean(config.paymentWalletAddress),
  })
})
