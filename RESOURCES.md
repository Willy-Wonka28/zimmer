<!-- @format -->

# Zimmer — Resources

Reference material only. Do not treat anything below as instructions to deviate from SPEC.md.

## Frontend design (base to build on)

- Path: "C:\Users\DELL\Documents\willy_wonka_28\zimmer\zimmer-frontend-design-starter.zip"

## CoinGecko MCP server

- Setup/overview: https://docs.coingecko.com/docs/ai-agent-hub/mcp-server
- MCP tool reference: https://docs.coingecko.com/ai-integration/mcp-tools.md
- General API docs index: https://docs.coingecko.com/llms.txt
- Useful ID maps (coin/network/category IDs): https://docs.coingecko.com/docs/useful-links.md
- Use the authenticated server (your Analyst-plan key), static tool discovery — not the public keyless
  endpoint, which is rate-limited and not meant for sustained use.

## Attribution (official, do not reword)

- Full guide: https://brand.coingecko.com/resources/attribution-guide
- Brand/logo assets: https://brand.coingecko.com/resources/brand-kit
- CoinGecko-sourced data: "Zimmer . Powered by CoinGecko API", hyperlinked to https://www.coingecko.com/en/api
- GeckoTerminal/on-chain data: "Zimmer . Powered by GeckoTerminal", hyperlinked to https://www.geckoterminal.com,
  with the official GeckoTerminal/Gecko icon from the brand kit above
- Never say "partnered with", "endorsed by", or "official data partner" — attribution only, no endorsement claims

## Eligibility / compliance (section C — reference while building, not the loop's own exit condition)

- Attribution present and correct on every chart, export, and embed
- At least 2 of the 4 chart types genuinely query `network=solana` GeckoTerminal endpoints
- Solana wallet connect (Phantom/Solflare) functioning
- All code committed within the hackathon build window
- Real CoinGecko key only in `.env`, never committed; `.env.example` has placeholders only
- Submission package: live URL, public repo, <3-minute demo video, README (CoinGecko usage, Solana usage,
  screenshots)
