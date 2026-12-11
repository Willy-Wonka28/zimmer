![Zimmer: type what you want to see, get a live animated crypto chart](app/public/brand/banner.png)

<p align="center">
  <img alt="React 18.3" src="https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black" />
  <img alt="Vite 6.4" src="https://img.shields.io/badge/Vite-6.4-646CFF?logo=vite&logoColor=white" />
  <img alt="TypeScript 5.9" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" />
  <img alt="Status: MVP" src="https://img.shields.io/badge/status-prototype-f4c25b" />
</p>

<p align="center">
  <a href="https://zimmered.vercel.app">Website</a> ·
  <a href="https://zimmer-prod.up.railway.app/mcp">MCP Endpoint (BETA)</a>
</p>

---

**Zimmer turns a plain sentence into a live, animated crypto chart you can embed anywhere.** Type what you want to see — market caps, coin or pool OHLCV candles, pool volume, or token holder history — and Zimmer plans the request, fetches the data, draws the chart, and writes one computed insight.

Writers and newsletters can drop the iframe embed straight into any post and it stays current after publishing (refreshes every 180s), or export static GIF/MP4 clips on demand.

## Architecture

Zimmer is **model-directed and deterministic**:

1. The planning model (Nemotron via OpenRouter) receives the user prompt, the discovered CoinGecko MCP catalogue, and Zimmer's registered chart adapters.
2. It returns exactly one strict JSON plan: `generate_chart`, `generate_alternative`, or `decline_request`.
3. Zimmer validates that plan, resolves assets, validates parameters, and executes a registered adapter. The executor never reads the prompt to infer a coin, metric, interval, chart type, or data source.
4. All statistics, sharp-move flags, chart geometry, captions, exports, and attribution are computed in code.
5. Without a planning model, the pipeline fails closed instead of guessing.

There is one shared pipeline behind two front doors:

- **Website chat** always goes through the planner. A browser-supplied `chartType` or `params` is ignored, so the UI cannot choose the chart for you.
- **MCP `generate_chart`** is an explicit structured call. It bypasses the planner because the calling agent has already interpreted the request, but Zimmer still validates every parameter and adapter before fetching data.

## Try it yourself

Sign in with a wallet, then paste any of these:

1. **Line / Price / Pool volume / Holders**: `Solana market cap over the last 90 days`, `SOL/USDC pool volume`, or `JUP holder history last 30 days`
2. **Candlestick (Coin or Pool OHLCV)**: `Show me SOL/USDC pool candles for the last two days` or `Bitcoin OHLCV candles 7 days`
3. **Bubble clusters**: `Which Solana tokens are moving the most this week? Bubble chart please`
4. **Racing chart**: `Race the top 10 memecoins by market cap over the last 90 days`, `Animated bar race: SOL vs JUP vs WIF market cap, last 30 days`, or `Rank Bitcoin, Ethereum, Solana and Dogecoin by price over the last year`

Category races use today's category leaders, so the selected coins are current constituents rather than a historical top-N snapshot.

With a CoinGecko key configured, these use CoinGecko market/OHLCV history, GeckoTerminal pool OHLCV and volume, on-chain token holder history (Analyst+ tier), and trending pools. Without a key, Zimmer uses CoinGecko's public MCP host where the operation is available.

Set `OPENROUTER_API_KEY` (or the numbered/plural variants) to enable natural-language planning.

## Links

- Platform: <https://zimmered.vercel.app>
- MCP endpoint (BETA): <https://zimmer-prod.up.railway.app/mcp>
- API / Embeds backend: <https://zimmer-prod.up.railway.app>

## Under the hood

- Frontend: TypeScript, React, Vite, Tailwind, Framer Motion, Iconoir. Light theme only.
- Backend: TypeScript on Node. One shared pipeline serves the chat API and the MCP server.
- Data: CoinGecko hosted MCP server, code mode via deterministic `execute` snippets.
- Access: connect a Solana wallet for 10 free charts, then buy a verified Solana pack:
  Pro (30 charts) or Flo (unlimited).
- Output: animated chart, H.264 MP4 (1280×720) and animated GIF (~640px wide) exports,
  live 180s-refreshing iframe embed (`/e/:id` + `/api/charts/:id/spec`), and
  source-accurate attribution. Exports and embeds render from the same chart spec as
  the site via SVG → resvg → ffmpeg.

## Development

```bash
npm ci
npm run dev        # server + app
npm test           # node:test integration/unit suite
npm run typecheck  # app + server + tests
npm run build      # typecheck + production frontend build
```

Configure `.env` from `.env.example`. Real keys live only in `.env`.

## Pipeline & roadmap

One pipeline, two front doors:

```
Website prompt ──▶ planner (one call) ──┐
                                        ├─▶ validate plan ──▶ resolve asset ──▶ validate params
MCP generate_chart (BETA) ──────────────┘                                             │
                                                                                      ▼
                                             deterministic adapter (CoinGecko MCP)
                                                                                      │
                                                                                      ▼
                                  chart spec ──▶ insight/caption ──▶ attribution
                                                                                      │
                          ┌───────────────────────────────────────────────────────────┤
                          ▼                          ▼                    ▼           ▼
                    live website            GIF / MP4 export       iframe embed    MCP result
```

- **Planner** — the only natural-language step. It returns a strict plan or declines.
- **Validation** — chart type, parameters, asset identity, metric/timeframe and adapter routing.
- **Adapters** — eight registered CoinGecko-backed capabilities. No model-written code or SQL.
- **Chart spec** — one deterministic document shared by the website, embeds and exports.
- **MCP (BETA)** — the same pipeline exposed as an explicit structured tool call. It skips
  natural-language planning because the calling agent has already interpreted the request,
  but it still goes through full validation. Treated as a secondary surface, not the main product.

Near-term plans:

- Live OpenRouter/Nemotron planning run with a real key (currently mock-verified).
- Real Solana payment end-to-end test against a funded configured wallet.
- MCP hardening and documentation as the integration surface matures.
- More chart presets and richer insight text without adding a second LLM step.

## License

MIT — see [LICENSE](LICENSE). You can use, modify, and redistribute Zimmer, including commercially, as long as the copyright and license notice stay with the code.
