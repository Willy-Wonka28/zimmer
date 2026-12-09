/** SVG → RGBA raster, used by both GIF and MP4 encoders. */
import { Resvg } from '@resvg/resvg-js'

import { CHART_LAYOUT } from './chart-svg.ts'

export type Raster = {
  width: number
  height: number
  /** Flat RGBA bytes, ready for gifenc or ffmpeg rawvideo. */
  pixels: Uint8Array
}

export function rasterizeSvg(svg: string, width: number, background?: string): Raster {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    ...(background ? { background } : {}),
    font: {
      loadSystemFonts: true,
      defaultFontFamily: 'Inter',
    },
  })
  const rendered = resvg.render()
  return {
    width: rendered.width,
    height: rendered.height,
    pixels: rendered.pixels,
  }
}

/**
 * Blit a transparent overlay onto the static chart. Used for frame-stepped
 * charts (bar race) whose artwork changes rather than being wiped in.
 */
export function composeOverlay(background: Raster, overlay: Raster): Uint8Array {
  const out = new Uint8Array(background.pixels)
  const src = overlay.pixels
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3]
    if (a === 0) continue
    if (a === 255) {
      out[i] = src[i]
      out[i + 1] = src[i + 1]
      out[i + 2] = src[i + 2]
      out[i + 3] = 255
    } else {
      const af = a / 255
      out[i] = Math.round(src[i] * af + out[i] * (1 - af))
      out[i + 1] = Math.round(src[i + 1] * af + out[i + 1] * (1 - af))
      out[i + 2] = Math.round(src[i + 2] * af + out[i + 2] * (1 - af))
      out[i + 3] = 255
    }
  }
  return out
}

/**
 * Compose the static chart with its series layer, revealing the series left to
 * right. Rasterising two layers once is far cheaper than re-rendering the whole
 * SVG for every animation frame.
 */
export function composeReveal(background: Raster, series: Raster, progress: number): Uint8Array {
  const width = background.width
  const height = background.height
  const out = new Uint8Array(background.pixels)
  const scale = width / 1280
  const x0 = Math.floor(CHART_LAYOUT.left * scale)
  const x1 = Math.ceil(CHART_LAYOUT.right * scale)
  const y0 = Math.floor(CHART_LAYOUT.top * scale)
  const y1 = Math.ceil(CHART_LAYOUT.bottom * scale)
  const revealX = Math.max(x0, Math.min(x1, Math.round(x0 + (x1 - x0) * progress)))
  const src = series.pixels

  for (let y = y0; y < y1; y++) {
    let i = (y * width + x0) * 4
    for (let x = x0; x < revealX; x++, i += 4) {
      const a = src[i + 3]
      if (a === 0) continue
      if (a === 255) {
        out[i] = src[i]
        out[i + 1] = src[i + 1]
        out[i + 2] = src[i + 2]
        out[i + 3] = 255
      } else {
        const af = a / 255
        out[i] = Math.round(src[i] * af + out[i] * (1 - af))
        out[i + 1] = Math.round(src[i + 1] * af + out[i + 1] * (1 - af))
        out[i + 2] = Math.round(src[i + 2] * af + out[i + 2] * (1 - af))
        out[i + 3] = 255
      }
    }
  }
  return out
}

