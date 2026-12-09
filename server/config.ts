/**
 * Environment configuration. Real keys live only in `.env` (never committed).
 */
/** Collect OpenRouter keys from the plural list plus numbered singles. */
function openRouterKeys(env: Record<string, string | undefined>) {
  const values = [
    env.OPENROUTER_API_KEYS,
    env.OPENROUTER_API_KEY_1,
    env.OPENROUTER_API_KEY_2,
    env.OPENROUTER_API_KEY_3,
    env.OPENROUTER_API_KEY,
  ]
  return values
    .flatMap((value) => (typeof value === 'string' ? value.split(/[\s,]+/) : []))
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value, index, all) => all.indexOf(value) === index)
}

export function loadConfig(env = process.env) {
  const keys = openRouterKeys(env)
  return {
    port: Number(env.PORT || 8787),
    coingeckoApiKey: env.COINGECKO_API_KEY || '',
    coingeckoMcpUrl: env.COINGECKO_MCP_URL || 'https://mcp.pro-api.coingecko.com/mcp',
    // The first key stays as `openrouterApiKey` for back-compat; the client
    // ping-pongs across the whole list on 429.
    openrouterApiKey: keys[0] || '',
    openrouterApiKeys: keys,
    openrouterModel: env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-lightning:free',
    publicBaseUrl: env.PUBLIC_BASE_URL || `http://localhost:${Number(env.PORT || 8787)}`,
    solanaRpcUrl: env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    paymentWalletAddress: env.PAYMENT_WALLET_ADDRESS || env.SOLANA_TREASURY_ADDRESS || '',
    // Back-compat: PAYMENT_PRICE_LAMPORTS is the Pro pack price.
    paymentPriceLamports: Number(env.PAYMENT_PRICE_LAMPORTS || env.PRO_PRICE_LAMPORTS || 10_000_000),
    proPriceLamports: Number(env.PRO_PRICE_LAMPORTS || env.PAYMENT_PRICE_LAMPORTS || 10_000_000),
    floPriceLamports: Number(env.FLO_PRICE_LAMPORTS || 50_000_000),
    // Persistent state lives here (Railway volume mount, e.g. /data). Empty = memory only.
    dataDir: env.DATA_DIR || '',
    // Optional explicit ffmpeg binary. Defaults to the bundled @ffmpeg-installer build.
    ffmpegPath: env.FFMPEG_PATH || '',
  }
}

/** True only for a plausible filled-in key (not a placeholder). */
export function hasRealKey(value) {
  return typeof value === 'string' && value.length > 0 && !/^your[_-]/i.test(value)
}
