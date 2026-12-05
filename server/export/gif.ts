/**
 * Minimal, dependency-free animated-GIF encoder.
 *
 * Produces a real GIF89a byte stream from a simple bar-frame renderer so the
 * export step is genuinely typed (magic bytes + valid LZW) without a browser
 * canvas. Stub chart data in, non-empty GIF out.
 */

const W = 320
const H = 180
const PALETTE = [
  [0xfc, 0xfb, 0xfc], // bg
  [0x0e, 0x11, 0x16], // ink
  [0x35, 0x54, 0xf5], // blue
  [0x0f, 0x9f, 0x78], // teal
]

/** @param {{values?: number[], title?: string}} chart */
export function renderGif(chart: { values?: number[]; title?: string } = {}) {
  const values = normalizeValues(chart.values)
  const frames = [renderFrame(values, 0.55), renderFrame(values, 1)]
  return encodeGif(frames, 2, 8)
}

function normalizeValues(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return [3, 5, 4, 7, 6, 9, 8]
  }
  return values.filter((v) => typeof v === 'number' && Number.isFinite(v))
}

function renderFrame(values, progress) {
  const idx = new Uint8Array(W * H)
  const max = Math.max(...values, 1)
  const n = Math.max(values.length, 1)
  const baseY = H - 22
  const gap = 10
  const bw = Math.max(6, Math.floor((W - 2 * 24 - gap * (n - 1)) / n))

  // baseline
  for (let x = 20; x < W - 20; x++) idx[baseY * W + x] = 1

  // bars, animated to `progress`
  for (let i = 0; i < n; i++) {
    const x0 = 24 + i * (bw + gap)
    const full = Math.round((values[i] / max) * (H - 60))
    const h = Math.max(1, Math.round(full * progress))
    const color = i % 2 === 0 ? 2 : 3
    for (let y = baseY - h; y < baseY; y++) {
      for (let x = x0; x < Math.min(x0 + bw, W - 20); x++) {
        if (y >= 0) idx[y * W + x] = color
      }
    }
  }
  return idx
}

/** @param {Uint8Array[]} frames @param {number} delayCs @param {number} loop */
export function encodeGif(frames, delayCs = 8, loop = 0) {
  const out = []
  const bytes = (...b) => out.push(...b)
  const u16 = (v) => out.push(v & 0xff, (v >> 8) & 0xff)

  // Header + logical screen descriptor
  for (const c of 'GIF89a') bytes(c.charCodeAt(0))
  u16(W)
  u16(H)
  bytes(0xf1) // global color table, 4 entries (2^(1+1))
  bytes(0) // background index
  bytes(0) // aspect ratio

  // Global color table (4 * 3 bytes)
  for (let i = 0; i < 4; i++) {
    const c = PALETTE[i] ?? [0, 0, 0]
    bytes(c[0], c[1], c[2])
  }

  // Netscape looping extension
  bytes(0x21, 0xff, 0x0b)
  for (const c of 'NETSCAPE2.0') bytes(c.charCodeAt(0))
  bytes(0x03, 0x01)
  u16(loop)
  bytes(0x00)

  for (const frame of frames) {
    // Graphic control extension
    bytes(0x21, 0xf9, 0x04, 0x00)
    u16(delayCs)
    bytes(0x00, 0x00)

    // Image descriptor
    bytes(0x2c)
    u16(0)
    u16(0)
    u16(W)
    u16(H)
    bytes(0x00)

    // LZW-compressed image data
    const data = lzwEncode(frame, 2)
    bytes(0x02) // min code size
    for (let i = 0; i < data.length; i += 255) {
      const chunk = data.slice(i, i + 255)
      bytes(chunk.length)
      for (const b of chunk) bytes(b)
    }
    bytes(0x00)
  }

  bytes(0x3b) // trailer
  return Buffer.from(out)
}

/** Standard GIF LZW encoder (LSB-first var-width codes). */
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
