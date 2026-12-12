/**
 * Durable state for the single-server deployment.
 *
 * When DATA_DIR is set (for example the Railway volume mounted at /data),
 * accounts, spent payment signatures, and finished chart artifacts survive
 * restarts. With no DATA_DIR everything stays in memory, which keeps tests and
 * local `npm run dev` free of disk writes.
 *
 * State is a small JSON document written atomically (tmp + rename). Chart
 * binaries (GIF/MP4) live beside it under `artifacts/`, so embed links keep
 * working after a redeploy without keeping megabytes of media in memory.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RENDER_VERSION } from '../shared/chart-renderer.ts'

type StoredArtifact = {
  chart: any
  attribution: any
  refresh?: any
  createdAt: number
  exportVersion?: string
  hasGif: boolean
  hasMp4: boolean
}

type State = {
  accounts: Record<string, any>
  usedSignatures: string[]
  artifacts: Record<string, StoredArtifact>
}

const EMPTY: State = { accounts: {}, usedSignatures: [], artifacts: {} }

function cloneEmpty(): State {
  return { accounts: {}, usedSignatures: [], artifacts: {} }
}

export function createPersistence({ dataDir }: { dataDir?: string } = {}) {
  const enabled = Boolean(dataDir)
  const root = dataDir ? dataDir : ''
  const stateFile = root ? join(root, 'state.json') : ''
  const artifactsDir = root ? join(root, 'artifacts') : ''

  if (enabled) {
    mkdirSync(artifactsDir, { recursive: true })
  }

  let state: State = enabled ? loadState(stateFile) : cloneEmpty()

  const save = () => {
    if (!enabled) return
    const tmp = `${stateFile}.tmp`
    writeFileSync(tmp, JSON.stringify(state))
    renameSync(tmp, stateFile)
  }

  return {
    enabled,
    stateFile,
    artifactsDir,
    get state() {
      return state
    },

    saveAccounts(accounts: Record<string, any>) {
      state.accounts = accounts
      save()
    },

    usedSignatures(): string[] {
      return [...state.usedSignatures]
    },

    addSignature(signature: string) {
      if (!state.usedSignatures.includes(signature)) {
        state.usedSignatures.push(signature)
        save()
      }
    },

    writeArtifact(id: string, artifact: { chart: any; attribution: any; refresh?: any; gif?: Buffer; mp4?: Buffer | null; exportVersion?: string }) {
      const safe = safeId(id)
      if (!enabled) return
      const meta: StoredArtifact = {
        chart: artifact.chart,
        attribution: artifact.attribution,
        ...(artifact.refresh ? { refresh: artifact.refresh } : {}),
        createdAt: Date.now(),
        exportVersion: artifact.exportVersion,
        hasGif: Buffer.isBuffer(artifact.gif),
        hasMp4: Buffer.isBuffer(artifact.mp4),
      }
      if (artifact.gif) writeFileSync(join(artifactsDir, `${safe}.gif`), artifact.gif)
      if (artifact.mp4) writeFileSync(join(artifactsDir, `${safe}.mp4`), artifact.mp4)
      state.artifacts[safe] = meta
      save()
    },

    readArtifact(id: string): { chart: any; attribution: any; refresh?: any; gif?: Buffer; mp4?: Buffer; exportVersion?: string } | null {
      const safe = safeId(id)
      const meta = state.artifacts[safe]
      if (!meta) return null
      const gifPath = join(artifactsDir, `${safe}.gif`)
      const mp4Path = join(artifactsDir, `${safe}.mp4`)
      return {
        chart: meta.chart,
        attribution: meta.attribution,
        ...(meta.refresh ? { refresh: meta.refresh } : {}),
        exportVersion: meta.exportVersion,
        ...(meta.exportVersion===RENDER_VERSION && meta.hasGif && existsSync(gifPath) ? { gif: readFileSync(gifPath) } : {}),
        ...(meta.exportVersion===RENDER_VERSION && meta.hasMp4 && existsSync(mp4Path) ? { mp4: readFileSync(mp4Path) } : {}),
      }
    },
  }
}

function loadState(file: string): State {
  try {
    if (!existsSync(file)) return cloneEmpty()
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return {
      accounts: parsed?.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      usedSignatures: Array.isArray(parsed?.usedSignatures) ? parsed.usedSignatures.map(String) : [],
      artifacts: parsed?.artifacts && typeof parsed.artifacts === 'object' ? parsed.artifacts : {},
    }
  } catch {
    // A corrupt file should not stop the server from booting.
    return cloneEmpty()
  }
}

function safeId(id: string) {
  return String(id).replace(/[^a-zA-Z0-9_-]/g, '')
}
