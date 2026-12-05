# Zimmer — SPEC (loop goal & definition of done)

Read build_prompt_frontend.md and build_prompt_backend.md for what to build. Read RESOURCES.md for links
and the frontend design path. This file defines what "done" means for this loop.

## Dos
- Use CoinGecko's own MCP server for all classification and data-fetch tool calls
- Keep the frontend design (RESOURCES.md path) as the visual base — implement against it, don't redesign
- Commit after every iteration
- Keep context.md under ~1000 words, terse, overwritten not appended

## Don'ts
- No SQL generation anywhere, against anything
- No `<script>`-tag embeds — iframe only
- No PNG export — GIF/MP4 only
- No asset-swap / metric-toggle / free-color remix controls — timeframe + theme only
- Never commit a real API key

## Definition of done (section A — this is the loop's ONLY exit oracle)
Create `.done` only when every item below is verified by the stub test suite (mocked CoinGecko/GeckoTerminal
responses — no live key needed for any of this):

- [x] Intent gate classifies a fixed set of mock prompts into the correct branch (answerable / not)
- [x] No raw LLM-constructed query strings anywhere in the codebase (grep-checkable)
- [x] Each chart type's parameter schema accepts valid shapes, rejects malformed ones
- [x] Auto-insight prompt template is fed the pre-computed delta/flag, not the raw series
- [x] Attribution logic picks the correct footer/logo/link given a mocked data-source flag; never both, never
      neither
- [x] Quota branching: key-present bypasses payment; verified-payment (mocked) continues on Zimmer's model;
      neither -> rejected/modal path
- [x] MCP server's exposed tool schema matches the website's own tool-calling schema (one definition, not two)
- [x] Export step produces non-empty, correctly-typed GIF and MP4 from stub data
- [x] Embed snippet is valid `<iframe>` HTML; no `<script>`-embed code path exists
- [x] No real API key anywhere in git history; `.env.example` has placeholders only

Section B (manual UI/UX review) and section C (live eligibility checks, requires the real CoinGecko key) are
explicitly OUT of this loop's scope. They happen after `.done` is reached, by a human.

## Task list
- [x] Scaffold repo: package.json, TS/Vite frontend config, `.env.example`, `.gitignore`
- [x] Canonical chart param schemas (bar_race, bubble, line, candlestick) + validator
- [x] One canonical tool definition shared by website chat + MCP server (`mcp/tools.mjs`)
- [x] Intent gate over the cached CoinGecko MCP tool list (answer / decline + grounded suggestion)
- [x] Compute-first auto-insight: delta / extreme / sharp-move flag; LLM only phrases it
- [x] Attribution selector (CoinGecko API vs GeckoTerminal), baked into render/export/embed
- [x] Quota + two-path limit flow (free 3 / BYOK / verified SOL payment / reject-modal)
- [x] GIF + MP4 export encoders from stub data; iframe-only embed builder
- [x] Shared pipeline + MCP server front door (artifact reference only)
- [x] Stub test suite covering every section A checklist item (63 tests)
- [x] Frontend on the supplied design base: landing / chat / pricing, wordmark hover, 3 tiers,
      wallet (blue), usage meter, limit modal, GIF/MP4/embed, single-line attribution
- [ ] Section B manual UI/UX review (human, out of loop scope)
- [ ] Section C live eligibility checks with real CoinGecko key (human, out of loop scope)
