/**
 * Auto-insight: compute the delta / extreme / anomaly in code FIRST.
 *
 * The LLM receives only the already-computed numbers — never the raw series —
 * so it can phrase a claim but can never be the source of one.
 */

export function computeInsight(series) {
  if (!Array.isArray(series) || series.length < 2) {
    throw new Error('computeInsight requires at least two numeric points')
  }
  if (!series.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new Error('series must contain only finite numbers')
  }

  const first = series[0]
  const last = series[series.length - 1]
  const delta = last - first
  const deltaPct = first === 0 ? null : (delta / first) * 100

  let max = series[0]
  let maxIndex = 0
  let min = series[0]
  let minIndex = 0
  for (let i = 1; i < series.length; i++) {
    if (series[i] > max) {
      max = series[i]
      maxIndex = i
    }
    if (series[i] < min) {
      min = series[i]
      minIndex = i
    }
  }

  const mean = series.reduce((a, b) => a + b, 0) / series.length
  const useMax = Math.abs(max - mean) >= Math.abs(min - mean)
  const extreme = useMax ? max : min
  const extremeIndex = useMax ? maxIndex : minIndex
  const direction = useMax ? 'high' : 'low'
  const variance = series.reduce((a, b) => a + (b - mean) ** 2, 0) / series.length
  const stdev = Math.sqrt(variance)
  const zScore = stdev === 0 ? 0 : (last - mean) / stdev

  return {
    first,
    last,
    delta,
    deltaPct: deltaPct === null ? null : round(deltaPct, 2),
    direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'unchanged',
    extreme,
    extremeIndex,
    extremeDirection: direction,
    mean: round(mean, 4),
    stdev: round(stdev, 4),
    zScore: round(zScore, 2),
    /** Sharp move flag: candlestick path passes only this boolean to the LLM. */
    sharpMove: (deltaPct !== null && Math.abs(deltaPct) >= 10) || Math.abs(zScore) >= 2,
  }
}

/**
 * Build the caption prompt from a computed insight only.
 * @param {(i:object)=>string} template
 * @param {object} insight output of computeInsight
 */
export function buildInsightPrompt(template, insight) {
  const allowed = {
    deltaPct: insight.deltaPct,
    direction: insight.direction,
    extreme: insight.extreme,
    extremeDirection: insight.extremeDirection,
    sharpMove: insight.sharpMove,
    zScore: insight.zScore,
  }
  return template(allowed)
}

/** Default caption instruction. Placeholders are filled from computed values. */
export const CAPTION_TEMPLATE = (i) =>
  `Write one sentence (max 20 words) describing this move. ` +
  `Move: ${i.deltaPct >= 0 ? '+' : ''}${i.deltaPct}% (${i.direction}). ` +
  `Most extreme value: ${i.extreme} (${i.extremeDirection}). ` +
  `Sharp move: ${i.sharpMove ? 'yes' : 'no'}. ` +
  `Do not invent any other numbers.`

function round(n, places) {
  const f = 10 ** places
  return Math.round(n * f) / f
}
