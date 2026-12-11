/**
 * HTTP front door: website chat API + export + embed + MCP JSON-RPC endpoint.
 * Dependency-free (Node http). All business logic stays in the shared pipeline.
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createPipeline } from './pipeline/pipeline.ts'
import { log, mask, preview } from './logger.ts'
import { createAccountStore, FREE_LIMIT } from './pipeline/quota.ts'
import { createMcpServer } from './mcp/server.ts'
import { createCoinGeckoMcpClient, createDemoMcpClient } from './mcp/client.ts'
import { createLlm } from './llm/openrouter.ts'
import { createSolanaPaymentVerifier } from './payments/solana.ts'
import { paymentPlans } from './payments/plans.ts'
import { renderGif } from './export/gif.ts'
import { renderMp4 } from './export/mp4.ts'
import { renderChartSvg } from './export/chart-svg.ts'
import { pickAttribution } from './pipeline/attribution.ts'
import { buildEmbedSnippet } from './export/snippet.ts'
import { createPersistence } from './storage.ts'
import { loadConfig, hasRealKey } from './config.ts'

const DIST = fileURLToPath(new URL('../app/dist/', import.meta.url))
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.avif': 'image/avif',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

/**
 * @param {{ config?: ReturnType<typeof loadConfig>, pipeline?: any, llm?: any, mcpClient?: any }} [opts]
 */
