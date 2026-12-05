# context.md (agent-maintained — keep under ~1000 words, terse/telegraphic, overwrite not append)

## status
phase: section A complete
last verified: `node --test tests/` -> 63 pass / 0 fail; `npm run build` -> clean (after Flourish-style hero pass)

## done
- Repo at `zimmer/zimmer` (Node 22+, ESM). Backend is dependency-free `.mjs` under `src/server/`.
- Canonical chart schemas + validator: `src/server/mcp/chart-schema.mjs`
  (bar_race / bubble / line / candlestick).
- One tool definition for both front doors: `src/server/mcp/tools.mjs`.
  Website chat + MCP server import it; `tests/mcp-parity.test.mjs` deep-equals both.
- CoinGecko MCP static tool snapshot: `src/server/mcp/coingecko-tools.mjs`.
- Intent gate: `src/server/pipeline/intent.mjs` (heuristic LLM stand-in; gate rejects
  tools not in the cached MCP list, emits grounded decline suggestion).
- Auto-insight: `src/server/pipeline/insight.mjs` computes delta/extreme/z/sharp flag;
  caption prompt gets only computed numbers, never the raw series.
- Attribution: `src/server/pipeline/attribution.mjs` — exactly one of
  "Zimmer . Powered by CoinGecko API" / "Zimmer . Powered by GeckoTerminal".
- Quota: `src/server/pipeline/quota.mjs` — free 3 -> byok -> paid -> reject/modal.
- Export: `src/server/export/gif.mjs` (real GIF89a + LZW), `mp4.mjs` (ftyp container stub),
  `snippet.mjs` (iframe-only, script embed rejected).
- Pipeline: `src/server/pipeline/pipeline.mjs`; MCP front door: `src/server/mcp/server.mjs`
  (MCP callers get artifact ref only; web gets chart + gif/mp4 + embed + attribution).
- Tests (63) cover every section A item + end-to-end pipeline + MCP.
- Frontend on design base: `src/frontend/` — Landing, Chat, Pricing, ChartCard, LimitModal,
  wordmark per-character gradient-border hover, 3 tiers (Free / Pro $1 / Flo $5), blue wallet,
  usage meter, GIF/MP4 + copy-embed, timeframe + theme controls only.
- Landing hero reworked to Flourish-style editorial headline (no oversized hero wordmark,
  blue highlight box + violet bar), light-only. Chat/Pricing keep the dark toggle.
- `.done` created at project root.

## gotchas
- Export MP4 is a typed container stub (`ftyp` at offset 4), not encoded H.264. Section A only
  requires correctly-typed; swap in an encoder behind `renderMp4()` before section B.
- Frontend `respond()` is a local mirror of the backend pipeline. Wire `POST /api/chat` +
  `GET /api/charts/:id/export` before demo; `ChartCard` already fetches those paths.
- Wallet connect uses `window.phantom.solana` / `window.solflare` with demo fallback; no
  @solana/wallet-adapter dependency yet.
- Node test runner used, not vitest. Tests must be `.mjs` and modules dependency-free.
- `tests/secrets.test.mjs` scans all non-binary files; keep fake key shapes out of source.
- `tests/no-raw-query.test.mjs` rejects `${prompt}` interpolation; data goes only through
  `mcpClient.call(tool, structuredParams)`.
- Brand SVGs in `public/brand/` are placeholders; replace with official brand-kit assets.

## next
- Section B/C are human/hosted-key work. If looping again: add real CoinGecko MCP client
  (JSON-RPC over the authenticated SSE/HTTP endpoint), HTTP front door, and real MP4 encoder.
