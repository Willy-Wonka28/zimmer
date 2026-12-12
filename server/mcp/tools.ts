/**
 * The single source of truth for Zimmer's tool-calling schema.
 *
 * The hosted MCP server exposes these definitions. The website planner uses
 * its own decision envelope and imports the same chart parameter schema
 * from chart-schema.ts; both routes share execution validation.
 */
import { CHART_TYPES, chartParamsJsonSchema } from './chart-schema.ts'

const COIN_IDS =
  'Coin/network ids as accepted by CoinGecko (e.g. "solana", "jupiter-exchange-solana", "dogwifcoin").'

/** Canonical tool definitions (JSON-Schema function-calling format). */
export function zimmerToolDefinitions() {
  return [
    {
      name: 'generate_chart',
      description:
        'Generate one animated, embeddable crypto chart from CoinGecko / GeckoTerminal data. ' +
        'Only call when the request is answerable from those data sources.',
      inputSchema: {
        type: 'object',
        properties: {
          chart_type: {
            type: 'string',
            enum: [...CHART_TYPES],
            description:
              'bar_race = historical multi-coin race; bubble = current coin snapshot with price change; line = single or multi-asset historical metric; candlestick = coin OHLC or explicit pool OHLCV.',
          },
          params: chartParamsJsonSchema(),
          title: { type: 'string', description: 'Optional human-readable chart title.' },
        },
        required: ['chart_type', 'params'],
        additionalProperties: false,
      },
    },
    {
      name: 'decline_request',
      description:
        'Return a normal chat message when the request cannot be answered from CoinGecko/GeckoTerminal ' +
        'data. Provide a better-framed suggestion grounded in the available data when possible.',
      inputSchema: {
        type: 'object',
        properties: {
          reason: { type: 'string' },
          suggestion: { type: 'string', description: COIN_IDS },
        },
        required: ['reason'],
        additionalProperties: false,
      },
    },
  ]
}

/** Tool name list used by the planner and MCP surfaces. */
export function zimmerToolNames() {
  return zimmerToolDefinitions().map((t) => t.name)
}