export function createApp(opts: any = {}) {
  const config = opts.config ?? loadConfig()
  const openRouterKeys = (config.openrouterApiKeys ?? [config.openrouterApiKey]).filter(hasRealKey)
  const llm =
    opts.llm ??
    createLlm({
      apiKeys: openRouterKeys,
      model: config.openrouterModel,
    })
  const mcpClient =
    opts.mcpClient ??
    (hasRealKey(config.coingeckoApiKey)
      ? createCoinGeckoMcpClient({ url: config.coingeckoMcpUrl, apiKey: config.coingeckoApiKey })
      : createDemoMcpClient())
  // Durable when DATA_DIR is set (Railway volume); otherwise memory only.
  const persistence = opts.persistence ?? createPersistence({ dataDir: config.dataDir })
  const store =
    opts.store ??
    createAccountStore(persistence.enabled ? persistence.state.accounts : {}, {
      onChange: (accounts) => persistence.saveAccounts(accounts),
    })
  /** Finished artifacts: memory cache in front of DATA_DIR/artifacts. */
  const artifacts = opts.artifacts ?? createArtifactStore(persistence)
  const pipeline =
    opts.pipeline ??
    createPipeline({
      mcpClient,
      llm,
      store,
      artifacts,
      publicBaseUrl: config.publicBaseUrl,
      // Payment is only "verified" when a real on-chain payment credited this account.
      verifyPayment: (wallet) => store.hasPaidAccess(wallet),
    })
  const mcp = createMcpServer(pipeline)
  const prices = {
    pro: config.proPriceLamports ?? config.paymentPriceLamports ?? 10_000_000,
    flo: config.floPriceLamports ?? 50_000_000,
  }
  const payments =
    opts.payments ??
    createSolanaPaymentVerifier({
      rpcUrl: config.solanaRpcUrl,
      destination: config.paymentWalletAddress ?? config.treasuryAddress ?? '',
      priceLamports: prices.pro,
      prices,
      usedSignatures: new Set(persistence.usedSignatures()),
      onSignatureUsed: (signature) => persistence.addSignature(signature),
    })

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    try {
      if (req.method === 'OPTIONS') return cors(res, 204)

      if (url.pathname === '/api/health') {
        return json(res, 200, {
          ok: true,
          dataMode: mcpClient.model ?? 'unknown',
          llm: llm.enabled ? 'openrouter' : 'heuristic',
          coingeckoKey: hasRealKey(config.coingeckoApiKey),
          freeLimit: FREE_LIMIT,
          paymentConfigured: Boolean(payments.destination),
          persistence: persistence.enabled,
        })
      }

      if (url.pathname === '/api/quota' && req.method === 'GET') {
        const wallet = String(url.searchParams.get('wallet') ?? '').trim()
        if (!wallet) return json(res, 400, { ok: false, error: 'wallet is required' })
        const account = pipeline.store.get(wallet)
        const used = account.generationsUsed
        return json(res, 200, {
          ok: true,
          wallet,
          used,
          remaining: Math.max(0, FREE_LIMIT - used),
          freeLimit: FREE_LIMIT,
          paymentCredits: account.paymentCredits,
          unlimited: account.unlimited,
          plan: account.plan,
        })
      }

      if (url.pathname === '/api/payments/info' && req.method === 'GET') {
        const plans = paymentPlans(prices)
        return json(res, 200, {
          ok: true,
          network: 'solana',
          address: payments.destination || null,
          priceLamports: prices.pro,
          plans,
          configured: Boolean(payments.destination),
        })
      }

      if (url.pathname === '/api/payments/verify' && req.method === 'POST') {
        const body = await readJson(req)
        const wallet = String(body.wallet ?? '')
        const plan = body.plan ? String(body.plan) : undefined
        const signature = String(body.signature ?? '')
        log.info('payments.verify.request', { wallet: mask(wallet), plan, signature: mask(signature, 6) })
        try {
          const payment = await payments.verify({
            wallet,
            signature,
            plan,
          })
          const account = pipeline.store.applyPlan(wallet, payment.plan)
          log.info('payments.verify.ok', { wallet: mask(wallet), plan: payment.plan, lamports: payment.lamports })
          return json(res, 200, {
            ok: true,
            ...payment,
            paymentCredits: account.paymentCredits,
            unlimited: account.unlimited,
            remaining: Math.max(0, FREE_LIMIT - account.generationsUsed),
          })
        } catch (err) {
          log.warn('payments.verify.failed', { wallet: mask(wallet), plan, error: err?.message ?? String(err) })
          return json(res, 402, { ok: false, error: err?.message ?? 'payment could not be verified' })
        }
      }

      if (url.pathname === '/api/chat' && req.method === 'POST') {
        const body = await readJson(req)
        const prompt = String(body.prompt ?? '').trim()
        if (!prompt) return json(res, 400, { ok: false, kind: 'invalid', errors: ['prompt is required'] })

        const wallet = String(body.wallet ?? '').trim()
        if (!wallet) {
          return json(res, 400, {
            ok: false,
            kind: 'invalid',
            errors: ['Sign in with a wallet first.'],
          })
        }

        log.info('chat.request', { wallet: mask(wallet), prompt: preview(prompt, 160), hasChartType: Boolean(body.chartType) })
        const result = await pipeline.run({
          prompt,
          wallet,
          chartType: body.chartType,
          params: body.params,
          surface: 'web',
        })
        log.info('chat.result', {
          wallet: mask(wallet),
          kind: result.kind,
          ok: result.ok,
          remaining: result.remaining,
          chartType: (result as any).chartType ?? result.chart?.kind ?? null,
          source: (result as any).dataSource ?? null,
        })

        if (result.ok && result.kind === 'chart') {
          const { export: media, ...rest } = result
          return json(res, 200, {
            ...rest,
            exports: {
              gif: `/api/charts/${result.chart.id}/export?format=gif`,
              ...(media?.mp4 ? { mp4: `/api/charts/${result.chart.id}/export?format=mp4` } : {}),
            },
          })
        }

        const { export: _omit, ...safe } = result
        return json(res, result.kind === 'invalid' ? 400 : 200, safe)
      }

      // Register a chart so /e/:id works before anyone presses Export.
      // Demo charts live only in the browser, so the client posts the spec.
      const registerMatch = url.pathname.match(/^\/api\/charts\/([^/]+)$/)
      if (registerMatch && req.method === 'POST') {
        const id = decodeURIComponent(registerMatch[1])
        const chart = await readJson(req)
        const existing = artifacts.get(id)
        const attribution = pickAttribution(chart?.sourceKind === 'geckoterminal' ? 'geckoterminal' : 'coingecko')
        const artifact = {
          chart: { ...chart, id },
          attribution,
          gif: existing?.gif ?? renderGif(chart, attribution),
          ...(existing?.mp4 ? { mp4: existing.mp4 } : {}),
        }
        artifacts.set(id, artifact)
        return json(res, 200, {
          ok: true,
          id,
          exports: { gif: `/api/charts/${id}/export?format=gif` },
          embed: `/e/${id}`,
          snippet: buildEmbedSnippet(id, {
            base: config.publicBaseUrl,
            source: chart?.sourceKind === 'geckoterminal' ? 'geckoterminal' : 'coingecko',
          }),
        })
      }

      const exportMatch = url.pathname.match(/^\/api\/charts\/([^/]+)\/export$/)

      // Demo charts live only in the browser, so they never hit the pipeline.
      // Render their media on demand from the posted spec instead of 404ing.
      if (exportMatch && req.method === 'POST') {
        const id = decodeURIComponent(exportMatch[1])
        const format = url.searchParams.get('format') === 'mp4' ? 'mp4' : 'gif'
        const chart = await readJson(req)
        const attribution = pickAttribution(chart?.sourceKind === 'geckoterminal' ? 'geckoterminal' : 'coingecko')
        const existing = artifacts.get(id)
        const gif = existing?.gif ?? renderGif(chart, attribution)
        let mp4: Buffer | null = existing?.mp4 ?? null
        if (format === 'mp4' && !mp4) {
          try {
            mp4 = await renderMp4(chart, attribution)
          } catch (err) {
            return json(res, 503, { ok: false, error: err?.message ?? 'mp4 encoder unavailable' })
          }
        }
        artifacts.set(id, {
          chart: { ...chart, id },
          attribution,
          gif,
          ...(mp4 ? { mp4 } : {}),
        })
        const buf = format === 'mp4' ? mp4 : gif
        res.writeHead(200, {
          'content-type': format === 'mp4' ? 'video/mp4' : 'image/gif',
          'content-disposition': `inline; filename="${id}.${format}"`,
          'cache-control': 'public, max-age=300',
          ...corsHeaders(),
        })
        return res.end(buf)
      }

      if (exportMatch && req.method === 'GET') {
        const id = decodeURIComponent(exportMatch[1])
        const artifact = artifacts.get(id)
        if (!artifact) return json(res, 404, { ok: false, error: 'chart not found' })
        const format = url.searchParams.get('format') === 'mp4' ? 'mp4' : 'gif'
        let buf = format === 'mp4' ? artifact.mp4 : artifact.gif
        if (!buf && artifact.chart) {
          // Artifact registered for embedding but its media has not been built yet.
          try {
            buf = format === 'mp4' ? await renderMp4(artifact.chart, artifact.attribution) : renderGif(artifact.chart, artifact.attribution)
          } catch (err) {
            return json(res, 503, { ok: false, error: err?.message ?? `${format} encoder unavailable` })
          }
          artifact[format] = buf
          artifacts.set(id, artifact)
        }
        if (!buf) return json(res, 404, { ok: false, error: `${format} export not available for this chart` })
        res.writeHead(200, {
          'content-type': format === 'mp4' ? 'video/mp4' : 'image/gif',
          'content-disposition': `inline; filename="${artifact.chart.id}.${format}"`,
          'cache-control': 'public, max-age=300',
          ...corsHeaders(),
        })
        return res.end(buf)
      }

      const specMatch = url.pathname.match(/^\/api\/charts\/([^/]+)\/spec$/)
      if (specMatch && req.method === 'GET') {
        const id = decodeURIComponent(specMatch[1])
        const artifact = await pipeline.refreshArtifact(id)
        if (!artifact) return json(res, 404, { ok: false, error: 'chart not found' })
        return json(res, 200, {
          ok: true,
          id,
          chart: artifact.chart,
          attribution: artifact.attribution,
          lastFetchedAt: artifact.refresh?.lastFetchedAt ?? null,
          refreshIntervalSec: 180,
        })
      }

      const embedMatch = url.pathname.match(/^\/e\/([^/]+)$/)
      if (embedMatch && req.method === 'GET') {
        const id = decodeURIComponent(embedMatch[1])
        const artifact = await pipeline.refreshArtifact(id)
        if (!artifact) return html(res, 404, '<h1>Chart not found</h1>')
        return html(res, 200, embedHtml(artifact))
      }

      if (url.pathname === '/mcp' && req.method === 'POST') {
        const rpc = await readJson(req)
        const wallet = String(req.headers['x-zimmer-wallet'] || rpc.params?.wallet || 'mcp-guest')
        const result = await handleMcp(mcp, rpc, wallet)
        return json(res, 200, result)
      }

      if (url.pathname.startsWith('/api/')) {
        return json(res, 404, { ok: false, error: 'not found' })
      }

      // Production static app (app/dist). SPA fallback to index.html.
      return serveStatic(url.pathname, res)
    } catch (err) {
      log.error('http.error', { method: req.method, path: url.pathname, error: err instanceof Error ? err : { message: String(err) } })
      return json(res, 500, { ok: false, error: err?.message ?? 'internal error' })
    }
  })

  return { server, pipeline, mcp, mcpClient, llm, artifacts, config, store, payments, persistence }
}

