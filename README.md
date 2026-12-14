![Zimmer: type what you want to see, get a live animated crypto chart](app/public/brand/banner.png)

<p align="center">
  <img alt="React 18.3" src="https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black" />
  <img alt="Vite 6.4" src="https://img.shields.io/badge/Vite-6.4-646CFF?logo=vite&logoColor=white" />
  <img alt="TypeScript 5.9" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" />
  <img alt="Status: MVP" src="https://img.shields.io/badge/status-prototype-f4c25b" />
</p>

<p align="center">
  <a href="https://zimmered.vercel.app">Website</a> ·
  <a href="">Video Demo</a> ·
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
- Public MCP fallback is built in. A Pro key is optional.
- Every chart keeps the official CoinGecko API attribution.

## How Solana is used

Solana is core infrastructure, not decoration.

- Phantom and Solflare wallet connection identifies users for the free chart tier.
- SOL payments are verified on-chain for Pro and Flo credits, including destination, amount, payer, age and replay checks.
- Solana token contracts, holder history and DEX pool OHLCV come through CoinGecko on-chain data.

## Execution

- One planning call per request. No regex fallback, second model, model-written SQL or model-generated code.
- All chart math, captions, attribution and exports are computed in code.
- Malformed plans, unresolved assets and missing data fail closed.
- 134 tests pass, along with typecheck, production build and native raster smoke checks.
- One shared SVG renderer serves the website, iframe, GIF and MP4.

## Try it yourself

Sign in with a wallet, then paste any of these:

1. **Line / Price / Pool volume / Holders**: `Solana market cap over the last 90 days`, `Bitcoin price over the last 7 days`, or `JUP holder history last 30 days`
2. **Multi-line comparison**: `ETH vs SOL, last 7 days` or `SOL vs jitoSOL, last 7 days`
3. **Candlestick (Coin or Pool OHLCV)**: `Bitcoin 4-hour OHLC candles, last 7 days`
4. **Bubble clusters**: `Which Solana tokens are moving the most this week? Bubble chart please`
5. **Racing chart**: `Race the top 10 memecoins by market cap over the last 90 days`, `Animated bar race: SOL vs JUP vs WIF market cap, last 30 days`, or `Rank Bitcoin, Ethereum, Solana and Dogecoin by price over the last month`

## Run it yourself

Requires Node 22+.

Copy [.env.example](.env.example) to `.env` and fill in the required values. Every required and optional setting is documented there.

```bash
git clone https://github.com/Willy-Wonka28/zimmer.git
cd zimmer
npm install
npm run fonts:prepare
npm run dev
```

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

- MCP hardening and documentation as the integration surface matures.
- More chart presets and richer insight text.
