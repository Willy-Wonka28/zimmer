# Zimmer

Chat-driven, animated, embeddable crypto charts backed by CoinGecko and Solana on-chain (GeckoTerminal) data.

## What's here

- **Frontend** (`src/frontend/`) — landing, chat, pricing; built on the supplied design starter.
  Vite + React + Tailwind v4 + Framer Motion + Iconoir.
- **Backend** (`src/server/`) — dependency-free Node ESM modules implementing the shared pipeline
  behind two front doors (website chat API + hosted MCP server).
- **Tests** (`tests/`) — `node --test` stub suite covering the section A checklist in `SPEC.md`.

## Run

```bash
npm install
npm run dev      # frontend
npm test         # stub test suite (63 tests, no live key needed)
npm run build    # typecheck + production build
```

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

- One canonical tool schema: `src/server/mcp/tools.mjs`.
- One chart param schema: `src/server/mcp/chart-schema.mjs`.
- Auto-insight is computed in code; the LLM only phrases the computed numbers.
- Attribution is selected from the actual data source, exactly one line, never both.
- No SQL, no `<script>` embeds, no PNG export, no real keys committed.

## Environment

Copy `.env.example` to `.env` and fill locally. Only placeholders are committed.

See `SPEC.md`, `context.md`, `build_prompt_frontend.md`, and `build_prompt_backend.md` for the full brief.
