# Zimmer — Backend Build Prompt

Build the Zimmer backend. One shared service behind two front doors — the website's chat API and an MCP
server endpoint external agents can call directly — both calling the same internal pipeline, sharing one
account/quota store.

**Tool-calling layer.** Do not hand-roll a bespoke tool schema and do not use a general search tool for
grounding. Connect to CoinGecko's own hosted MCP server (see RESOURCES.md), authenticated with Zimmer's
Analyst-plan key, static tool discovery. It already exposes both general market-data tools and GeckoTerminal
on-chain tools (networks, pools, trending/new pools, OHLCV, onchain token metadata) — use it as the single
source of truth for both the intent-classification gate and the data-fetch calls.

**Request pipeline:**
1. Receive the request (either front door).
2. LLM intent gate, using the CoinGecko MCP tool list: is this answerable with an available tool?
3a. Yes -> call the appropriate tool(s) with resolved parameters.
3b. No -> flat decline or a better-framed suggestion grounded in what the tools can actually show.
4. Generate the chart (one of the four MVP types).
5. Return the result: MCP callers get only the finished artifact reference; website callers get the
   rendered chart plus export/embed/attribution.

**No SQL generation, anywhere** — CoinGecko is a REST/MCP surface, not a queryable database.

**The four chart types:** bar-chart race (Solana-ecosystem memecoin market-cap history, scoped to Solana
specifically); bubble clusters (current state of Solana coins over 7 days); dynamic line chart (a Solana
ecosystem metric over time — verify the metric is actually exposed before committing; TVL is traditionally
DefiLlama's, not CoinGecko's, so fall back to a Solana ecosystem market-cap or DEX-volume trend if needed);
candlestick (GeckoTerminal pool OHLCV, on-chain by construction — compute sharp-move detection in code, pass
only the computed flag to the LLM for the caption).

**Auto-insight generation.** Compute the delta/extreme/anomaly in code first; the LLM only phrases an
already-computed number — never the source of a numeric claim.

**Attribution logic.** Bake the correct official attribution into the render step itself (see RESOURCES.md
for the exact wording/logo rules) — "Powered by CoinGecko API" vs "Powered by GeckoTerminal" selected
automatically from which tool(s) actually supplied that chart's data.

**Auth, quota, two-path limit flow.** Account identity = connected Solana wallet. Per-account counter of
chart generations; first 3 run on Zimmer's own OpenRouter-free-credit model, no key required. Past 3,
branch: (a) user-supplied LLM key present -> use it, bypass payment entirely; (b) no key, verified Solana
payment -> continue on Zimmer's model; (c) neither -> reject / show the limit-hit modal.

**MCP server.** Expose the pipeline as MCP tools (one per chart type, or one generic `generate_chart` with a
chart_type parameter). Calling agent supplies its own LLM key via its own host — Zimmer only authenticates
the Zimmer account tied to that connection and applies the same quota logic as the website.

**Keys and secrets.** CoinGecko Analyst key in `.env` only; commit only `.env.example`.
