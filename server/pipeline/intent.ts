/**
 * Intent gate: is this prompt answerable with an available CoinGecko MCP tool?
 *
 * The LLM only *chooses*; it never constructs a data query. Its output is
 * validated against the cached CoinGecko MCP tool list (static discovery).
 */
import { COINGECKO_MCP_TOOLS, coingeckoMcpToolNames } from '../mcp/coingecko-tools.ts'

/** Answerable when it maps to a data/chart family the tools actually expose. */
const ANSWERABLE = [
  /\b(price|market\s*cap|marketcap|volume|ohlc|ohlcv|candle|tvl|dominance|liquidity|reserve|holder|holders)\b/i,
  /\b(chart|graph|plot|compare|trend|history|historical)\b/i,
  /\b(bar\s*race|bubble|line|candlestick|pool|pools|on-?chain)\b/i,
  /\b(sol|solana|btc|bitcoin|eth|ethereum|wif|jup|jto|usdc|raydium|meteora|jupiter|popcat)\b/i,
]

const UNANSWERABLE = [
  /\b(poem|haiku|story|joke|recipe|essay|song|code)\b/i,
  /\b(predict|forecast|will .* (hit|reach|moon)|should i (buy|sell)|financial advice)\b/i,
  /\b(send|transfer|swap|buy|sell|airdrop|private key|seed phrase)\b/i,
  /\b(sql|database|query the db)\b/i,
]

/**
 * Deterministic fallback classifier. A real deployment swaps this for an LLM
 * call; the gate contract is identical either way.
 */
export function heuristicClassifier(prompt) {
  const p = String(prompt ?? '')
  if (UNANSWERABLE.some((rx) => rx.test(p))) {
    return { answerable: false, tool: null, reason: 'outside CoinGecko/GeckoTerminal data' }
  }
  if (ANSWERABLE.some((rx) => rx.test(p))) {
    return {
      answerable: true,
      tool: 'get_coin_market_chart',
      reason: 'maps to CoinGecko market data',
    }
  }
  return { answerable: false, tool: null, reason: 'no available tool can answer this' }
}

const SUGGESTIONS = [
  'Try a Solana token price or market-cap chart, e.g. "SOL market cap, last 90 days".',
  'Zimmer can chart GeckoTerminal pool OHLCV â€” name a Solana pool, e.g. "SOL/USDC candles, 1h".',
  'Ask for a Solana ecosystem metric over time, e.g. "Solana DEX volume this month".',
]

/**
 * @param {string} prompt
 * @param {{ classify?: (p:string, tools:string[])=>object, tools?: {name:string}[] }} [opts]
 */
export async function classifyIntent(
  prompt: string,
  opts: { classify?: (p: string, tools: string[]) => any; tools?: { name: string }[] } = {},
) {
  const tools = opts.tools ?? COINGECKO_MCP_TOOLS
  const toolNames = tools.map((t) => t.name)
  const classify = opts.classify ?? heuristicClassifier
  let raw
  try {
    // The classifier may be an async LLM call.
    raw = (await classify(prompt, toolNames)) ?? {}
  } catch {
    raw = heuristicClassifier(prompt)
  }

  // Gate on the real tool list: a hallucinated tool is not answerable.
  const toolOk = raw.answerable === true && raw.tool != null && toolNames.includes(raw.tool)

  if (!toolOk) {
    return {
      answerable: false,
      branch: 'decline',
      tool: null,
      reason: raw.reason ?? 'no available tool can answer this',
      suggestion: suggestionFor(prompt),
    }
  }

  return {
    answerable: true,
    branch: 'answer',
    tool: raw.tool,
    reason: raw.reason ?? 'answerable from CoinGecko MCP data',
  }
}

function suggestionFor(prompt) {
  const p = String(prompt ?? '')
  const idx = [...p].reduce((a, c) => (a + c.charCodeAt(0)) % SUGGESTIONS.length, 0)
  return SUGGESTIONS[idx]
}

export { coingeckoMcpToolNames }
