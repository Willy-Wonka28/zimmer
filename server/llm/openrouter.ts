/**
 * OpenRouter client for the two LLM jobs:
 *   1. intent gate — choose an available CoinGecko MCP tool or decline
 *   2. caption — phrase an already-computed insight (never source a number)
 *
 * If no key is configured we return an empty client; the pipeline falls back to
 * the deterministic heuristic gate and the computed default caption.
 */

const SYSTEM_CLASSIFY = `You are Zimmer's intent gate. Decide whether the user's request can be answered with one of the available CoinGecko / GeckoTerminal data tools.
Return ONLY JSON: {"answerable": boolean, "tool": string|null, "reason": string}.
- Pick a tool name from the list, exactly as spelled.
- Specialised chart requests (candles/OHLCV/pool) -> get_pool_ohlcv.
- Solana market-cap history / bar race -> get_coin_market_chart.
- Solana ecosystem metric over time -> get_global_market_data.
- Solana movers / bubble clusters -> get_trending_pools.
- Never answer with data tools for poems, opinions, predictions, financial advice, transactions, SQL, or anything outside market/on-chain data.`

const SYSTEM_CAPTION = `You are Zimmer's chart caption writer. You are given a handful of already-computed numbers. Write ONE short sentence (max 22 words) that explains what they mean. Use only the numbers provided. Never invent or recalculate a number. No financial advice.`

/** A user-supplied OpenRouter key. Never persisted or logged. */
export function isPlausibleUserKey(value) {
  if (typeof value !== 'string') return false
  const key = value.trim()
  if (key.length < 20 || key.length > 256) return false
  // Reject keys from other providers early so the error is useful.
  if (/^sk-(ant|proj)-/i.test(key)) return false
  return /^sk-(or-)?[A-Za-z0-9_-]+$/.test(key)
}

/**
 * Ask OpenRouter whether a user key is real. Shape checks cannot tell an
 * OpenRouter key from another provider's key, and a bad key must never grant
 * the BYOK payment bypass. Raw keys are never stored or logged.
 */
export async function verifyUserKey({
  apiKey,
  fetchImpl = fetch,
  baseUrl = 'https://openrouter.ai/api/v1',
}: {
  apiKey: string
  fetchImpl?: typeof fetch
  baseUrl?: string
}) {
  if (!isPlausibleUserKey(apiKey)) {
    return {
      ok: false,
      error: 'That is not a valid OpenRouter key. Paste an OpenRouter key starting with sk-or-.',
    }
  }
  let res: Response
  try {
    res = await fetchImpl(`${baseUrl}/key`, {
      method: 'GET',
      headers: { authorization: `Bearer ${apiKey.trim()}` },
    })
  } catch {
    return { ok: false, error: 'OpenRouter could not be reached to verify that key. Try again.' }
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: 'OpenRouter rejected that key. Use an OpenRouter key, not a key from another provider.' }
  }
  if (!res.ok) {
    return { ok: false, error: `OpenRouter could not verify that key (HTTP ${res.status}).` }
  }
  return { ok: true }
}

export function createLlm({
  apiKey,
  model,
  fallbackModel = 'openrouter/free',
  fetchImpl = fetch,
  baseUrl = 'https://openrouter.ai/api/v1',
}) {
  if (!apiKey) {
    return { enabled: false, classify: undefined, phrase: undefined }
  }

  async function request(currentModel, messages, { json = false, maxTokens = 200 } = {}) {
    const res = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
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

  async function chat(messages, opts = {}) {
    try {
      return await request(model, messages, opts)
    } catch (err) {
      // A model can be renamed/retired. Fall back to OpenRouter's free router once.
      if (fallbackModel && fallbackModel !== model && [400, 404, 429].includes(err?.status)) {
        return request(fallbackModel, messages, opts)
      }
      throw err
    }
  }

  return {
    enabled: true,
    model,
    async classify(prompt, toolNames) {
      const raw = await chat(
        [
          { role: 'system', content: SYSTEM_CLASSIFY },
          { role: 'user', content: `Available tools: ${toolNames.join(', ')}\n\nRequest: ${prompt}` },
        ],
        { json: true, maxTokens: 160 },
      )
      const parsed = JSON.parse(raw)
      return {
        answerable: parsed.answerable === true,
        tool: typeof parsed.tool === 'string' ? parsed.tool : null,
        reason: typeof parsed.reason === 'string' ? parsed.reason : '',
      }
    },
    async phrase(computedPrompt) {
      return chat(
        [
          { role: 'system', content: SYSTEM_CAPTION },
          { role: 'user', content: computedPrompt },
        ],
        { maxTokens: 80 },
      )
    },
  }
}
