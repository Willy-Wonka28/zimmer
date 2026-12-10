/**
 * Canonical chart parameter schemas.
 *
 * ONE definition used by: the website's tool-calling layer, the hosted MCP
 * server, and the request validator. Never duplicate these shapes elsewhere.
 * Parameters are always structured objects — never free-form query strings.
 */

export const CHART_TYPES = ['bar_race', 'bubble', 'line', 'candlestick']

const isString = (v) => typeof v === 'string' && v.trim().length > 0
const isInt = (v) => Number.isInteger(v)
const inRange = (v, lo, hi) => isInt(v) && v >= lo && v <= hi

/** Schema descriptions + validators per chart type. */
export const CHART_PARAM_SCHEMAS = {
  bar_race: {
    description:
      'Animated horizontal bar-chart race of up to 10 coins (explicit coins list OR a CoinGecko category like "meme-token").',
    fields: {
      coins: { type: 'string[]', min: 2, max: 10, required: false },
      category: { type: 'string', required: false },
      limit: { type: 'integer', min: 2, max: 10, required: false },
      days: { type: 'integer', min: 7, max: 365, required: true },
      metric: { type: 'string', enum: ['market_cap'], required: true },
    },
    validate(p) {
      const errors = []
      const hasCoins = p.coins !== undefined
      const hasCat = p.category !== undefined
      if (!hasCoins && !hasCat) {
        errors.push('coins (2–10) or category is required')
      }
      if (hasCoins) {
        if (!Array.isArray(p.coins) || p.coins.length < 2 || p.coins.length > 10) {
          errors.push('coins must be an array of 2–10 coin ids')
        } else if (!p.coins.every(isString)) {
          errors.push('coins entries must be non-empty strings')
        }
      }
      if (hasCat && !isString(p.category)) {
        errors.push('category must be a non-empty string')
      }
      if (p.limit !== undefined && !inRange(p.limit, 2, 10)) {
        errors.push('limit must be an integer 2–10')
      }
      if (!inRange(p.days, 7, 365)) errors.push('days must be an integer 7–365')
      if (p.metric !== 'market_cap') errors.push("metric must be 'market_cap'")
      return errors
    },
  },

  bubble: {
    description:
      'Bubble clusters showing the current state of Solana coins over a 7-day window.',
    fields: {
      coins: { type: 'string[]', min: 2, max: 30, required: true },
      window: { type: 'string', enum: ['7d'], required: true },
      metric: { type: 'string', enum: ['market_cap', 'volume'], required: false },
    },
    validate(p) {
      const errors = []
      if (!Array.isArray(p.coins) || p.coins.length < 2 || p.coins.length > 30) {
        errors.push('coins must be an array of 2–30 coin ids')
      } else if (!p.coins.every(isString)) {
        errors.push('coins entries must be non-empty strings')
      }
      if (p.window !== '7d') errors.push("window must be '7d'")
      if (p.metric !== undefined && !['market_cap', 'volume'].includes(p.metric)) {
        errors.push("metric must be 'market_cap' or 'volume'")
      }
      return errors
    },
  },

  line: {
    description:
      'Dynamic line chart of coin price, ecosystem market cap/volume, pool liquidity, or token holder history.',
    fields: {
      metric: {
        type: 'string',
        enum: [
          'solana_market_cap',
          'solana_dex_volume',
          'coin_market_cap',
          'coin_volume',
          'coin_price',
          'pool_liquidity',
          'holder_history',
        ],
        required: true,
      },
      days: { type: 'integer', min: 7, max: 365, required: true },
      coinId: { type: 'string', required: false },
      network: { type: 'string', required: false },
      tokenAddress: { type: 'string', required: false },
      poolAddress: { type: 'string', required: false },
    },
    validate(p) {
      const errors = []
      const allowed = [
        'solana_market_cap',
        'solana_dex_volume',
        'coin_market_cap',
        'coin_volume',
        'coin_price',
        'pool_liquidity',
        'holder_history',
      ]
      if (!allowed.includes(p.metric)) {
        errors.push(`metric must be one of ${allowed.join(', ')}`)
      }
      if (!inRange(p.days, 7, 365)) errors.push('days must be an integer 7–365')
      if (p.coinId !== undefined && !isString(p.coinId)) errors.push('coinId must be a non-empty string')
      if (p.network !== undefined && !isString(p.network)) errors.push('network must be a non-empty string')
      if (p.tokenAddress !== undefined && !isString(p.tokenAddress)) errors.push('tokenAddress must be a non-empty string')
      if (p.poolAddress !== undefined && !isString(p.poolAddress)) errors.push('poolAddress must be a non-empty string')
      return errors
    },
  },

  candlestick: {
    description:
      'Candlestick chart of a pool OHLCV (GeckoTerminal) or coin OHLCV (CoinGecko).',
    fields: {
      poolAddress: { type: 'string', required: false },
      coinId: { type: 'string', required: false },
      network: { type: 'string', required: false },
      timeframe: { type: 'string', enum: ['1h', '4h', '1d'], required: true },
      limit: { type: 'integer', min: 10, max: 500, required: true },
    },
    validate(p) {
      const errors = []
      if (p.poolAddress !== undefined && !isString(p.poolAddress)) {
        errors.push('poolAddress must be a non-empty string')
      }
      if (p.coinId !== undefined && !isString(p.coinId)) {
        errors.push('coinId must be a non-empty string')
      }
      if (!isString(p.poolAddress) && !isString(p.coinId)) {
        errors.push('poolAddress or coinId is required')
      }
      if (p.network !== undefined && !isString(p.network)) {
        errors.push('network must be a non-empty string')
      }
      if (!['1h', '4h', '1d'].includes(p.timeframe)) {
        errors.push("timeframe must be '1h', '4h' or '1d'")
      }
      if (!inRange(p.limit, 10, 500)) errors.push('limit must be an integer 10–500')
      return errors
    },
  },
}

