/**
 * The single source of truth for Zimmer's tool-calling schema.
 *
 * Both front doors consume THIS module:
 *   - the website chat API passes `zimmerToolDefinitions()` to its LLM
 *   - the hosted MCP server exposes the same definitions verbatim
 *
 * There is deliberately no second schema anywhere. `tests/mcp-parity.test.ts`
 * asserts the MCP server's `tools/list` equals the website's schema.
 */
import { CHART_TYPES, chartParamsJsonSchema } from './chart-schema.ts'

const COIN_IDS =
  'Solana coin/network ids as accepted by CoinGecko (e.g. "solana", "jupiter-exchange-solana", "dogwifcoin").'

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
              'bar_race = Solana memecoin market-cap history; bubble = current Solana coin state over 7d; ' +
              'line = a Solana ecosystem metric over time; candlestick = GeckoTerminal pool OHLCV.',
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

/** Tool name list used by the intent gate. */
export function zimmerToolNames() {
  return zimmerToolDefinitions().map((t) => t.name)
}
