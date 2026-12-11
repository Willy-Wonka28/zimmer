/**
 * Source-accurate attribution. Exactly one official source per chart.
 *
 * Both data classes render the same official CoinGecko API lockup image so the
 * footer looks consistent everywhere. Only the descriptive prefix changes:
 *   - market data -> "Powered by"
 *   - on-chain data -> "On-chain data provided by"
 * The full text is kept in `text` for exports, tests and single-attribution
 * checks. `prefix` is what the UI/export render before the lockup image.
 */
const API_LOCKUP = {
  src: '/brand/coingecko-api-lockup.svg',
  alt: 'CoinGecko API',
  width: 1000,
  height: 182,
}

const ATTRIBUTION = {
  coingecko: {
    source: 'coingecko',
    text: 'Zimmer; Powered by CoinGecko API',
    prefix: 'Powered by',
    href: 'https://www.coingecko.com/en/api',
    style: 'logo',
    logo: API_LOCKUP,
  },
  geckoterminal: {
    source: 'geckoterminal',
    text: 'Zimmer; On-chain data provided by CoinGecko API',
    prefix: 'On-chain data provided by',
    href: 'https://www.coingecko.com/en/api',
    style: 'logo',
    logo: API_LOCKUP,
  },
}

const ALIASES = {
  coingecko: 'coingecko',
  'coin-gecko': 'coingecko',
  cg: 'coingecko',
  general: 'coingecko',
  geckoterminal: 'geckoterminal',
  'gecko-terminal': 'geckoterminal',
  gt: 'geckoterminal',
  onchain: 'geckoterminal',
  'on-chain': 'geckoterminal',
}

/**
 * Resolve attribution from the data-source flag set by the fetch layer.
 * @param {'coingecko'|'geckoterminal'|string} flag
 */
export function pickAttribution(flag) {
  const key = ALIASES[String(flag ?? '').toLowerCase()]
  if (!key) {
    throw new Error(`unknown data-source flag: ${String(flag)}`)
  }
  const a = ATTRIBUTION[key]
  // Defensive: an attribution must have exactly one source, one text, one href.
  return {
    source: a.source,
    text: a.text,
    prefix: a.prefix,
    href: a.href,
    style: a.style,
    logo: a.logo ? { ...a.logo } : null,
  }
}

/** The single footer line rendered on charts, exports and embeds. */
export function attributionFooter(flag) {
  return pickAttribution(flag).text
}

/** Validate that a rendered artifact carries exactly one correct attribution. */
export function assertSingleAttribution(html) {
  const hasCg = html.includes('Powered by CoinGecko API')
  const hasGt = html.includes('On-chain data provided by CoinGecko API')
  if (hasCg === hasGt) {
    throw new Error('artifact must carry exactly one attribution, never both or neither')
  }
  return hasCg ? 'coingecko' : 'geckoterminal'
}

export { ATTRIBUTION, API_LOCKUP }