/** Validate a `{ chart_type, params }` payload. Returns `{ ok, errors }`. */
export function validateChartRequest(chartType, params) {
  if (!CHART_TYPES.includes(chartType)) {
    return { ok: false, errors: [`unknown chart_type: ${String(chartType)}`] }
  }
  if (params === null || typeof params !== 'object' || Array.isArray(params)) {
    return { ok: false, errors: ['params must be an object'] }
  }
  const schema = CHART_PARAM_SCHEMAS[chartType]
  const errors = schema.validate(params)
  const known = new Set(Object.keys(schema.fields))
  for (const key of Object.keys(params)) {
    if (!known.has(key)) errors.push(`unexpected param: ${key}`)
  }
  return { ok: errors.length === 0, errors }
}

/** JSON-Schema fragment for the canonical `params` object (used by tool defs). */
export function chartParamsJsonSchema() {
  return {
    type: 'object',
    description: 'Chart-type-specific parameters. Validated against CHART_PARAM_SCHEMAS.',
    properties: {
      coins: { type: 'array', items: { type: 'string' }, maxItems: 10 },
      category: { type: 'string' },
      days: { type: 'integer', minimum: 7, maximum: 365 },
      metric: {
        type: 'string',
        enum: [
          'market_cap',
          'volume',
          'solana_market_cap',
          'solana_dex_volume',
          'coin_market_cap',
          'coin_volume',
          'coin_price',
          'pool_liquidity',
          'holder_history',
        ],
      },
      window: { type: 'string', enum: ['7d'] },
      coinId: { type: 'string' },
      network: { type: 'string' },
      tokenAddress: { type: 'string' },
      poolAddress: { type: 'string' },
      timeframe: { type: 'string', enum: ['1h', '4h', '1d'] },
      limit: { type: 'integer', minimum: 10, maximum: 500 },
    },
    additionalProperties: false,
  }
}
