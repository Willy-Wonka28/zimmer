/**
 * Embed snippet. `<iframe>` only — there is no script-tag embed path in this
 * codebase and none may be added (SPEC don'ts).
 */
import { pickAttribution } from '../pipeline/attribution.ts'

const DEFAULT_BASE = 'https://zimmer.chat'

/**
 * @param {string} chartId
 * @param {{ base?: string, width?: number, height?: number, source?: string }} [opts]
 */
export function buildEmbedSnippet(
  chartId: string,
  opts: { base?: string; width?: number; height?: number; source?: string } = {},
) {
  if (typeof chartId !== 'string' || chartId.trim() === '') {
    throw new Error('chartId is required')
  }
  if (/["'<>\s]/.test(chartId)) {
    throw new Error('chartId contains unsafe characters')
  }
  const base = (opts.base ?? process.env.PUBLIC_BASE_URL ?? DEFAULT_BASE).replace(/\/+$/, '')
  const width = opts.width ?? 640
  const height = opts.height ?? 440
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('width/height must be positive integers')
  }
  // Validate the source flag so the embed always carries exactly one attribution.
  if (opts.source !== undefined) pickAttribution(opts.source)

  return (
    `<iframe src="${base}/e/${encodeURIComponent(chartId)}" ` +
    `width="${width}" height="${height}" frameborder="0" loading="lazy" ` +
    `title="Zimmer chart" sandbox="allow-scripts allow-same-origin"></iframe>`
  )
}

/** Assert a snippet is iframe-only. Throws if a script embed is present. */
export function assertIframeOnly(snippet: string) {
  if (typeof snippet !== 'string' || !/<iframe\b/i.test(snippet)) {
    throw new Error('embed must be an <iframe>')
  }
  const scriptTag = new RegExp('<' + 'script\\b', 'i')
  if (scriptTag.test(snippet) || /javascript:/i.test(snippet)) {
    throw new Error('script embeds are forbidden')
  }
  return true
}
