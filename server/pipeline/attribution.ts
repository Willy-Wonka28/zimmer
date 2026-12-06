/**
 * Attribution. Selected automatically from which tool(s) actually supplied the
 * chart's data. Never both sources, never neither.
 *
 * Wording is official and must not be reworded (see RESOURCES.md).
 */

const ATTRIBUTION = {
  coingecko: {
    source: 'coingecko',
    text: 'Zimmer; Powered by CoinGecko',
    href: 'https://www.coingecko.com/en/api',
    logo: {
      src: '/brand/powered-by-coingecko.avif',
      alt: 'Powered by CoinGecko',
      width: 276,
      height: 48,
    },
  },
  geckoterminal: {
    source: 'geckoterminal',
    text: 'Zimmer; Powered by GeckoTerminal',
    href: 'https://www.geckoterminal.com',
    logo: {
      src: '/brand/powered-by-coingecko.avif',
      alt: 'Powered by CoinGecko',
      width: 276,
      height: 48,
    },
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
    href: a.href,
    logo: { ...a.logo },
  }
}

/** The single footer line rendered on charts, exports and embeds. */
export function attributionFooter(flag) {
  return pickAttribution(flag).text
}

/** Validate that a rendered artifact carries exactly one correct attribution. */
export function assertSingleAttribution(html) {
  const hasCg = html.includes('Powered by CoinGecko')
  const hasGt = html.includes('Powered by GeckoTerminal')
  if (hasCg === hasGt) {
    throw new Error('artifact must carry exactly one attribution, never both or neither')
  }
  return hasCg ? 'coingecko' : 'geckoterminal'
}

export { ATTRIBUTION }
