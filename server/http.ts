/**
 * HTTP front door: website chat API + export + embed + MCP JSON-RPC endpoint.
 * Dependency-free (Node http). All business logic stays in the shared pipeline.
 */
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createPipeline } from './pipeline/pipeline.ts'
import { log, mask, preview } from './logger.ts'
import { createAccountStore, FREE_LIMIT } from './pipeline/quota.ts'
import { createMcpServer } from './mcp/server.ts'
import { createCoinGeckoMcpClient } from './mcp/client.ts'
import { createLlm } from './llm/openrouter.ts'
import { createSolanaPaymentVerifier } from './payments/solana.ts'
import { paymentPlans } from './payments/plans.ts'
import { runExportJob } from './export/job.ts'
import { RENDER_VERSION } from '../shared/chart-renderer.ts'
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
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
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
    createCoinGeckoMcpClient({url:hasRealKey(config.coingeckoApiKey)?config.coingeckoMcpUrl:'https://mcp.api.coingecko.com/mcp',apiKey:hasRealKey(config.coingeckoApiKey)?config.coingeckoApiKey:''})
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
  const exportJobs=new Map<string,Promise<Buffer>>()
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
          llm: llm.enabled ? 'openrouter' : 'unavailable',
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
        const prompt = typeof body.prompt==='string'?body.prompt.trim():''
        if(prompt.length>2000)return json(res,400,{ok:false,kind:'invalid',errors:['Request is too long (maximum 2,000 characters).']})
        if (!prompt) return json(res, 400, { ok: false, kind: 'invalid', errors: ['prompt is required'] })

        const wallet = String(body.wallet ?? '').trim()
        if (!wallet) {
          return json(res, 400, {
            ok: false,
            kind: 'invalid',
            errors: ['Sign in with a wallet first.'],
          })
        }

        const requestId=randomUUID()
        log.info('chat.request', { request_id:requestId,wallet: mask(wallet), prompt: preview(prompt, 160), hasChartType: Boolean(body.chartType) })
        const result = await pipeline.run({
          prompt,
          wallet,
          surface: 'web',
          requestId,
        })
        log.info('chat.result', {
          request_id:requestId,
          wallet: mask(wallet),
          kind: result.kind,
          ok: result.ok,
          remaining: result.remaining,
          chartType: (result as any).chartType ?? result.chart?.kind ?? null,
          source: (result as any).dataSource ?? null,
          code: result.code ?? null,
          ...(result.ok?{}:{error:result.text??result.errors}),
        })

        return json(res, result.kind==='invalid'?400:200, result)
      }

      // Only server-generated charts can be embedded/exported. Never accept a
      // browser-supplied financial chart spec or overwrite a stored snapshot.
      const registerMatch = url.pathname.match(/^\/api\/charts\/([a-z_]+-[a-f0-9]{24})$/)
      if(registerMatch && req.method==='GET'){
        const id=registerMatch[1],artifact=artifacts.get(id)
        if(!artifact)return json(res,404,{ok:false,error:'Chart not found.'})
        return json(res,200,{ok:true,id,snippet:buildEmbedSnippet(id,{base:config.publicBaseUrl,source:artifact.chart.sourceKind,height:artifact.chart.frames?520:440})})
      }
      const exportMatch=url.pathname.match(/^\/api\/charts\/([a-z_]+-[a-f0-9]{24})\/export$/)
      if(exportMatch && req.method==='GET'){
        const id=exportMatch[1],artifact=artifacts.get(id)
        if(!artifact)return json(res,404,{ok:false,error:'Chart not found.'})
        const format=url.searchParams.get('format')??'gif'
        if(!['gif','mp4'].includes(format))return json(res,400,{ok:false,error:'Unsupported export format.'})
        let buf=artifact.exportVersion===RENDER_VERSION?artifact[format]:undefined
        try{
          if(!buf){
            const key=`${id}:${format}:${RENDER_VERSION}`
            if(!exportJobs.has(key)){
              if(exportJobs.size>=1)return json(res,503,{ok:false,error:'Export service is busy. Try again shortly.'})
              exportJobs.set(key,(async()=>{
                const media=await runExportJob(artifact.chart,artifact.attribution,format as 'gif'|'mp4')
                const current=artifacts.get(id)??artifact
                const previous=current.exportVersion===RENDER_VERSION?current:{...current,gif:undefined,mp4:undefined}
                artifacts.set(id,{...previous,[format]:media,exportVersion:RENDER_VERSION})
                return media
              })().finally(()=>exportJobs.delete(key)))
            }
            buf=await exportJobs.get(key)
          }
        }catch(err){log.warn('export.failed',{id,format,error:err});return json(res,503,{ok:false,error:`${format.toUpperCase()} export failed. The chart is still available.`})}
        res.writeHead(200,{'content-type':format==='mp4'?'video/mp4':'image/gif','content-disposition':`inline; filename="${id}.${format}"`,'cache-control':'no-cache',...corsHeaders()})
        return res.end(buf)
      }

      const specMatch = url.pathname.match(/^\/api\/charts\/([a-z_]+-[a-f0-9]{24})\/spec$/)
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
          stale: artifact.stale===true,
        })
      }

      const embedMatch=url.pathname.match(/^\/e\/([a-z_]+-[a-f0-9]{24})$/)
      if(embedMatch && req.method==='GET'){
        if(!artifacts.get(embedMatch[1]))return html(res,404,'<h1>Chart not found</h1>')
        return serveStatic('/',res)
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
      return json(res, 500, { ok: false, error: 'Zimmer could not complete this request.' })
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
    return { jsonrpc: '2.0', id, error: { code: -32000, message: 'Zimmer could not complete this request.' } }
  }
}

/** Memory cache with a durable (DATA_DIR) backing store for finished charts. */
function createArtifactStore(persistence) {
  const cache=new Map<string,any>()
  const MAX_ENTRIES=32,MAX_MEDIA_BYTES=24*1024*1024
  function remember(id:string,artifact:any){
    cache.delete(id);cache.set(id,artifact)
    // With a volume, evicted charts (and media) can be read back. Without a
    // volume preserve chart metadata but drop old media to bound RAM.
    if(persistence?.enabled){while(cache.size>MAX_ENTRIES)cache.delete(cache.keys().next().value)}
    let bytes=0;for(const a of cache.values())bytes+=(a.gif?.length??0)+(a.mp4?.length??0)
    for(const [key,a] of cache){
      if(bytes<=MAX_MEDIA_BYTES)break
      const media=(a.gif?.length??0)+(a.mp4?.length??0);if(!media)continue
      bytes-=media
      if(persistence?.enabled)cache.delete(key)
      else cache.set(key,{...a,gif:undefined,mp4:undefined})
    }
  }
  return {
    set(id,artifact){if(persistence?.enabled)persistence.writeArtifact(id,artifact);remember(id,artifact)},
    get(id){const hit=cache.get(id);if(hit){cache.delete(id);cache.set(id,hit);return hit}const stored=persistence?.enabled?persistence.readArtifact(id):null;if(stored)remember(id,stored);return stored},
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
        error: 'frontend build not found — run `npm run build` or use `npm run dev`',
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



