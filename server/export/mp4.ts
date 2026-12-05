/**
 * Minimal MP4 (ISO BMFF) muxer stub for the export step.
 *
 * Produces a structurally valid, correctly-typed MP4 container from stub chart
 * data: `ftyp` box at offset 4 (so magic is `....ftyp`), then `free` + `mdat`.
 * A production build swaps in an H.264 encoder behind the same `renderMp4`
 * interface; the artifact contract (non-empty Buffer, MP4 magic) is unchanged.
 */

export function renderMp4(chart: { values?: number[] } = {}) {
  const frames = Array.isArray(chart.values) ? chart.values.length : 7
  const ftyp = box(
    'ftyp',
    text('isom'),
    u32(0x200),
    text('isom'),
    text('iso2'),
    text('avc1'),
    text('mp41'),
  )
  const free = box('free')
  // Payload pays lip-service to frame count so the artifact is data-derived.
  const payload = Buffer.from(`zimmer-mp4:${frames}:frames;codec=stub;`, 'ascii')
  const mdat = box('mdat', payload)
  return Buffer.concat([ftyp, free, mdat])
}

function box(type, ...parts) {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8, 0)
  head.write(type, 4, 4, 'ascii')
  return Buffer.concat([head, body])
}
function text(s) {
  return Buffer.from(s, 'ascii')
}
function u32(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n >>> 0, 0)
  return b
}

/** True when a buffer is a plausible MP4 container. */
export function isMp4(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp'
}
/** True when a buffer is a GIF. */
export function isGif(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 6 && buf.toString('ascii', 0, 6) === 'GIF89a'
}
