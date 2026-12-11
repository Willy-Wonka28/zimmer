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

**Zimmer turns a plain sentence into a live, animated crypto chart you can embed anywhere.** Type what you want to see — market caps, coin or pool OHLCV candles, pool volume, or token holder history — and Zimmer plans the request, fetches the data, draws the chart, and writes one computed insight.

Writers and newsletters can drop the iframe embed straight into any post and it stays current after publishing (refreshes every 180s), or export static GIF/MP4 clips on demand.

## Try it yourself

Sign in with a wallet, then paste any of these:

1. **Line / Price / Pool volume / Holders**: `Solana market cap over the last 90 days`, `SOL/USDC pool volume`, or `JUP holder history last 30 days`
2. **Candlestick (Coin or Pool OHLCV)**: `Show me SOL/USDC pool candles for the last two days` or `Bitcoin OHLCV candles 7 days`
3. **Bubble clusters**: `Which Solana tokens are moving the most this week? Bubble chart please`
4. **Racing chart**: `Race the top 10 memecoins by market cap over the last 90 days`, `Animated bar race: SOL vs JUP vs WIF market cap, last 30 days`, or `Rank Bitcoin, Ethereum, Solana and Dogecoin by price over the last month`

## Development

```bash
npm ci
npm run dev        # server + app
npm test           # node:test integration/unit suite
npm run typecheck  # app + server + tests
npm run build      # typecheck + production frontend build
```

Configure `.env` from `.env.example`. Real keys live only in `.env`.

## Roadmap

- MCP hardening and documentation as the integration surface matures.
- More chart presets and richer insight text.

## License

MIT — see [LICENSE](LICENSE). You can use, modify, and redistribute Zimmer, including commercially, as long as the copyright and license notice stay with the code.
