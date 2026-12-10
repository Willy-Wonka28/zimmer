![Zimmer: type what you want to see, get a live animated crypto chart](app/public/brand/banner.png)

<p align="center">
  <img alt="React 18.3" src="https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black" />
  <img alt="Vite 6.4" src="https://img.shields.io/badge/Vite-6.4-646CFF?logo=vite&logoColor=white" />
  <img alt="TypeScript 5.9" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" />
  <img alt="Status: MVP" src="https://img.shields.io/badge/status-prototype-f4c25b" />
</p>

<p align="center">
  <a href="https://zimmered.vercel.app">Website</a> ·
  <a href="https://zimmer-prod.up.railway.app/mcp">MCP Endpoint</a> ·
  <a href="">Video Demo</a>
</p>

---

**Zimmer turns a plain sentence into a live, animated crypto chart you can embed anywhere.** Type what you want to see — market caps, coin or pool OHLCV candles, pool liquidity, or token holder history — and Zimmer fetches the data, draws the chart, and writes one computed insight.

Writers and newsletters can drop the iframe embed straight into any post and it stays current after publishing (refreshes every 180s), or export static GIF/MP4 clips on demand.

## Try it yourself

Sign in with a wallet, then paste any of these:

1. **Line / Price / Pool volume / Holders**: `Solana market cap over the last 90 days`, `SOL/USDC pool volume`, or `BONK holder history last 30 days`
2. **Candlestick (Coin or Pool OHLCV)**: `Show me SOL/USDC pool candles for the last two days` or `Bitcoin OHLCV candles 7 days`
3. **Bubble clusters**: `Which Solana tokens are moving the most this week? Bubble chart please`

With a key configured, these use CoinGecko market/OHLCV history, GeckoTerminal pool OHLCV & volume,
on-chain token holder history (Analyst+ tier), and trending Solana pools. Pool *reserve history* is not
published by the API, so liquidity prompts chart real pool volume instead of an invented reserve line.
With no key, the app uses clearly labelled demo data.

## Links

- Platform: <https://zimmered.vercel.app>
- MCP endpoint: <https://zimmer-prod.up.railway.app/mcp>
- API / Embeds backend: <https://zimmer-prod.up.railway.app>

## Under the hood

- Frontend: TypeScript, React, Vite, Tailwind, Framer Motion, Iconoir. Light theme only.
- Backend: TypeScript on Node. One shared pipeline serves the chat API and the MCP server.
- Data: CoinGecko hosted MCP server, code mode via `search_docs` and `execute`.
- Access: sign in with a Solana wallet for 10 free charts, then buy a verified Solana pack:
  Pro (30 charts) or Flo (unlimited).
- Output: animated chart, static H.264 MP4 (1920×1080) & GIF (960×540) exports, live 180s-refreshing
  iframe embed (`/e/:id` + `/api/charts/:id/spec`), and the required attribution. Exports and embeds are
  rendered from the same chart spec as the site via SVG → resvg → ffmpeg.

## License

MIT — see [LICENSE](LICENSE). You can use, modify, and redistribute Zimmer, including commercially, as long as the copyright and license notice stay with the code.