async function handleMcp(mcp: any, rpc: any, wallet: string) {
  const id = rpc.id ?? null
  try {
    if (rpc.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'zimmer', version: '0.1.0' },
        },
      }
    }
    if (rpc.method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: mcp.listTools() }
    }
    if (rpc.method === 'tools/call') {
      const { name, arguments: args } = rpc.params ?? {}
      log.info('mcp.tool_call', { wallet: mask(wallet), tool: name, chartType: args?.chart_type ?? null })
      const result = await mcp.callTool(name, args, {
        wallet,
      })
      const err = Boolean((result as any)?.isError)
      log.info('mcp.tool_result', { wallet: mask(wallet), tool: name, isError: err })
      return { jsonrpc: '2.0', id, result }
    }
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown method ${rpc.method}` } }
  } catch (err) {
    return { jsonrpc: '2.0', id, error: { code: -32000, message: err?.message ?? 'error' } }
  }
}

function embedHtml(artifact) {
  const a = artifact.attribution
  const powered =
    a.source === 'geckoterminal'
      ? '<span class="powered">Powered by GeckoTerminal</span>'
      : `<img src="${a.logo.src}" alt="Powered by CoinGecko">`
  const svg = renderChartSvg(artifact.chart, a, { width: 640, height: 360 })
  const liveBadge = artifact.refresh
    ? '<span class="live"><span class="dot"></span>Live Â· 180s</span>'
    : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="180">
<title>${escapeHtml(artifact.chart.title)} Â· Zimmer</title>
<style>body{margin:0;background:#fcfbfc;font-family:system-ui,sans-serif;color:#0e1116;display:flex;flex-direction:column;min-height:100vh}
main{flex:1;display:grid;place-items:center;padding:12px}main svg{width:100%;max-width:720px;height:auto;border-radius:12px;border:1px solid #e7e6ec;display:block}
footer{padding:8px 14px;border-top:1px solid #e7e6ec;background:#fff;display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap}footer a{color:#8a91a0;font-size:13px;text-decoration:none;display:inline-flex;gap:8px;align-items:center}
footer a:hover{color:#0e1116}footer .zimmer{font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1;color:#0e1116}footer img{height:38px;width:auto}footer .powered{font-size:13px;color:#8a91a0}
.live{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;color:#0f9f78;background:#e8f8f3;padding:3px 8px;border-radius:999px}.dot{width:6px;height:6px;border-radius:50%;background:#16c79a}</style></head>
<body><main>${svg}</main>
<footer><a href="${a.href}" target="_blank" rel="noreferrer noopener"><span class="zimmer">Zimmer</span><span>;</span>${powered}</a>${liveBadge}</footer>
</body></html>`
}

