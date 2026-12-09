# Zimmer

Type what you want to see. Get a live, animated crypto chart you can embed anywhere.

Zimmer reads CoinGecko and GeckoTerminal data through CoinGecko's hosted MCP server, turns a plain
request into an animated chart, and adds one computed insight. Every chart can be exported as GIF or
MP4 and embedded with an iframe.

## Try it yourself

Sign in with a wallet, then paste any of these:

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
- Access: sign in with a Solana wallet for 10 free charts, then buy a verified Solana pack:
  Pro (30 charts) or Flo (unlimited).
- Output: animated chart, real H.264 MP4 (1920×1080), GIF (960×540), iframe embed, and the required
  attribution. Exports are rendered from the same chart spec as the site via SVG → resvg → ffmpeg.
- State: accounts, spent payment signatures, and chart artifacts persist under `DATA_DIR`
  (`./data` locally, a Railway volume at `/data` in production). With no `DATA_DIR`, state is
  memory-only; `data/` is gitignored.
