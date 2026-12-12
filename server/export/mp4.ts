/**
 * Real H.264 MP4 export.
 *
 * Frames are rendered from the shared SVG chart (the same artwork the site
 * shows) at 1280×720, then piped as raw RGBA into ffmpeg/libx264. The result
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

import { createFrameSource } from './frames.ts'

// 720p/24fps is plenty for a chart clip and keeps inline generation fast enough
// for the chat request (Railway's edge returns 502 when a request stalls).
const W = 1280
const FPS = 24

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
  const width=opts.width??W
  const source=createFrameSource(chart,attribution,width)
  const height=source.height
  if(width%2||height%2||(opts.height!==undefined&&opts.height!==height))throw new Error('MP4 export requires an even 16:9 canvas')
  const fps=opts.fps??FPS
  // Dynamic frames carry different bar ranks or growing circles. Rasterize
  // those at 15fps and encode a 24fps stream by duplicating frames. Ordinary
  // charts reuse two cached raster layers and render at the full frame rate.
  const inputFps=opts.fps??(source.dynamic?15:FPS)
  const frames=opts.frames??Math.round(source.duration/1000*inputFps)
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
    '-framerate', String(inputFps),
    '-i', 'pipe:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-threads', '1',
    '-r', String(fps),
    '-crf', '23',
    '-profile:v', 'high',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-an',
    out,
  ]

  let proc:ReturnType<typeof spawn>|undefined
  let timeout:ReturnType<typeof setTimeout>|undefined
  try {
    proc=spawn(ffmpeg,args,{stdio:['pipe','ignore','pipe']})
    const child=proc
    timeout=setTimeout(()=>child.kill('SIGKILL'),50_000)
    let stderr=''
    child.stderr?.on('data',chunk=>{if(stderr.length<4000)stderr+=String(chunk)})
    // A closed stdin is propagated via the write callback; avoid unhandled
    // EPIPE events while the child exits or is timed out.
    child.stdin?.on('error',()=>{})
    const exited=new Promise<void>((resolve,reject)=>{
      child.once('error',err=>reject(humanize(err,ffmpeg)))
      child.once('close',code=>code===0?resolve():reject(new Error(`ffmpeg exited ${code}: ${stderr.trim().slice(0,500)||'no output'}`)))
    })
    void exited.catch(()=>{})
    for(let i=0;i<frames;i++){
      const rgba=source.frame(frames===1?1:i/(frames-1))
      await writeFrame(child,Buffer.from(rgba.buffer,rgba.byteOffset,rgba.byteLength))
    }
    child.stdin?.end()
    await exited

    const mp4 = await readFile(out)
    if (!isMp4(mp4)) throw new Error('ffmpeg produced an invalid MP4')
    return mp4
  } finally {
    if(timeout)clearTimeout(timeout)
    if(proc&&proc.exitCode===null)proc.kill('SIGKILL')
    await rm(dir, { recursive: true, force: true })
  }
}

function writeFrame(proc:any,pixels:Buffer):Promise<void>{
  return new Promise((resolve,reject)=>{
    if(proc.exitCode!==null||!proc.stdin||proc.stdin.destroyed){reject(new Error('ffmpeg closed before the last frame'));return}
    proc.stdin.write(pixels,(err?:Error|null)=>err?reject(err):resolve())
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

