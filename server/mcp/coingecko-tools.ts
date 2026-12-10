/**
 * Zimmer's logical data tools.
 *
 * These are NOT CoinGecko's wire tools. The hosted MCP exposes exactly two
 * tools, `execute` and `search_docs` (confirmed against
 * https://mcp.api.coingecko.com/mcp), and `execute` runs code against the
 * CoinGecko TypeScript SDK. `client.ts` translates each name below into a
 * deterministic SDK snippet (`codeForTool`), so this list must stay in sync
 * with the `switch` there and with the pipeline's `toolForChart`.
 *
 * Parameter names are camelCase because they are read directly by
 * `codeForTool` / `normalizeExecute`. The intent gate only uses the names.
 */
export const COINGECKO_MCP_TOOLS = [
  {
    name: 'get_coin_market_chart',
    description: 'Historical price, market-cap or 24h-volume series for one coin id.',
    inputSchema: {
      type: 'object',
      properties: {
        coinId: { type: 'string', description: 'CoinGecko coin id, e.g. "solana".' },
        days: { type: 'integer', description: 'Window length in days.' },
        metric: {
          type: 'string',
          enum: ['solana_market_cap', 'solana_dex_volume', 'coin_market_cap', 'coin_volume', 'coin_price'],
          description: 'Which series to return.',
        },
      },
      required: ['coinId', 'days'],
    },
  },
  {
    name: 'get_coins_market_chart',
    description: 'Market-cap history for up to 10 coins, or for a category ranking.',
    inputSchema: {
      type: 'object',
      properties: {
        coins: { type: 'array', items: { type: 'string' }, description: 'Coin ids (max 10).' },
        category: { type: 'string', description: 'CoinGecko category, e.g. "meme-token".' },
        limit: { type: 'integer', description: 'Max series (2-10).' },
        days: { type: 'integer', description: 'Window length in days.' },
      },
      required: ['days'],
    },
  },
  {
    name: 'get_coin_ohlc',
    description: 'CoinGecko OHLC candles for a coin id.',
    inputSchema: {
      type: 'object',
      properties: {
        coinId: { type: 'string' },
        limit: { type: 'integer', description: 'Number of candles to keep.' },
        timeframe: { type: 'string', description: 'Display timeframe, e.g. "1h", "4h", "1d".' },
      },
      required: ['coinId'],
    },
  },
  {
    name: 'get_trending_pools',
    description: 'GeckoTerminal trending pools on a network (bubble chart source).',
    inputSchema: {
      type: 'object',
      properties: { network: { type: 'string', description: 'e.g. "solana".' } },
      required: ['network'],
    },
  },
  {
    name: 'get_pool_ohlcv',
    description: 'GeckoTerminal OHLCV candles for a pool address.',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        poolAddress: { type: 'string' },
        timeframe: { type: 'string', enum: ['1h', '4h', '1d'] },
        limit: { type: 'integer' },
      },
      required: ['network', 'poolAddress', 'timeframe'],
    },
  },
  {
    name: 'get_token_holders_chart',
    description: 'GeckoTerminal historical holder-count series for a token (Analyst+ tier).',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        tokenAddress: { type: 'string' },
        days: { type: 'integer', description: 'Window length in days (7, 30, or max).' },
      },
      required: ['network', 'tokenAddress'],
    },
  },
  {
    name: 'get_pool_info',
    description:
      'GeckoTerminal current pool reserve (reserve_in_usd) and recent USD volume. Reserve history is not published, so charts use volume.',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        poolAddress: { type: 'string' },
        days: { type: 'integer' },
      },
      required: ['network', 'poolAddress'],
    },
  },
]

export function coingeckoMcpToolNames() {
  return COINGECKO_MCP_TOOLS.map((t) => t.name)
}
