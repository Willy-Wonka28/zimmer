/**
 * Environment configuration. Real keys live only in `.env` (never committed).
 */
export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT || 8787),
    coingeckoApiKey: env.COINGECKO_API_KEY || '',
    coingeckoMcpUrl: env.COINGECKO_MCP_URL || 'https://mcp.pro-api.coingecko.com/mcp',
    openrouterApiKey: env.OPENROUTER_API_KEY || '',
    openrouterModel: env.OPENROUTER_MODEL || 'nvidia/nemotron-3.5-lightning:free',
    publicBaseUrl: env.PUBLIC_BASE_URL || `http://localhost:${Number(env.PORT || 8787)}`,
    solanaRpcUrl: env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    paymentWalletAddress: env.PAYMENT_WALLET_ADDRESS || env.SOLANA_TREASURY_ADDRESS || '',
    paymentPriceLamports: Number(env.PAYMENT_PRICE_LAMPORTS || 10_000_000),
  }
}

/** True only for a plausible filled-in key (not a placeholder). */
export function hasRealKey(value) {
  return typeof value === 'string' && value.length > 0 && !/^your[_-]/i.test(value)
}
