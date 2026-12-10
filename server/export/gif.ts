/**
 * Animated GIF export.
 *
 * Frames come from the shared SVG chart renderer, not a generic bar stub, so
 * the GIF is the same chart the site draws (axes, legend, labels, attribution).
 * gifenc supplies a 256-colour palette; ffmpeg is not required for GIF.
 */
import gifenc from 'gifenc'

import { renderChartSvg } from './chart-svg.ts'
import { composeOverlay, composeReveal, rasterizeSvg } from './raster.ts'

const { GIFEncoder, applyPalette, quantize } = gifenc as {
  GIFEncoder: (options?: any) => any
  applyPalette: (rgba: Uint8Array, palette: number[][], format?: string) => Uint8Array
  quantize: (rgba: Uint8Array, maxColors: number, options?: any) => number[][]
}

// Sized for an embeddable card: crisp at 720px without spending >10s of CPU on
// every first render (the /api/chat request has to answer inside proxy limits).
const GIF_WIDTH = 640
const GIF_FPS = 10
const GIF_FRAMES = 20

/** @param {any} chart full chart spec (falls back to `{ values }` for tests) */
export function renderGif(chart: any = {}, attribution?: any, opts: { width?: number; frames?: number; fps?: number } = {}) {
  const width = opts.width ?? GIF_WIDTH
  const frames = opts.frames ?? GIF_FRAMES
  const fps = opts.fps ?? GIF_FPS
  const delay = Math.round(1000 / fps)

  // Rasterise the static chart and the series once; animate by masking the
  // series layer. This keeps export fast and the artwork crisp.
  const background = rasterizeSvg(renderChartSvg(chart, attribution, { layer: 'background' }), width, '#fcfbfc')
  const series = rasterizeSvg(renderChartSvg(chart, attribution, { layer: 'series' }), width)
  const finalPixels = composeReveal(background, series, 1)
  // A bar race changes its artwork each frame; a wipe would show only the last
  // frame. Step through the race frames instead.
  const race = chart?.kind === 'bar' && Array.isArray(chart?.frames) && chart.frames.length > 1
  const palette = quantize(finalPixels, 256, { format: 'rgb565' })
  const gif = GIFEncoder()

  for (let i = 0; i < frames; i++) {
    const t = i / (frames - 1)
    // Hold the finished chart for the last ~15% of the clip.
    const reveal = Math.min(1, t / 0.85)
    let pixels: Uint8Array
    if (i === frames - 1) {
      pixels = finalPixels
    } else if (race) {
      const stepped = rasterizeSvg(
        renderChartSvg(chart, attribution, { layer: 'series', progress: easeOutCubic(reveal) }),
        width,
      )
      pixels = composeOverlay(background, stepped)
    } else {
      pixels = composeReveal(background, series, easeOutCubic(reveal))
    }
    const index = applyPalette(pixels, palette, 'rgb565')
    gif.writeFrame(index, background.width, background.height, { palette, delay, repeat: 0 })
  }

  gif.finish()
  return Buffer.from(gif.bytes())
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3
}

/**
 * Legacy low-level encoder retained for direct byte-level tests.
 * `renderGif` no longer uses it.
 */
const W = 320
const H = 180
const PALETTE = [
  [0xfc, 0xfb, 0xfc],
  [0x0e, 0x11, 0x16],
  [0x35, 0x54, 0xf5],
  [0x0f, 0x9f, 0x78],
]

export function encodeGif(frames, delayCs = 8, loop = 0) {
  const out = []
  const bytes = (...b) => out.push(...b)
  const u16 = (v) => out.push(v & 0xff, (v >> 8) & 0xff)

  for (const c of 'GIF89a') bytes(c.charCodeAt(0))
  u16(W)
  u16(H)
  bytes(0xf1)
  bytes(0)
  bytes(0)

  for (let i = 0; i < 4; i++) {
    const c = PALETTE[i] ?? [0, 0, 0]
    bytes(c[0], c[1], c[2])
  }

  bytes(0x21, 0xff, 0x0b)
  for (const c of 'NETSCAPE2.0') bytes(c.charCodeAt(0))
  bytes(0x03, 0x01)
  u16(loop)
  bytes(0x00)

  for (const frame of frames) {
    bytes(0x21, 0xf9, 0x04, 0x00)
    u16(delayCs)
    bytes(0x00, 0x00)

    bytes(0x2c)
    u16(0)
    u16(0)
    u16(W)
    u16(H)
    bytes(0x00)

    const data = lzwEncode(frame, 2)
    bytes(0x02)
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255)
      bytes(chunk.length)
      for (const b of chunk) bytes(b)
    }
    bytes(0x00)
  }

  bytes(0x3b)
  return Buffer.from(out)
}

export function lzwEncode(indices, minCodeSize) {
  const clear = 1 << minCodeSize
  const eoi = clear + 1
  const bytes = []
  let bitBuf = 0
  let bitCount = 0

  const emit = (code, size) => {
    bitBuf |= code << bitCount
    bitCount += size
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff)
      bitBuf >>= 8
      bitCount -= 8
    }
  }

  let dict
  let next
  let codeSize
  const reset = () => {
    dict = new Map()
    for (let i = 0; i < clear; i++) dict.set(String(i), i)
    next = eoi + 1
    codeSize = minCodeSize + 1
  }

  reset()
  emit(clear, codeSize)

  if (indices.length === 0) {
    emit(eoi, codeSize)
    if (bitCount > 0) bytes.push(bitBuf & 0xff)
    return Uint8Array.from(bytes)
  }

  let cur = String(indices[0])
  for (let i = 1; i < indices.length; i++) {
    const sym = indices[i]
    const seq = `${cur},${sym}`
    if (dict.has(seq)) {
      cur = seq
    } else {
      emit(dict.get(cur), codeSize)
      if (next < 4096) {
        dict.set(seq, next++)
        if (next > 1 << codeSize && codeSize < 12) codeSize++
      } else {
        emit(clear, codeSize)
        reset()
      }
      cur = String(sym)
    }
  }

  emit(dict.get(cur), codeSize)
  emit(eoi, codeSize)
  if (bitCount > 0) bytes.push(bitBuf & 0xff)
  return Uint8Array.from(bytes)
}
