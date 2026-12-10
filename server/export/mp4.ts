/**
 * Real H.264 MP4 export.
 *
 * Frames are rendered from the shared SVG chart (the same artwork the site
 * shows) at 1920×1080, then piped as raw RGBA into ffmpeg/libx264. The result
 * carries axes, legend, labels, the Zimmer wordmark and the source attribution.
 *
 * ffmpeg resolution order: FFMPEG_PATH -> bundled @ffmpeg-installer -> PATH.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

import { renderChartSvg } from './chart-svg.ts'
import { composeOverlay, composeReveal, rasterizeSvg } from './raster.ts'

// 720p/24fps is plenty for a chart clip and keeps inline generation fast enough
// for the chat request (Railway's edge returns 502 when a request stalls).
const W = 1280
const H = 720
const FPS = 24
const FRAMES = 48
const REVEAL = 0.8

const require = createRequire(import.meta.url)

let cachedFfmpeg: string | null = null

export function resolveFfmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  if (cachedFfmpeg) return cachedFfmpeg
  try {
    const installer = require('@ffmpeg-installer/ffmpeg')
    if (installer?.path && existsSync(installer.path)) {
      cachedFfmpeg = installer.path
      return cachedFfmpeg
    }
  } catch {
    /* fall through to PATH */
  }
  cachedFfmpeg = 'ffmpeg'
  return cachedFfmpeg
}

/** @param {any} chart full chart spec (falls back to `{ values }` for tests) */
export async function renderMp4(
  chart: any = {},
  attribution?: any,
  opts: { width?: number; height?: number; frames?: number; fps?: number } = {},
): Promise<Buffer> {
  const width = opts.width ?? W
  const height = opts.height ?? H
  const frames = opts.frames ?? FRAMES
  const fps = opts.fps ?? FPS
  const ffmpeg = resolveFfmpegPath()
  const dir = await mkdtemp(join(tmpdir(), 'zimmer-mp4-'))
  const out = join(dir, 'chart.mp4')

  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-f', 'rawvideo',
    '-pixel_format', 'rgba',
    '-video_size', `${width}x${height}`,
    '-framerate', String(fps),
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-profile:v', 'high',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-an',
    out,
  ]

  try {
    const proc = spawn(ffmpeg, args, { stdio: ['pipe', 'ignore', 'pipe'] })
    let stderr = ''
    proc.stderr?.on('data', (chunk) => {
      if (stderr.length < 4000) stderr += String(chunk)
    })

    const exited = new Promise<void>((resolve, reject) => {
      proc.once('error', (err) => reject(humanize(err, ffmpeg)))
      proc.once('close', (code) => {
        if (code === 0) resolve()
        else reject(new Error(`ffmpeg exited ${code}: ${stderr.trim().slice(0, 500) || 'no output'}`))
      })
    })

    const background = rasterizeSvg(
      renderChartSvg(chart, attribution, { layer: 'background', width, height }),
      width,
      '#fcfbfc',
    )
    const series = rasterizeSvg(renderChartSvg(chart, attribution, { layer: 'series', width, height }), width)
    const race = chart?.kind === 'bar' && Array.isArray(chart?.frames) && chart.frames.length > 1

    for (let frame = 0; frame < frames; frame++) {
      const t = frame / (frames - 1)
      const reveal = Math.min(1, t / REVEAL)
      let rgba: Uint8Array
      if (race) {
        const stepped = rasterizeSvg(
          renderChartSvg(chart, attribution, {
            layer: 'series',
            progress: easeOutCubic(reveal),
            width,
            height,
          }),
          width,
        )
        rgba = composeOverlay(background, stepped)
      } else {
        rgba = composeReveal(background, series, easeOutCubic(reveal))
      }
      const pixels = Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength)
      await writeFrame(proc, pixels)
    }
    proc.stdin.end()
    await exited

    const mp4 = await readFile(out)
    if (!isMp4(mp4)) throw new Error('ffmpeg produced an invalid MP4')
    return mp4
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function writeFrame(proc: any, pixels: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (proc.exitCode !== null || proc.stdin.destroyed) {
      reject(new Error('ffmpeg closed before the last frame'))
      return
    }
    if (proc.stdin.write(pixels)) {
      resolve()
      return
    }
    const cleanup = () => {
      proc.stdin.off('drain', onDrain)
      proc.off('close', onClose)
    }
    const onDrain = () => {
      cleanup()
      resolve()
    }
    const onClose = () => {
      cleanup()
      reject(new Error('ffmpeg closed while writing frames'))
    }
    proc.stdin.once('drain', onDrain)
    proc.once('close', onClose)
  })
}

function humanize(err: NodeJS.ErrnoException, ffmpeg: string) {
  if (err.code === 'ENOENT') {
    return new Error(
      `MP4 encoder not found (${ffmpeg}). Install ffmpeg, set FFMPEG_PATH, or keep @ffmpeg-installer installed.`,
    )
  }
  return err
}

export function isMp4(buf: Buffer) {
  return Buffer.isBuffer(buf) && buf.length > 12 && buf.toString('ascii', 4, 8) === 'ftyp'
}

export function isGif(buf: Buffer) {
  return Buffer.isBuffer(buf) && buf.length > 6 && buf.subarray(0, 6).toString('ascii').startsWith('GIF8')
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3
}
