<!-- @format -->

# Zimmer — Frontend Build Prompt

Build the Zimmer frontend, using the attached frontend design code (see RESOURCES.md for its path) as the
base/foundation — do not design it from scratch, implement against that design.

Zimmer is a chat-first tool that turns typed requests into animated, embeddable crypto charts, backed by
live CoinGecko and Solana on-chain (GeckoTerminal) data. Three surfaces: landing page, chat interface,
pricing page.

The frontend design is a foundation for every other thing in the frontend...stuff like landing page, pricing page, color palette, icons, buttons have been done...you can always extend with the design as your foundation

SOME TWEAKS
frontend tweak: good work magic but first....remove the darkmode in the landing page... 2. the frosted glass should not have a shadow...the hover animation transition should ease in and ease out...the frosted glass should not be in the hero section...the zimmer gradient hover animation should be removed...instead on hover, each character in zimmer will have a gradient border and then it will come alive...something like a small border strip will move around the shape of the character dyg?...and the position of this small strip will move around each character differently...it should be in the header...the text here "Type what you want to see. Get a live, animated crypto chart you can embed anywhere." should be the main hero text...add some color and stuff like in the attached image...remove the "chat" from the header...for the footer...make it like the second attached image...just full Zimmer text...for the connect wallet button...it shouldn't be green at all...that is hideous...maintain the blue...let the pro be $1/mo..there should be no "Embeds refresh live every 60s" then there should be a Flo(3rd option) which is for Live data...that's $5/mo...the zimmer white background wouldn't be actually white...it will be (Frost
Hex #FCFBFC)

the attached images mentioned in the tweaks: "C:\Users\DELL\Pictures\Screenshots\Screenshot 2026-12-05 013145.png" (this for the footer) this for the hero text: "C:\Users\DELL\Pictures\Screenshots\Screenshot 2026-12-05 012824.png"

**Color palette.** Flourish's blue/purple/pink accents blended with CoinGecko's teal-green, clean
white/light-neutral base,

**Icons.** Iconoir only. No Lucide.

**Buttons.** Skeuomorphic/tactile like Canva's — soft shadow, slight bevel, pressed state — never
pill-shaped. Rounded rectangles.

**Flow.** Landing page -> "Get Started" -> smooth transition directly into the chat interface. No
intermediate onboarding screen.

**Chat interface.** Input at the bottom, streamed responses, chart renders inline beneath the message that
requested it.

**Per-chart controls.** Exactly two, as buttons: timeframe selector and theme (light/dark) toggle. No
asset-swap, metric-toggle, or free-form color controls.

**Export actions.** Per chart: GIF export, MP4 export, "copy embed" (`<iframe>` snippet). No PNG, no
`<script>`-tag embed.

**Attribution footer.** Every rendered chart and export carries: "Zimmer . Powered by CoinGecko API"
(hyperlinked to coingecko.com/en/api) when the chart used general CoinGecko endpoints, or "Zimmer . Powered
by GeckoTerminal" (hyperlinked to geckoterminal.com, with the official GeckoTerminal/Gecko icon) when it
used on-chain endpoints. Use the real brand-kit SVG/PNG logo (see RESOURCES.md), never a screenshot of a
sample image. One line only — don't stack both when only one source was used.

**Wallet connect.** Solana wallet-adapter button (Phantom/Solflare) in the header — account/auth and the
paywall gate.

**Usage indicator.** Persistent counter of free generations remaining out of 3.

**Limit-hit modal.** Two options, no default pre-selected: (A) bring your own LLM key to keep generating,
no payment; (B) pay via Solana to keep generating on Zimmer's own model.

**Decline responses.** When the backend can't answer from CoinGecko/GeckoTerminal data, render it as a
normal chat message — not an error state.
