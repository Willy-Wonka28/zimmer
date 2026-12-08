/**
 * Real H.264 MP4 export.
 *
 * Frames are rasterised in-process (animated line/area reveal, same series the
 * chart uses) and piped as raw RGB into ffmpeg, which encodes H.264/AAC-free
 * video with libx264 and writes a fast-start MP4. Encoding is one short clip
 * per chart and is cached by the HTTP artifact store, so it is not per-request
 * server load.
 *
 * ffmpeg resolution order: FFMPEG_PATH -> bundled @ffmpeg-installer -> PATH.
 */
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

const W = 640
const H = 360
const FPS = 24
const FRAMES = 56

const BG = [252, 251, 252]
const GRID = [231, 230, 236]
const LINE = [53, 84, 245]
const DOT = [15, 159, 120]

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

/** @param {{values?: number[]}} chart */
export async function renderMp4(chart: { values?: number[] } = {}): Promise<Buffer> {
  const values = normalizeValues(chart.values)
  const ffmpeg = resolveFfmpegPath()
  const dir = await mkdtemp(join(tmpdir(), 'zimmer-mp4-'))
  const out = join(dir, 'chart.mp4')

  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-f', 'rawvideo',
    '-pixel_format', 'rgb24',
    '-video_size', `${W}x${H}`,
    '-framerate', String(FPS),
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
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

    for (let frame = 0; frame < FRAMES; frame++) {
      // Hold the finished chart for the last few frames.
      const t = Math.min(1, frame / (FRAMES - 9))
      const pixels = renderFrame(values, easeOutCubic(t))
      if (!proc.stdin.write(pixels)) await once(proc.stdin, 'drain')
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

function normalizeValues(values?: number[]) {
  const clean = Array.isArray(values) ? values.filter((v) => typeof v === 'number' && Number.isFinite(v)) : []
  if (clean.length >= 2) return clean
  if (clean.length === 1) return [clean[0], clean[0]]
  return [3, 5, 4, 7, 6, 9, 8, 11]
}

function renderFrame(values: number[], progress: number) {
  const buf = Buffer.alloc(W * H * 3)
  fillBackground(buf)

  const left = 42
  const right = W - 30
  const top = 34
  const bottom = H - 34
  const plotW = right - left
  const plotH = bottom - top

  // Chart grid.
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(top + (plotH * i) / 4)
    hline(buf, left, right, y, GRID, 0.9)
  }

  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const n = values.length
  const pts = values.map((value, i) => ({
    x: left + (plotW * i) / (n - 1),
    y: bottom - ((value - min) / span) * (plotH * 0.86) - plotH * 0.07,
  }))

  const reveal = progress * (n - 1)
  const whole = Math.min(n - 1, Math.floor(reveal))
  const frac = Math.max(0, Math.min(1, reveal - whole))
  const partial =
    whole < n - 1
      ? {
          x: pts[whole].x + (pts[whole + 1].x - pts[whole].x) * frac,
          y: pts[whole].y + (pts[whole + 1].y - pts[whole].y) * frac,
        }
      : pts[n - 1]

  const visible = pts.slice(0, whole + 1)
  if (whole < n - 1) visible.push(partial)

  // Soft area fill under the revealed line.
  const endX = Math.max(left, partial.x)
  for (let x = left; x <= endX; x++) {
    const y = yAtX(visible, x)
    for (let py = Math.ceil(y); py <= bottom; py++) blend(buf, x, py, LINE, 0.09)
  }

  // Baseline.
  hline(buf, left, right, bottom, GRID, 1)

  // Animated line.
  for (let i = 0; i < visible.length - 1; i++) {
    thickLine(buf, visible[i].x, visible[i].y, visible[i + 1].x, visible[i + 1].y, LINE, 3)
  }

  // Leading dot.
  disc(buf, partial.x, partial.y, 4.5, DOT)
  disc(buf, partial.x, partial.y, 2, BG)

  return buf
}

function yAtX(points: { x: number; y: number }[], x: number) {
  if (points.length === 0) return H - 34
  if (x <= points[0].x) return points[0].y
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (x <= b.x) {
      const t = (x - a.x) / (b.x - a.x || 1)
      return a.y + (b.y - a.y) * t
    }
  }
  return points[points.length - 1].y
}

function fillBackground(buf: Buffer) {
  for (let i = 0; i < buf.length; i += 3) {
    buf[i] = BG[0]
    buf[i + 1] = BG[1]
    buf[i + 2] = BG[2]
  }
}

function hline(buf: Buffer, x0: number, x1: number, y: number, color: number[], alpha = 1) {
  for (let x = x0; x <= x1; x++) blend(buf, x, y, color, alpha)
}

function thickLine(
  buf: Buffer,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: number[],
  width: number,
) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)))
  const r = width / 2
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t
    const ri = Math.ceil(r)
    for (let dy = -ri; dy <= ri; dy++) {
      for (let dx = -ri; dx <= ri; dx++) {
        const d = Math.hypot(dx, dy)
        if (d <= r) blend(buf, Math.round(x + dx), Math.round(y + dy), color, Math.min(1, r - d + 0.35))
      }
    }
  }
}

function disc(buf: Buffer, cx: number, cy: number, radius: number, color: number[]) {
  const r = Math.ceil(radius)
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.hypot(dx, dy) <= radius) blend(buf, Math.round(cx + dx), Math.round(cy + dy), color, 1)
    }
  }
}

function blend(buf: Buffer, x: number, y: number, color: number[], alpha: number) {
  if (x < 0 || y < 0 || x >= W || y >= H) return
  const i = (y * W + x) * 3
  const a = Math.max(0, Math.min(1, alpha))
  buf[i] = Math.round(buf[i] * (1 - a) + color[0] * a)
  buf[i + 1] = Math.round(buf[i + 1] * (1 - a) + color[1] * a)
  buf[i + 2] = Math.round(buf[i + 2] * (1 - a) + color[2] * a)
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3
}
