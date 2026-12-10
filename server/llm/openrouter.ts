/**
 * OpenRouter client for the two LLM jobs:
 *   1. intent gate — choose an available CoinGecko MCP tool or decline
 *   2. caption — phrase an already-computed insight (never source a number)
 *
 * If no key is configured we return an empty client; the pipeline falls back to
 * the deterministic heuristic gate and the computed default caption.
 *
 * Multiple keys ping-pong: when a key answers HTTP 429 (rate limited) we rotate
 * to the next key and retry the same request, then the next, around and around
 * until a key succeeds or every key has been tried for this call.
 */

import { zimmerToolDefinitions } from '../mcp/tools.ts'

const SYSTEM_CLASSIFY = `You are Zimmer's intent gate. Decide whether the user's request can be answered with one of the available CoinGecko / GeckoTerminal data tools.
Output raw JSON ONLY — no markdown, no \`\`\`json fences, no prose: {"answerable": boolean, "tool": string|null, "reason": string}.
- Pick a tool name from the list, exactly as spelled.
- Candles for a named coin -> get_coin_ohlc. Candles for a named pool -> get_pool_ohlcv.
- Market-cap history / bar race -> get_coins_market_chart (up to 10 coins); one coin -> get_coin_market_chart.
- Solana ecosystem volume over time -> get_coin_market_chart with metric "solana_dex_volume".
- Solana movers / bubble clusters -> get_trending_pools.
- Never answer with data tools for poems, opinions, predictions, financial advice, transactions, SQL, or anything outside market/on-chain data.`

const SYSTEM_CAPTION = `You are Zimmer's chart caption writer. You are given a handful of already-computed numbers. Write ONE short sentence (max 22 words) that explains what they mean. Use only the numbers provided. Never invent or recalculate a number. No financial advice.`

const SYSTEM_PLAN = `You are Zimmer's chart planner. Translate the user's request into one structured CoinGecko / GeckoTerminal chart call, OR decline concisely if it cannot be charted.
Output raw JSON ONLY — no markdown, no \`\`\`json fences, no extra text:
- To chart: {"action": "generate_chart", "chart_type": "bar_race"|"bubble"|"line"|"candlestick", "params": {...}, "title": string}
- To decline: {"action": "decline_request", "reason": string, "suggestion": string}
Rules:
- Max 10 tokens/coins per chart. If the user asks for more than 10 (e.g. top 15 or top 20), decline_request concisely and suggest top 10.
- For "top N memecoins" / category rankings, use chart_type="bar_race" with {"category": "meme-token", "limit": N, "days": 90, "metric": "market_cap"} (N <= 10).
- Use CoinGecko categories like "meme-token", "solana-meme-coins", "layer-1", "decentralized-finance-defi", "artificial-intelligence" when appropriate.
- Keep decline reasons and suggestions brief (1-2 short sentences).`

/** Strip markdown code fences / prose if a model ignores response_format. */
function parseJson(raw: string) {
  const trimmed = String(raw ?? '').trim()
  const unfenced = trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  try {
    return JSON.parse(unfenced)
  } catch {
    const start = unfenced.indexOf('{')
    const end = unfenced.lastIndexOf('}')
    if (start >= 0 && end > start) return JSON.parse(unfenced.slice(start, end + 1))
    throw new Error('OpenRouter returned invalid JSON')
  }
}

/** Normalise the many ways keys can arrive into one clean, ordered list. */
function normalizeKeys({ apiKey, apiKeys }: { apiKey?: string; apiKeys?: string[] }) {
  const source = Array.isArray(apiKeys) && apiKeys.length ? apiKeys : [apiKey]
  return source
    .flatMap((value) => (typeof value === 'string' ? value.split(/[\s,]+/) : []))
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value, index, all) => all.indexOf(value) === index)
}