/** Memory cache with a durable (DATA_DIR) backing store for finished charts. */
function createArtifactStore(persistence) {
  const cache = new Map()
  return {
    set(id, artifact) {
      cache.set(id, artifact)
      if (persistence?.enabled) persistence.writeArtifact(id, artifact)
    },
    get(id) {
      const hit = cache.get(id)
      if (hit) return hit
      const fromDisk = persistence?.enabled ? persistence.readArtifact(id) : null
      if (fromDisk) cache.set(id, fromDisk)
      return fromDisk
    },
  }
}

async function serveStatic(pathname, res) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
  const safe = normalize(rel).replace(/^(\.\.[/\\])+/, '')
  const file = join(DIST, safe)
  try {
    const info = await stat(file)
    if (!info.isFile()) throw new Error('not a file')
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', ...corsHeaders() })
    return res.end(data)
  } catch {
    try {
      const index = await readFile(join(DIST, 'index.html'))
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...corsHeaders() })
      return res.end(index)
    } catch {
      return json(res, 404, {
        ok: false,
        error: 'frontend build not found â€” run `npm run build` or use `npm run dev`',
      })
    }
  }
}

function readJson(req): Promise<any> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (c) => {
      data += c
      if (data.length > 1_000_000) {
        reject(new Error('body too large'))
        req.destroy()
      }
    })
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch {
        reject(new Error('invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

function json(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...corsHeaders() })
  res.end(JSON.stringify(obj))
}
function html(res, status, body) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...corsHeaders() })
  res.end(body)
}
function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,x-zimmer-wallet',
  }
}
function cors(res, status) {
  res.writeHead(status, corsHeaders())
  res.end()
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}



