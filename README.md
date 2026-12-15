![Zimmer: type what you want to see, get a live animated crypto chart](app/public/brand/banner.png)

<p align="center">
  <img alt="React 18.3" src="https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black" />
  <img alt="Vite 6.4" src="https://img.shields.io/badge/Vite-6.4-646CFF?logo=vite&logoColor=white" />
  <img alt="TypeScript 5.9" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" />
  <img alt="Status: MVP" src="https://img.shields.io/badge/status-prototype-f4c25b" />
</p>

<p align="center">
  <a href="https://zimmered.vercel.app">Website</a> ·
  <a href="https://x.com/willy_wonka_28/status/2132780433402105882">Video Demo</a> ·
  <a href="https://zimmer-prod.up.railway.app/mcp">MCP Endpoint (BETA)</a>
</p>

---

**Zimmer turns a plain sentence into a live, animated crypto chart you can embed anywhere.** It plans the request, fetches CoinGecko data, draws the chart and writes one computed insight.

Paste the iframe into any post and it stays current after publishing, or export GIF/MP4 clips on demand.

## Chart Gallery

<table>
  <tr>
    <td width="50%"><img src="app/public/brand/gallery/relative-line.gif" alt="Relative SOL vs JUP line chart" width="100%"></td>
    <td width="50%"><img src="app/public/brand/gallery/solana-bubbles.gif" alt="Solana ecosystem bubble chart" width="100%"></td>
  </tr>
  <tr>
    <td width="50%"><img src="app/public/brand/gallery/bitcoin-candles.gif" alt="Bitcoin candlestick chart" width="100%"></td>
    <td width="50%"><img src="app/public/brand/gallery/memecoin-race.gif" alt="Memecoin market cap bar race" width="100%"></td>
  </tr>
</table>

## How CoinGecko API is used

CoinGecko powers every number in Zimmer.

- Asset and category resolution, market history, OHLCV, DEX pool volume and holder data come from CoinGecko MCP.
- The planner selects a specialized tool once. The backend validates the plan and runs a deterministic adapter.
- Live charts refresh every 180 seconds. GIF and MP4 exports use the same renderer and data.
- Every chart keeps the official CoinGecko API attribution.

## How Solana is used

Solana is core infrastructure, not decoration.

- Phantom and Solflare wallet connection identifies users for the free chart tier.
- Solana token contracts, holder history and DEX pool OHLCV come through CoinGecko on-chain data.

## Zimmer's Nerdy Bits

Zimmer is three pieces: a planner, an executor and one renderer.

1. **Plan.** Your prompt goes to one model call with a fixed menu of chart tools: line, comparison, candles, bubble, race, pool volume, holders, clarify or decline. The model picks one and returns a structured plan with metric, assets, timeframe and interval. It never writes prices.
2. **Execute.** The backend validates the plan, resolves every asset and category to CoinGecko IDs, then runs deterministic adapters against CoinGecko MCP, CoinGecko's structured data gateway. DEX pool volume and token holder history use CoinGecko on-chain data. Ambiguous assets or missing data fail closed.
3. **Compute.** Statistics, winners, labels and the one-line caption are calculated in code from the returned observations. Comparisons align timestamps into common UTC buckets, gaps are disclosed, and no points are fabricated.
4. **Render.** One shared SVG renderer draws every surface. The app animates it live, embeds refresh it every 180 seconds, and GIF/MP4 exports rasterize the same SVG with resvg, gifenc and FFmpeg. No headless browser.

## Try it yourself

Sign in with a wallet, then paste any of these:

1. **Line / Price / Pool volume / Holders**: `Solana market cap over the last 90 days`, `Bitcoin price over the last 7 days`, or `JUP holder history last 30 days`
2. **Multi-line comparison**: `ETH vs SOL, last 7 days` or `SOL vs jitoSOL, last 7 days`
3. **Candlestick (Coin or Pool OHLCV)**: `Bitcoin 4-hour OHLC candles, last 7 days`
4. **Bubble clusters**: `Which Solana tokens are moving the most this week? Bubble chart please`
5. **Racing chart**: `Race the top 10 memecoins by market cap over the last 90 days`, `Animated bar race: SOL vs JUP vs WIF market cap, last 30 days`, or `Rank Bitcoin, Ethereum, Solana and Dogecoin by price over the last month`

## Run it yourself

Requires Node 22.18+ (scripts run `.ts` files directly using Node's built-in type stripping).

Copy [.env.example](.env.example) to `.env` and fill in the required values. Every required and optional setting is documented there.

```bash
git clone https://github.com/Willy-Wonka28/zimmer.git
cd zimmer
npm install
npm run fonts:prepare
npm run dev
```

`npm run fonts:prepare` downloads the Inter and Instrument Serif font files into `app/public/fonts/` (gitignored), so every chart renders with local fonts instead of fetching them at runtime.

Open `http://localhost:5173`. The API and MCP server run on `http://localhost:8787`.

Production:

```bash
npm run build
npm run server
```

Docker:

```bash
docker build -t zimmer .
docker run --env-file .env -p 8787:8787 zimmer
```

## Roadmap

- Public launch.
- MCP hardening and documentation as the integration surface matures.
- More chart presets and richer insight text.