export function createLlm({
  apiKey,
  apiKeys,
  model,
  fallbackModel = 'openrouter/free',
  fetchImpl = fetch,
  baseUrl = 'https://openrouter.ai/api/v1',
}: {
  apiKey?: string
  apiKeys?: string[]
  model?: string
  fallbackModel?: string
  fetchImpl?: typeof fetch
  baseUrl?: string
} = {}) {
  const keys = normalizeKeys({ apiKey, apiKeys })
  if (keys.length === 0) {
    return { enabled: false, keyCount: 0, classify: undefined, phrase: undefined, plan: undefined }
  }

  // Shared round-robin cursor: a 429 advances it so the next call (and the
  // retry of this one) starts on a fresh key.
  let cursor = 0

  async function request(currentModel, messages, { json = false, maxTokens = 200 } = {}) {
    let lastError: any = null

    for (let attempt = 0; attempt < keys.length; attempt++) {
      const key = keys[cursor]
      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${key}`,
          'HTTP-Referer': 'https://zimmer.chat',
          'X-Title': 'Zimmer',
        },
        body: JSON.stringify({
          model: currentModel,
          messages,
          temperature: 0.2,
          max_tokens: maxTokens,
          ...(json ? { response_format: { type: 'json_object' } } : {}),
        }),
      })

      if (res.status === 429) {
        lastError = new Error(`OpenRouter HTTP 429 (key ${cursor + 1}/${keys.length})`)
        lastError.status = 429
        // Ping-pong to the next key and try again.
        cursor = (cursor + 1) % keys.length
        continue
      }

      if (!res.ok) {
        const err: any = new Error(`OpenRouter HTTP ${res.status}`)
        err.status = res.status
        throw err
      }

      const data: any = await res.json()
      const content = data?.choices?.[0]?.message?.content
      if (typeof content !== 'string') throw new Error('OpenRouter returned no content')
      return content.trim()
    }

    // Every key was rate limited for this request.
    throw lastError ?? new Error('OpenRouter HTTP 429')
  }

  async function chat(messages, opts = {}) {
    try {
      return await request(model, messages, opts)
    } catch (err) {
      // A model can be renamed/retired. Fall back to OpenRouter's free router
      // once. 429s are already handled by key rotation above.
      if (fallbackModel && fallbackModel !== model && [400, 404].includes(err?.status)) {
        return request(fallbackModel, messages, opts)
      }
      throw err
    }
  }

  return {
    enabled: true,
    keyCount: keys.length,
    model,
    async classify(prompt: string, toolNames: string[]) {
      const raw = await chat(
        [
          { role: 'system', content: SYSTEM_CLASSIFY },
          { role: 'user', content: `Available tools: ${toolNames.join(', ')}\n\nRequest: ${prompt}` },
        ],
        { json: true, maxTokens: 160 },
      )
      const parsed = parseJson(raw)
      return {
        answerable: parsed.answerable === true,
        tool: typeof parsed.tool === 'string' ? parsed.tool : null,
        reason: typeof parsed.reason === 'string' ? parsed.reason : '',
      }
    },
    async phrase(computedPrompt: string) {
      return chat(
        [
          { role: 'system', content: SYSTEM_CAPTION },
          { role: 'user', content: computedPrompt },
        ],
        { maxTokens: 80 },
      )
    },
    async plan(prompt: string) {
      const schemaSummary = JSON.stringify(zimmerToolDefinitions())
      const raw = await chat(
        [
          { role: 'system', content: `${SYSTEM_PLAN}\n\nTool schemas:\n${schemaSummary}` },
          { role: 'user', content: prompt },
        ],
        { json: true, maxTokens: 280 },
      )
      const parsed = parseJson(raw)
      if (parsed?.action === 'decline_request') {
        return {
          action: 'decline_request' as const,
          reason: typeof parsed.reason === 'string' ? parsed.reason : "I can't chart that from CoinGecko/GeckoTerminal data.",
          suggestion: typeof parsed.suggestion === 'string' ? parsed.suggestion : undefined,
        }
      }
      if (parsed?.action === 'generate_chart' && typeof parsed.chart_type === 'string' && parsed.params) {
        return {
          action: 'generate_chart' as const,
          chartType: parsed.chart_type,
          params: parsed.params,
          title: typeof parsed.title === 'string' ? parsed.title : undefined,
        }
      }
      return null
    },
  }
}
