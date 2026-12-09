/**
 * Static snapshot of the CoinGecko hosted MCP tool list (Analyst plan).
 *
 * Static discovery only: at boot we fetch `tools/list` once and cache it. This
 * module is the offline stub used by tests and as the fallback shape. The intent
 * gate is only allowed to route to a tool that appears here.
 */
export const COINGECKO_MCP_TOOLS = [
  {
    name: 'get_coin_market_chart',
    description: 'Historical price / market-cap / volume series for a coin id.',
    inputSchema: {
      type: 'object',
      properties: {
        coin_id: { type: 'string' },
        vs_currency: { type: 'string' },
        days: { type: 'integer' },
      },
      required: ['coin_id', 'days'],
    },
  },
  {
    name: 'get_coins_markets',
    description: 'Current market snapshot for a list of coins (price, market cap, volume).',
    inputSchema: {
      type: 'object',
      properties: {
        coin_ids: { type: 'array', items: { type: 'string' } },
        vs_currency: { type: 'string' },
      },
      required: ['coin_ids'],
    },
  },
  {
    name: 'get_global_market_data',
    description: 'Global / category-level market data, including Solana ecosystem aggregates.',
    inputSchema: {
      type: 'object',
      properties: { category: { type: 'string' } },
    },
  },
  {
    name: 'get_trending_pools',
    description: 'GeckoTerminal trending pools, filterable by network (e.g. solana).',
    inputSchema: {
      type: 'object',
      properties: { network: { type: 'string' } },
    },
  },
  {
    name: 'get_new_pools',
    description: 'GeckoTerminal newly created pools, filterable by network.',
    inputSchema: {
      type: 'object',
      properties: { network: { type: 'string' } },
    },
  },
  {
    name: 'get_pool_ohlcv',
    description: 'GeckoTerminal OHLCV candles for a pool address.',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        pool_address: { type: 'string' },
        timeframe: { type: 'string' },
        limit: { type: 'integer' },
      },
      required: ['network', 'pool_address', 'timeframe'],
    },
  },
  {
    name: 'get_onchain_token_info',
    description: 'GeckoTerminal on-chain token metadata for a network + token address.',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        token_address: { type: 'string' },
      },
      required: ['network', 'token_address'],
    },
  },
  {
    name: 'get_coin_ohlc',
    description: 'Historical OHLC candles for a coin id from CoinGecko.',
    inputSchema: {
      type: 'object',
      properties: {
        coin_id: { type: 'string' },
        vs_currency: { type: 'string' },
        days: { type: 'integer' },
      },
      required: ['coin_id', 'days'],
    },
  },
  {
    name: 'get_token_holders_chart',
    description: 'Historical on-chain token holder count series (Analyst+ tier).',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        token_address: { type: 'string' },
        timeframe: { type: 'string' },
      },
      required: ['network', 'token_address'],
    },
  },
  {
    name: 'get_pool_info',
    description: 'GeckoTerminal pool liquidity (reserve_in_usd) and recent pool activity.',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string' },
        pool_address: { type: 'string' },
      },
      required: ['network', 'pool_address'],
    },
  },
]

export function coingeckoMcpToolNames() {
  return COINGECKO_MCP_TOOLS.map((t) => t.name)
}
