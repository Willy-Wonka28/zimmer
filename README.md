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
npm test                 # 73 tests, no live key needed
npm run build            # tsc --noEmit + vite build
```

**No key? It still runs.** With no `COINGECKO_API_KEY`, the server uses a deterministic demo data
source so the whole flow (chat → pipeline → chart → export → embed) is runnable. `/api/health`
reports `dataMode: "demo"`. Add a real key and it switches to the authenticated CoinGecko MCP
server automatically.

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

- All data and classification go through **CoinGecko's hosted MCP server**
  (`COINGECKO_MCP_URL`, authenticated with the Analyst key). Tools are discovered once at boot
  (`tools/list`) and cached; every request is a structured `tools/call` — the LLM never builds a
  query string.
- `server/mcp/client.ts` is the only network edge to CoinGecko. `server/pipeline/pipeline.ts`
  maps a validated chart request to a data tool, then renders the result.
- Data drives the product: prices, market caps, DEX volume, pool OHLCV and trending Solana pools.
- Every chart/export/embed carries the required attribution line from
  `server/pipeline/attribution.ts` (`Zimmer · Powered by CoinGecko API`, or
  `Zimmer · Powered by GeckoTerminal` for on-chain charts).
- With no key configured, a clearly-labelled demo source produces deterministic series so judges
  can run the app without credentials.

## How Solana is used

- **On-chain market data:** candlestick and bubble charts read Solana DEX pools through
  GeckoTerminal endpoints exposed by the CoinGecko MCP server (`solana` network, pool OHLCV and
  trending pools). These charts are attributed to GeckoTerminal.
- **Wallet + payments:** the app connects a Solana wallet (Phantom/Solflare) and the two-path
  quota offers either “bring your own key” or “pay per chart with SOL”. Verified payments continue
  generation; unverified requests hit the limit modal.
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
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | Intent gate + caption phrasing |
| `SOLANA_RPC_URL` / `SOLANA_TREASURY_ADDRESS` | Payment verification |
| `PORT` / `PUBLIC_BASE_URL` | Server port and the base URL used in embed snippets |
