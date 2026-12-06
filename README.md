# Zimmer

Type what you want to see. Get a live, animated crypto chart you can embed anywhere.

Zimmer reads CoinGecko and GeckoTerminal data through CoinGecko's hosted MCP server, turns a plain
request into an animated chart, and adds one computed insight. Every chart can be exported as GIF or
MP4 and embedded with an iframe.

## Try it yourself

Open the chat and paste any of these:

1. **Line**: `Solana market cap over the last 90 days`
2. **Candlestick**: `Show me SOL/USDC pool candles for the last two days`
3. **Bubble clusters**: `Which Solana tokens are moving the most this week? Bubble chart please`

With a key configured, these use CoinGecko market history, GeckoTerminal pool OHLCV, and
GeckoTerminal trending Solana pools. With no key, the app uses clearly labelled demo data.

## Links

- Platform (stub): <https://zimmer.example>
- MCP endpoint (stub): <https://zimmer.example/mcp>

Replace the stub URLs with the deployed platform and MCP endpoint.

## Under the hood

- Frontend: TypeScript, React, Vite, Tailwind, Framer Motion, Iconoir. Light theme only.
- Backend: TypeScript on Node. One shared pipeline serves the chat API and the MCP server.
- Data: CoinGecko hosted MCP server, code mode via `search_docs` and `execute`.
- Access: 10 free charts, then bring your own OpenRouter key or pay with a verified Solana transfer.
- Output: animated chart, GIF/MP4, iframe embed, and the required attribution.

## Security

- Real keys stay in `.env`; `.env.example` has placeholders only.
- BYOK keys are verified by OpenRouter, used per request, never stored.
- SOL payments are checked on chain before a chart credit is granted.

No SQL. No script embeds. No real keys committed.
