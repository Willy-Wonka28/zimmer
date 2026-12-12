/**
 * Animated GIF export.
 *
 * Frames come from the shared SVG chart renderer, not a generic bar stub, so
 * the GIF is the same chart the site draws (axes, legend, labels, attribution).
 * gifenc supplies a 256-colour palette; ffmpeg is not required for GIF.
 */
import gifenc from 'gifenc'

import { createFrameSource } from './frames.ts'

const { GIFEncoder, applyPalette, quantize } = gifenc

/** 640px / 10 fps, matching the common 2s or 6s animation timeline. */
export function renderGif(chart: any = {}, attribution?: any, opts: { width?: number; frames?: number; fps?: number } = {}) {
  const width=opts.width??640, fps=opts.fps??10
  const source=createFrameSource(chart,attribution,width)
  const frames=opts.frames??Math.round(source.duration/1000*fps)
  const delay=Math.round(1000/fps)
  const palette=quantize(source.final,256,{format:'rgb565'}),gif=GIFEncoder()
  for(let i=0;i<frames;i++){
    const pixels=source.frame(frames===1?1:i/(frames-1))
    gif.writeFrame(applyPalette(pixels,palette,'rgb565'),source.width,source.height,{palette,delay,repeat:0})
  }
  gif.finish()
  return Buffer.from(gif.bytes())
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
