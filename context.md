# context.md (agent-maintained — keep under ~1000 words, terse/telegraphic, overwrite not append)

## status
phase: Section A complete; hackathon polish pass done
last verified: `node --test tests/` -> 73 pass / 0 fail; `npm run build` -> clean;
`node server/index.mjs` serves app + API + MCP on :8787 (demo data, no key)

## layout
- Repo root: `zimmer/zimmer` (git repo is the parent `zimmer/`).
- `app/` — ALL frontend (Vite/React/Tailwind/Framer/Iconoir). Entry `app/src/main.tsx`.
- `server/` — ALL backend (dependency-free Node ESM). Entry `server/index.mjs`.
- `tests/` — `node --test` suite (73 tests), mocks CoinGecko/GeckoTerminal.
- `docs/screenshots/` — landing.png, chat.png, pricing.png (real headless-Chrome captures).

## done
- Restructured to `app/` + `server/`; old `src/frontend`, `src/server`, root `index.html`,
  root vite/tsconfig removed/moved. `package.json` scripts updated (`vite app`, `tsc -p app/...`).
- Dark mode removed EVERYWHERE: no `.dark` class, no theme props, no toggle in Landing/Chat/
  Pricing/ChartCard; `theme.css` is light-only (Frost `#FCFBFC`).
- Frontend ↔ backend wired: `app/src/data/api.ts` posts to `/api/chat`, reads `/api/health`;
  Chat streams the reply, renders returned chart, updates free-chart meter, opens limit modal.
  Falls back to local `respond()` mirror if the server is unreachable.
- HTTP front door `server/http.mjs`: `/api/health`, `POST /api/chat`,
  `GET /api/charts/:id/export?format=gif|mp4`, `GET /e/:id` (iframe embed page),
  `POST /mcp` (JSON-RPC initialize/tools/list/tools/call), static `app/dist` + SPA fallback.
- `server/index.mjs` boots it; `npm run dev` runs server + Vite concurrently with proxy.
- CoinGecko MCP client `server/mcp/client.mjs` (JSON-RPC, SSE-tolerant); demo client when no key.
- OpenRouter LLM `server/llm/openrouter.mjs` for intent gate + caption phrasing; falls back to
  heuristic gate / computed caption with no key. `classifyIntent` is now async.
- Pipeline maps chart types to data tools; candlestick + bubble are GeckoTerminal/Solana.
- Hash routing (`#landing|#chat|#pricing`) added for deep links + Back; AnimatePresence keeps
  the smooth transition from Get Started into chat.
- Landing hero is Flourish-style editorial headline (no giant wordmark); header wordmark keeps
  the per-character rotating gradient-border hover.
- Custom `.btn`/`.wordmark` CSS moved into `@layer components` so Tailwind utilities (e.g.
  `sm:hidden`) win — fixed duplicate "Pricing" button.
- README rewritten: structure, run steps, architecture, screenshots, "How CoinGecko API is
  used", "How Solana is used", env table.
- `.env.example` has placeholders only; `.gitignore` ignores node_modules/dist/.env.
- `.done` created at project root; Section A checkboxes ticked in `SPEC.md`.

## gotchas
- Spec said per-chart controls are timeframe + theme; user explicitly said remove dark mode
  everywhere, so the chart theme toggle is gone. Re-add only if they ask.
- REAL CoinGecko hosted MCP exposes only `search_docs` + `execute` (SDK code runner) per current
  docs — our real client still sends logical names `get_coin_market_chart`, `get_pool_ohlcv`,
  `get_trending_pools`, `get_global_market_data`. Demo mode works end to end; live-key call
  mapping needs `execute` wiring (Section C / manual). Do not claim live data works untested.
- MP4 export is a typed ISO-BMFF container stub (`ftyp` at offset 4), not encoded H.264.
- Payment verification is stubbed (`verifyPayment`); wallet connect uses injected
  Phantom/Solflare with a demo fallback.
- `tests/secrets.test.mjs` skips `app/` (build+source) when scanning; keep key shapes out of
  `server/` and config.
- `tests/no-raw-query.test.mjs` rejects prompt interpolation into URLs/query strings.
- Do not use PowerShell `>` redirects for test output on this box (UTF-16); use `| Select-Object`.
- Brand SVGs in `app/public/brand/` are placeholders, not official assets.

## next
- Wire real CoinGecko `execute` calls (or the local `@coingecko/coingecko-mcp`) and verify with
  the Analyst key; add real H.264 MP4; real on-chain SOL payment verification.
- Section B (manual UX review) and Section C (live eligibility) remain human work.
