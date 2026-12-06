# Zimmer

**Type what you want to see. Get a live, animated crypto chart you can embed anywhere.**

Zimmer turns a plain-English request into an animated, embeddable market chart. It reads CoinGecko
and GeckoTerminal (Solana) data through CoinGecko's MCP server, explains what the numbers mean in
one computed-first sentence, and lets you export the result as GIF/MP4 or drop it into any page.

## What's here

- **App / frontend** (`app/`) — TypeScript + React 18 + Vite + Tailwind v4 +
  Framer Motion + Iconoir. Light-only design.
- **Server / backend** (`server/`) — TypeScript, dependency-free Node ESM implementing the shared
  pipeline behind two front doors: the website chat API and a hosted MCP server. Runs directly via
  Node's native type stripping (`node server/index.ts`); `npm run typecheck` checks it with `tsc`.
- **Tests** (`tests/`) — TypeScript `node --test` suite covering every Section A checklist item in
  `SPEC.md` with mocked CoinGecko/GeckoTerminal data.

## Run

```bash
npm install
cp .env.example .env     # optional: add a CoinGecko + OpenRouter key
npm run dev              # server on :8787 + Vite app on :5173
```

Production-style single server:

```bash
npm run build            # typecheck + build the app into app/dist
npm run server           # serves the built app + API + MCP on :8787
```

Then open <http://localhost:5173> (dev) or <http://localhost:8787> (built).

```bash
npm test                 # stub test suite, no live key needed
npm run build            # tsc --noEmit + vite build
```

**No key? It still runs.** With no `COINGECKO_API_KEY`, the server uses a deterministic demo data
source so the whole flow (chat → pipeline → chart → export → embed) is runnable. `/api/health`
reports `dataMode: "demo"`. Add a real key and it switches to the authenticated CoinGecko MCP
server automatically.

## Try it yourself

Open the chat and paste any of these exactly as a user would type them. Each one exercises a
different chart type against live CoinGecko / GeckoTerminal data:

1. **Line** — `Solana market cap over the last 90 days`
2. **Candlestick** — `Show me SOL/USDC pool candles for the last two days`
3. **Bubble clusters** — `Which Solana tokens are moving the most this week? Bubble chart please`

With a key configured, the first uses CoinGecko market history, the second uses GeckoTerminal
pool OHLCV, and the third uses GeckoTerminal's trending Solana pools. With no key the app uses
clearly-labelled demo data so the flow is still testable.

## Architecture

```
                    ┌─────────────────────────┐
  website chat ───► │  shared pipeline        │ ◄─── MCP server (tools/list + tools/call)
                    │  intent → quota → fetch │
                    │  → insight → render     │
                    └───────────┬─────────────┘
                                │ structured tool calls
                        CoinGecko hosted MCP server
                     (general market + GeckoTerminal on-chain)
```

- One canonical tool schema: `server/mcp/tools.ts`.
- One chart param schema: `server/mcp/chart-schema.ts`.
- Intent gate over the cached MCP tool list; anything outside market data is declined in-chat.
- Auto-insight is computed in code (delta, extreme, z-score); the LLM only phrases those numbers.
- Attribution is chosen from the actual data source — exactly one line, never both.
- No SQL, no `<script>` embeds (iframe only), no PNG export, no real keys committed.

## How CoinGecko API is used

- All data goes through **CoinGecko's hosted MCP server** (`COINGECKO_MCP_URL`, authenticated
  with the Analyst key). Tools are discovered once at boot (`tools/list`) and cached. The hosted
  server is in code mode (`search_docs` + `execute`), so `server/mcp/client.ts` turns each
  validated chart request into a deterministic `run(client)` SDK snippet — never a prompt-built
  query string.
- `server/mcp/client.ts` is the only network edge to CoinGecko. `server/pipeline/pipeline.ts`
  maps a validated chart request to a data tool, then renders the result. Line charts use
  `coins.marketChart`, bar races compare several `marketChart` histories, candlesticks use
  `onchain.networks.pools.ohlcv`, and bubbles use `onchain.networks.trendingPools`.
- Data drives the product: prices, market caps, DEX volume, pool OHLCV and trending Solana pools.
- Every chart/export/embed carries the required attribution from
  `server/pipeline/attribution.ts`: the `Zimmer` wordmark plus the official
  `Powered by CoinGecko` lockup, never both sources and never neither. The attribution surface is
  always white so the lockup reads correctly.
- With no key configured, a clearly-labelled demo source produces deterministic series so judges
  can run the app without credentials.

## How Solana is used

- **On-chain market data:** candlestick and bubble charts read Solana DEX pools through
  GeckoTerminal endpoints exposed by the CoinGecko MCP server (`solana` network, pool OHLCV and
  trending pools). These charts are attributed to GeckoTerminal.
- **Wallet sign-in:** Phantom/Solflare connect, then sign a one-time challenge. The server verifies
  the Ed25519 signature and creates the account tied to that public key (no password, no fake
  connect-only account).
- **Payments + BYOK:** after 10 free charts the limit modal offers either an OpenRouter key
  (used for that request only, never stored) or a SOL payment. Payment sends to
  `PAYMENT_WALLET_ADDRESS`; `POST /api/payments/verify` fetches the transaction from
  `SOLANA_RPC_URL` and checks the destination balance change, payer, success status and replay
  before crediting a generation.
- **Embeds:** exported GIF/MP4 and the iframe embed are the shareable artifact the chart becomes.

## Environment

Copy `.env.example` to `.env` and fill locally. Only placeholders are committed.

## Security

- `npm audit` is clean (0 vulnerabilities). Vite is pinned to `6.4.6` and `esbuild` to `0.25.12`
  via `overrides` to stay on patched versions.
- `.npmrc` sets `ignore-scripts=true`, so dependency lifecycle scripts never run automatically
  (esbuild ships a prebuilt platform binary, so no install script is needed). `save-exact=true`
  keeps versions pinned.
- No SQL, no `<script>` embeds, and no real keys are committed.

| Variable | Purpose |
| --- | --- |
| `COINGECKO_API_KEY` | CoinGecko Analyst-plan key for the MCP server |
| `COINGECKO_MCP_URL` | MCP endpoint (default `https://mcp.pro-api.coingecko.com/mcp`) |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | Intent gate + caption phrasing (default `nvidia/nemotron-3.5-lightning:free`, $0) |
| `SOLANA_RPC_URL` | Solana RPC used to read payment transactions |
| `PAYMENT_WALLET_ADDRESS` | Destination public key checked by the payment flow |
| `PAYMENT_PRICE_LAMPORTS` | Price per paid generation (default `10000000` = 0.01 SOL) |
| `PORT` / `PUBLIC_BASE_URL` | Server port and the base URL used in embed snippets |
