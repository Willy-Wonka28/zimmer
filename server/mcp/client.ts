import { log, redactDiagnostic } from '../logger.ts'
/**
 * CoinGecko hosted MCP client (JSON-RPC over HTTP / Streamable HTTP).
 *
 * The hosted server runs in "code mode": it exposes `search_docs` + `execute`.
 * `execute` runs a `run(client)` function against the official TypeScript SDK.
 * We keep Zimmer's logical tool names (`get_coin_market_chart`, ...) and translate
 * them into deterministic SDK snippets here — never into raw LLM query strings.
 *
 * Demo clients are explicitly injected by tests only; production uses the public or authenticated MCP.
 */

const FREE_MCP_URL = 'https://mcp.api.coingecko.com/mcp'

function isFreeMcp(url) {
  return typeof url === 'string' && url.includes('mcp.api.coingecko.com')
}

function baseHeaders() {
  return {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  }
}

/** Bound every upstream call so a stalled MCP request cannot hang the API. */
function timeoutSignal(ms = 30_000) {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined
}

export function createCoinGeckoMcpClient({ url, apiKey = '', model = 'mcp', fetchImpl = fetch, freeUrl = FREE_MCP_URL }) {
  let nextId = 1
  let discovered = null
  let discoveredAt = 0
  let discoveryPromise = null
  let initPromise = null
  /** The transport/auth pair that successfully initialized. */
  let active = null

  /**
   * Verified against the live servers (2026-12-10):
   *   - `mcp.api.coingecko.com` initializes with no auth (and ignores key headers).
   *   - `mcp.pro-api.coingecko.com` answers `401 invalid_token` for anything that
   *     is not a valid Pro-plan key. Demo keys belong on the public host.
   * So: try the Pro host with the key only when a key is configured, then fall
   * back to the public host. This is what a Demo key (or a key the Pro host
   * rejects) needs; a real Pro key still gets the Pro host on the first try.
   */
  function candidates() {
    if (apiKey && !isFreeMcp(url)) {
      return [
        { url, headers: { 'x-cg-pro-api-key': apiKey }, label: 'Pro MCP' },
        { url: freeUrl, headers: {}, label: 'public MCP (key rejected by Pro host)' },
      ]
    }
    if (isFreeMcp(url)) {
      return [{ url, headers: {}, label: 'public MCP' }]
    }
    return [
      { url, headers: {}, label: 'configured MCP' },
      { url: freeUrl, headers: {}, label: 'public MCP' },
    ]
  }

  /**
   * Streamable HTTP requires an `initialize` handshake; the server then pins the
   * conversation to the `Mcp-Session-Id` it returns. Without this every call is
   * rejected with 400 "Mcp-Session-Id header is required".
   */
  async function ensureSession() {
    if (active) return active
    if (!initPromise) {
      initPromise = (async () => {
        const failures = []
        for (const candidate of candidates()) {
          const headers = { ...baseHeaders(), ...candidate.headers }
          try {
            const res = await fetchImpl(candidate.url, {
              method: 'POST',
              headers,
              signal: timeoutSignal(),
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: nextId++,
                method: 'initialize',
                params: {
                  protocolVersion: '2024-11-05',
                  capabilities: {},
                  clientInfo: { name: 'zimmer', version: '0.1.0' },
                },
              }),
            })
            const body = await res.text()
            if (res.status === 401 || res.status === 403) {
              failures.push(`${candidate.label}: HTTP ${res.status}`)
              continue
            }
            if (!res.ok) {
              failures.push(`${candidate.label}: HTTP ${res.status} ${body.slice(0, 120)}`)
              continue
            }
            const sessionId = res.headers?.get?.('mcp-session-id') ?? null
            // Best-effort completion notification; some servers return 202 with no body.
            if (sessionId) {
              try {
                await fetchImpl(candidate.url, {
                  method: 'POST',
                  headers: { ...headers, 'mcp-session-id': sessionId },
                  signal: timeoutSignal(),
                  body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
                })
              } catch {
                /* the session is still usable */
              }
            }
            console.log(`[zimmer] CoinGecko MCP connected (${candidate.label})`)
            return { ...candidate, headers, sessionId }
          } catch (err) {
            failures.push(`${candidate.label}: ${err?.message ?? err}`)
          }
        }
        throw new Error(
          `CoinGecko MCP auth failed (${failures.join('; ')}). ` +
            'Check COINGECKO_API_KEY: Demo keys use the public MCP host, Pro keys the pro host.',
        )
      })()
        .then((session) => {
          active = session
          return session
        })
        .finally(() => {
          initPromise = null
        })
    }
    return initPromise
  }

  async function rpc(method, params) {
    const session = await ensureSession()
    const res = await fetchImpl(session.url, {
      method: 'POST',
      headers: {
        ...session.headers,
        ...(session.sessionId ? { 'mcp-session-id': session.sessionId } : {}),
      },
      signal: timeoutSignal(45_000),
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
    })
    if ([401,403,404].includes(res.status)) {
      const detail=await res.text().catch(()=>'<unreadable response>');log.warn('coingecko.http_error',{method,status:res.status,detail:redactDiagnostic(detail)})
      discovered = null
      // The key/session pairing changed; renegotiate on the next call.
      active = null
      throw new Error(`CoinGecko MCP HTTP ${res.status}`)
    }
    if (!res.ok) {const detail=await res.text().catch(()=>'<unreadable response>');log.warn('coingecko.http_error',{method,status:res.status,detail:redactDiagnostic(detail)});throw new Error(`CoinGecko MCP HTTP ${res.status}`)}
    const text = await res.text()
    const payload = parseMaybeSse(text)
    if (payload?.error) {log.warn('coingecko.rpc_error',{method,error:redactDiagnostic(payload.error)});throw new Error(payload.error.message || 'MCP error')}
    return payload?.result ?? payload
  }

  async function discover() {
    if (discovered && Date.now()-discoveredAt < 300_000) return discovered
    if (!discoveryPromise) discoveryPromise = (async () => {
      const tools = []
      let cursor
      const seen = new Set()
      do {
        const page = await rpc('tools/list', cursor ? {cursor} : {})
        if (!Array.isArray(page?.tools)) throw new Error('Invalid MCP tool catalogue')
        tools.push(...page.tools)
        cursor = page.nextCursor
        if (cursor && seen.has(cursor)) throw new Error('Invalid MCP pagination')
        seen.add(cursor)
        if (tools.length > 1000 || seen.size > 30) throw new Error('MCP catalogue too large')
      } while (cursor)
      discovered = {tools,access:active?.label==='Pro MCP'?'authenticated Pro transport; endpoint entitlements unverified':'public/configured transport; paid endpoint access unverified'}
      discoveredAt = Date.now()
      return discovered
    })().finally(()=>{discoveryPromise=null})
    return discoveryPromise
  }

  return {
    model,
    async discover() {
      return discover()
    },
    async call(tool, params) {
      const started=Date.now()
      try {
      const listing = await discover()
      const names = (listing?.tools ?? []).map((t) => t.name)
      if (names.includes('execute')) {
        const code = codeForTool(tool, params)
        const result=normalizeExecute(tool, await rpc('tools/call', { name: 'execute', arguments: { code, intent: `Zimmer ${tool}` } }), params)
        log.info('coingecko.adapter_result',{tool,params:redactDiagnostic(params),duration_ms:Date.now()-started,summary:redactDiagnostic({coinId:result.coinId,category:result.category,reason:result.reason,matches:result.matches,scope:result.scope,assetName:result.assetName,metadataError:result.metadataError,observations:result.timestamps?.length,assets:result.seriesList?.map(s=>({id:s.id,observations:s.timestamps?.length}))??result.bubbles?.map(b=>b.id)})});return result
      }
      if (names.includes(tool)) {const result=normalizeExecute(tool, await rpc('tools/call', { name: tool, arguments: params }), params);log.info('coingecko.adapter_result',{tool,params:redactDiagnostic(params),duration_ms:Date.now()-started,summary:redactDiagnostic({coinId:result.coinId,category:result.category,reason:result.reason,matches:result.matches,scope:result.scope,assetName:result.assetName,metadataError:result.metadataError,observations:result.timestamps?.length,assets:result.seriesList?.map(s=>({id:s.id,observations:s.timestamps?.length}))??result.bubbles?.map(b=>b.id)})});return result}
      throw new Error(`CoinGecko MCP does not expose a registered transport for ${tool}`)
      } catch(err){log.error('coingecko.adapter_failed',{tool,params:redactDiagnostic(params),duration_ms:Date.now()-started,error:redactDiagnostic(err)});throw err}
    },
  }
}

function parseMaybeSse(text) {
  const trimmed = text.trim()
  if (trimmed.startsWith('{')) return JSON.parse(trimmed)
  // Minimal SSE: take the last `data:` line that parses as JSON.
  const lines = trimmed.split(/\r?\n/).filter((l) => l.startsWith('data:'))
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(lines[i].slice(5).trim())
    } catch {
      /* keep looking */
    }
  }
  throw new Error('unparseable MCP response')
}

/** Deterministic snippets against the CoinGecko TypeScript SDK. */
export function codeForTool(tool, params) {
  const need = (v: any) => {if (typeof v !== 'string' || !v.trim() || v.length>256) throw new Error('Missing asset or network'); return q(v)}
  const integer = (v: any, min: number, max: number) => {if (!Number.isInteger(v)||v<min||v>max) throw new Error('Invalid numeric parameter'); return v}
  const metricField = (m: string) => {
    if (m==='market_cap'||m==='coin_market_cap') return 'market_caps'
    if (m==='price'||m==='coin_price') return 'prices'
    if (m==='volume'||m==='coin_volume') return 'total_volumes'
    throw new Error('Unsupported historical metric')
  }
  const marketSelection = () => {
    if (params.category) return `{vs_currency:'usd',${params.category==='global'?'':`category:${need(params.category)},`}order:'market_cap_desc',per_page:${integer(params.limit,2,10)},page:1}`
    if (!Array.isArray(params.coins)||params.coins.length<2||params.coins.length>10) throw new Error('Invalid coin list')
    params.coins.forEach(need)
    return `{vs_currency:'usd',ids:${q(params.coins.join(','))},per_page:10,page:1}`
  }
  switch(tool) {
    case 'resolve_pool': return `async function run(client) {const pools=[];for(let page=1;page<=10;page++){const res=await client.onchain.search.pools.get({query:${need(params.query)},network:${need(params.network)},page});if(!Array.isArray(res.data))throw new Error("Invalid pool search response");if(!res.data.length)return {pools};pools.push(...res.data);}return {pools,incomplete:true};}`
    case 'resolve_token': return `async function run(client) {let network;for(let page=1;page<=20;page++){const nets=await client.onchain.networks.get({page});network=nets.data.find(n=>n.id===${need(params.network)});if(network||nets.data.length===0)break;}if(!network?.attributes?.coingecko_asset_platform_id)return {tokenAddress:null};const coin=await client.coins.getID(${need(params.coinId)},{localization:false,tickers:false,market_data:false,community_data:false,developer_data:false,sparkline:false});return {tokenAddress:coin.id===${need(params.coinId)}?coin.platforms?.[network.attributes.coingecko_asset_platform_id]??null:null,assetName:coin.id===${need(params.coinId)}?coin.name:undefined,image:coin.id===${need(params.coinId)}?coin.image?.large:undefined};}`
    case 'resolve_category': return `async function run(client) {return {categories:await client.coins.categories.getList()};}`
    case 'resolve_coin': {
      const query=need(params.query)
      if(!params.platform)return `async function run(client) { const result = await client.search.get({query:${query}}); return {coins:result.coins}; }`
      const platform=need(params.platform)
      return `async function run(client) {const norm=x=>String(x??'').trim().toLowerCase();const query=${query};const platform=${platform};const result=await client.search.get({query});const platforms=await client.assetPlatforms.get();const ps=platforms.filter(p=>[p.id,p.name,p.shortname].some(x=>norm(x)===norm(platform)));if(ps.length!==1)return {coins:[],platformError:ps.length?'ambiguous':'not_found',platformMatches:ps.map(p=>({id:p.id,name:p.name}))};const p=ps[0];const hits=result.coins.filter(c=>[c.name,c.symbol,c.id].some(x=>norm(x)===norm(query)));if(hits.length>12)return {coins:[],platformError:'ambiguous',platformMatches:hits.map(c=>({id:c.id,name:c.name}))};const coins=[];for(const c of hits){if(c.id===p.native_coin_id){coins.push(c);continue;}const d=await client.coins.getID(c.id,{localization:false,tickers:false,market_data:false,community_data:false,developer_data:false,sparkline:false});if(d.id===c.id&&typeof d.platforms?.[p.id]==='string'&&d.platforms[p.id].trim())coins.push(c);}return {coins,platform:p.id};}`
    }
    case 'get_coin_market_chart': {
      const id=need(params.coinId), field=metricField(params.metric), days=integer(params.days,1,365)
      return `async function run(client) { const data=await client.coins.marketChart.get(${id},{vs_currency:'usd',days:${q(days)}}); const markets=await client.coins.markets.get({vs_currency:'usd',ids:${id}}); return {points:data.${field},coin:markets.find(m=>m.id===${id})}; }`
    }
    case 'get_coin_ohlc': {
      const id=need(params.coinId), limit=integer(params.limit,10,500)
      const interval=params.timeframe==='1h'?'hourly':params.timeframe==='1d'?'daily':params.timeframe==='4h'?null:undefined
      if (interval===undefined) throw new Error('Unsupported candle interval')
      const hours=params.timeframe==='1h'?1:params.timeframe==='4h'?4:24
      const daysNeeded=Math.ceil(limit*hours/24)+1
      const maxDays=interval==='hourly'?90:interval==='daily'?180:30
      const days=[1,7,14,30,90,180].find(d=>d>=daysNeeded&&d<=maxDays)
      if (!days) throw new Error('Requested candle history exceeds supported granularity')
      return `async function run(client) { const ohlc=await client.coins.ohlc.get(${id},{vs_currency:'usd',days:${q(days)}${interval?`,interval:${q(interval)}`:''}}); const markets=await client.coins.markets.get({vs_currency:'usd',ids:${id}}); return {ohlc,coin:markets.find(m=>m.id===${id})}; }`
    }
    case 'get_coins_market_chart': {
      const selection=marketSelection(), days=integer(params.days,1,365), field=metricField(params.metric)
      return `async function run(client) { const markets=await client.coins.markets.get(${selection}); const out=[]; for(const m of markets){const data=await client.coins.marketChart.get(m.id,{vs_currency:'usd',days:${q(days)}});out.push({id:m.id,name:m.name,symbol:m.symbol,image:m.image,points:data.${field}});}return {series:out}; }`
    }
    case 'get_coin_bubbles': {
      const selection=marketSelection()
      if (!['1h','24h','7d','14d','30d','200d','1y'].includes(params.window)||!['market_cap','volume'].includes(params.metric)) throw new Error('Unsupported bubble parameters')
      const ranked=params.category&&params.ranking&&params.ranking!=='market_cap'
      if(ranked){
        const ranking=params.ranking
        if(!['volume','absolute_change','gainers','losers'].includes(ranking))throw new Error('Unsupported bubble ranking')
        const field=`price_change_percentage_${params.window}_in_currency`
        const category=params.category==='global'?'':`category:${need(params.category)},`
        return `async function run(client) {const seen=new Map();let complete=false;for(let page=1;page<=3;page++){const rows=await client.coins.markets.get({vs_currency:'usd',${category}order:${q(ranking==='volume'?'volume_desc':'market_cap_desc')},per_page:100,page,price_change_percentage:${q(params.window)}});if(!Array.isArray(rows))throw new Error('Invalid market rows');for(const r of rows)seen.set(r.id,r);if(rows.length<100){complete=true;break;}}const rows=[...seen.values()];const eligible=rows.filter(r=>typeof r[${q(field)}]==='number'&&Number.isFinite(r[${q(field)}])&&typeof r[${q(params.metric==='volume'?'total_volume':'market_cap')}]==='number'&&Number.isFinite(r[${q(params.metric==='volume'?'total_volume':'market_cap')}])&&r[${q(params.metric==='volume'?'total_volume':'market_cap')}]>=0${ranking==='volume'?`&&typeof r.total_volume==='number'&&Number.isFinite(r.total_volume)&&r.total_volume>=0`:''}${ranking==='gainers'?`&&r[${q(field)}]>0`:ranking==='losers'?`&&r[${q(field)}]<0`:''});const score=r=>${ranking==='volume'?'r.total_volume':ranking==='absolute_change'?`Math.abs(r[${q(field)}])`:ranking==='losers'?`-r[${q(field)}]`:`r[${q(field)}]`};eligible.sort((a,b)=>score(b)-score(a)||String(a.id).localeCompare(String(b.id)));return {markets:eligible.slice(0,${integer(params.limit,2,10)}),scope:{scanned:rows.length,eligible:eligible.length,complete,order:${q(ranking==='volume'?'volume':'market cap')}}};}`
      }
      return `async function run(client) {const markets=await client.coins.markets.get({...${selection},price_change_percentage:${q(params.window)}});return {markets};}`
    }
    case 'get_pool_ohlcv':
    case 'get_pool_volume': {
      const network=need(params.network), address=need(params.poolAddress)
      const interval=tool==='get_pool_volume'?'1d':params.timeframe
      if (!['1h','4h','1d'].includes(interval)) throw new Error('Unsupported pool interval')
      const limit=tool==='get_pool_volume'?integer(params.days,1,365):integer(params.limit,10,500)
      const timeframe=interval==='1d'?'day':'hour', aggregate=interval==='4h'?'4':'1'
      return `async function run(client) {const res=await client.onchain.networks.pools.ohlcv.getTimeframe(${q(timeframe)},{network:${network},pool_address:${address},aggregate:${q(aggregate)},limit:${limit},currency:'usd'});return {ohlcv:res.data.attributes.ohlcv_list,meta:res.meta};}`
    }
    case 'get_token_holders_chart': {
      if (![7,30].includes(params.days)) throw new Error('Unsupported holder period')
      return `async function run(client) {const res=await client.onchain.networks.tokens.holdersChart.get(${need(params.tokenAddress)},{network:${need(params.network)},days:${q(params.days)}});let token=null,metadataError;try{const meta=await client.onchain.networks.tokens.getAddress(${need(params.tokenAddress)},{network:${need(params.network)}});const a=meta?.data?.attributes;if(a?.address===${need(params.tokenAddress)}||(/^0x[0-9a-f]{40}$/i.test(${need(params.tokenAddress)})&&String(a?.address??"").toLowerCase()===${need(params.tokenAddress)}.toLowerCase()))token={name:a.name,symbol:a.symbol,image:a.image_url};else metadataError="Token metadata address did not match";}catch(err){metadataError=String(err?.message??err).slice(0,300)}return {holders:res?.data?.attributes?.token_holders_list,token,metadataError};}`
    }
    default: throw new Error('Unsupported CoinGecko operation')
  }
}

const number = (v: any) => typeof v==='number' && Number.isFinite(v)
function exactCoinRows(rows, params) {
  if (!Array.isArray(rows)) throw new Error('Missing market data')
  const expected = params.coins ?? []
  if (expected.length) {
    if (expected.some(id=>rows.filter(r=>r.id===id).length!==1)) throw new Error(`Requested coin data is missing: ${expected.filter(id=>rows.filter(r=>r.id===id).length!==1).join(', ')}; returned: ${rows.map(r=>r.id).join(', ')}`)
    return expected.map(id=>rows.find(r=>r.id===id))
  }
  if (rows.length>params.limit || rows.length<2 || new Set(rows.map(r=>r.id)).size!==rows.length) throw new Error('Incomplete category ranking')
  return rows
}
function coinInfo(coin, id) {
  if (!coin || coin.id!==id) throw new Error('Asset identity not confirmed')
  return {assetName:String(coin.name||coin.symbol||coin.id), image:typeof coin.image==='string'?coin.image:undefined}
}
function candlesFrom(rows, interval, limit, volume) {
  if (!Array.isArray(rows)) throw new Error('Missing OHLC data')
  const candles=rows.map(row=>({t:timestampMs(row?.[0]),o:row?.[1],h:row?.[2],l:row?.[3],c:row?.[4],...(volume?{v:row?.[5]}:{})})).sort((a,b)=>a.t-b.t)
  if (candles.some(c=>![c.t,c.o,c.h,c.l,c.c].every(number)||c.l>Math.min(c.o,c.c)||c.h<Math.max(c.o,c.c)||c.l<0||volume&&(!number(c.v)||c.v<0))) throw new Error('Invalid OHLC data')
  const sliced=candles.slice(-limit)
  if (sliced.length!==limit) throw new Error('Insufficient candles for requested history')
  const step=interval==='1h'?3600000:interval==='4h'?14400000:86400000
  if (sliced.some((c,i)=>i>0&&c.t-sliced[i-1].t!==step)) throw new Error('Requested candle interval is unavailable or contains gaps')
  return sliced
}
export function normalizeExecute(tool, result, params) {
  const payload=unwrapExecute(parseContent(result))
  switch(tool) {
    case 'resolve_pool': {
      const pair=(v:any)=>typeof v==='string'?v.trim().toLowerCase().replace(/\s+/g,''):''
      const rows=Array.isArray(payload?.pools)?payload.pools:[]
      const wanted=pair(params.query)
      if(payload?.incomplete)return {poolAddress:null,reason:'ambiguous'}
      const matches=rows.filter(r=>typeof r?.id==='string'&&r.id.startsWith(params.network+'_')&&typeof r?.attributes?.address==='string'&&typeof r?.attributes?.name==='string'&&(pair(r.attributes.name)===wanted||pair(r.attributes.name.replace(/\s+\d+(?:\.\d+)?%$/,''))===wanted)&&(!params.dex||r?.relationships?.dex?.data?.id===params.dex))
      const addresses=[...new Set(matches.map(r=>r.attributes.address))]
      return addresses.length===1?{poolAddress:addresses[0]}:{poolAddress:null,reason:addresses.length?'ambiguous':'not_found'}
    }
    case 'resolve_token': return {tokenAddress:typeof payload?.tokenAddress==='string'&&payload.tokenAddress.trim()?payload.tokenAddress:null,assetName:typeof payload?.assetName==='string'?payload.assetName:undefined,image:typeof payload?.image==='string'?payload.image:undefined}
    case 'resolve_category': {
      const norm=(v:any)=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,'')
      const semantic=(v:any)=>norm(v).replace(/memecoins?/g,'meme').replace(/memetokens?/g,'meme').replace(/memes$/,'meme').replace(/ecosystems?$/,'')
      const query=norm(params.query), rows=Array.isArray(payload?.categories)?payload.categories:[]
      const candidates=[...new Map(rows.filter(r=>typeof r?.category_id==='string'||typeof r?.id==='string').map(r=>[r.category_id??r.id,{id:r.category_id??r.id,name:r.name}])).values()] as Array<{id:string;name:string}>
      const exact=candidates.filter(r=>[r.id,r.name].some(v=>norm(v)===query))
      const matches=exact.length?exact:candidates.filter(r=>[r.id,r.name].some(v=>semantic(v)===semantic(params.query)))
      return matches.length===1?{category:matches[0].id,name:matches[0].name,selection:exact.length?'exact':'normalized',matches}:{category:null,reason:matches.length?'ambiguous':'not_found',matches:matches.length?matches.slice(0,20):candidates.filter(r=>[r.id,r.name].some(v=>norm(v).includes(query))).slice(0,20),catalogueCount:candidates.length}
    }
    case 'resolve_coin': {
      if(payload?.platformError)return {coinId:null,reason:payload.platformError,matches:payload.platformMatches,platform:params.platform}
      if(params.platform&&!payload?.platform)return {coinId:null,reason:'not_found',platform:params.platform}
      const query=String(params.query).trim().toLowerCase()
      const rows=Array.isArray(payload?.coins)?payload.coins:[]
      const unique=(list:any[])=>[...new Map(list.filter(c=>c&&typeof c.id==='string'&&c.id).map(c=>[c.id,c])).values()]
      const exact=(field:string)=>unique(rows.filter(c=>typeof c?.[field]==='string'&&c[field].trim().toLowerCase()===query))
      // Search terms are not explicit IDs. Prefer exact human names/tickers.
      const names=exact('name'),symbols=exact('symbol');const matches=names.length?names:symbols.length?symbols:exact('id')
      const rank=(c:any)=>typeof c.market_cap_rank==='number'&&c.market_cap_rank>0?c.market_cap_rank:Infinity
      matches.sort((a,b)=>rank(a)-rank(b))
      const metadata=matches.map(c=>({id:c.id,name:c.name,symbol:c.symbol,market_cap_rank:c.market_cap_rank}))
      if(matches.length===1 || matches.length>1&&Number.isFinite(rank(matches[0]))&&rank(matches[0])<rank(matches[1]))return {coinId:matches[0].id,assetName:matches[0].name,matches:metadata,selection:matches.length===1?'exact':'market_cap_rank',...(params.platform?{platform:payload.platform}:{})}
      return {coinId:null,reason:matches.length?'ambiguous':'not_found',matches:metadata}
    }
    case 'get_coin_market_chart': {
      const points=toPairs(payload?.points)
      return {...coinInfo(payload?.coin,params.coinId),series:points.map(p=>p[1]),timestamps:points.map(p=>p[0]),xLabels:points.map(p=>labelFromTs(p[0],true))}
    }
    case 'get_coin_ohlc':
    case 'get_pool_ohlcv': {
      const coin=tool==='get_coin_ohlc'
      const candles=candlesFrom(coin?payload?.ohlc:payload?.ohlcv,params.timeframe,params.limit,!coin)
      return {...(coin?coinInfo(payload?.coin,params.coinId):{}),series:candles.map(c=>c.c),candles,timestamps:candles.map(c=>c.t),xLabels:candles.map(c=>labelFromTs(c.t,true)),meta:payload?.meta}
    }
    case 'get_coins_market_chart': {
      const rows=exactCoinRows(payload?.series,params)
      const normalized=rows.map((row,i)=>{let points;try{points=toPairs(row.points)}catch(err){throw new Error(`Invalid history for ${row.id}: ${err?.message??err}`)}if(points.length<2)throw new Error(`Missing historical series for ${row.id}`);return {id:row.id,name:row.name,label:String(row.symbol||row.name||row.id).toUpperCase(),color:['violet','blue','orange','indigo','cyan'][i%5],image:row.image,values:points.map(p=>p[1]),timestamps:points.map(p=>p[0])}})
      return {series:normalized[0].values,seriesList:normalized,timestamps:normalized[0].timestamps,xLabels:normalized[0].timestamps.map(t=>labelFromTs(t,true))}
    }
    case 'get_coin_bubbles': {
      const rows=exactCoinRows(payload?.markets,params)
      const bubbles=rows.map(row=>{const change=row[`price_change_percentage_${params.window}_in_currency`]??(params.window==='24h'?row.price_change_percentage_24h:undefined);const size=params.metric==='volume'?row.total_volume:row.market_cap;if(!number(change)||!number(size)||size<0)throw new Error('Requested bubble statistic unavailable');return {label:String(row.symbol||row.name||row.id).toUpperCase(),id:row.id,x:change,y:row.total_volume,r:size,color:change>=0?'up':'down',image:row.image}})
      return {series:bubbles.map(b=>b.r),bubbles,xLabels:bubbles.map(b=>b.label),scope:payload?.scope}
    }
    case 'get_token_holders_chart': {
      const points=toPairs(payload?.holders)
      const token=payload?.token
      return {metadataError:typeof payload?.metadataError==='string'?payload.metadataError:undefined,assetName:typeof token?.name==='string'&&token.name.trim()?token.name:typeof token?.symbol==='string'&&token.symbol.trim()?token.symbol:undefined,image:typeof token?.image==='string'?token.image:undefined,series:points.map(p=>p[1]),timestamps:points.map(p=>p[0]),xLabels:points.map(p=>labelFromTs(p[0],true))}
    }
    case 'get_pool_volume' : {
      // A one-day request yields one observation: the line renderer requires >=2.
      const candles=candlesFrom(payload?.ohlcv,'1d',params.days,true)
      return {series:candles.map(c=>c.v),timestamps:candles.map(c=>c.t),xLabels:candles.map(c=>labelFromTs(c.t,true))}
    }
    default: throw new Error('Unsupported normalization')
  }
}

/**
 * The hosted `execute` tool now wraps whatever `run()` returns under `result`.
 * Unwrap that envelope so the normalizers keep reading flat payloads.
 */
function unwrapExecute(payload) {
  return payload && typeof payload === 'object' && payload.result && typeof payload.result === 'object'
    ? payload.result
    : payload
}

function parseContent(result) {
  if (result?.isError) {
    const text = result?.content?.[0]?.text ?? 'CoinGecko MCP execute failed'
    throw new Error(text)
  }
  const text = result?.content?.find?.((c) => c.type === 'text')?.text
  if (!text) return result
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('CoinGecko MCP returned non-JSON data')
  }
}

export function timestampMs(ts: any) {
  if (ts===null||ts===undefined||ts==='') return NaN
  const numeric=Number(ts)
  return Number.isFinite(numeric)?(Math.abs(numeric)<100_000_000_000?numeric*1000:numeric):Date.parse(String(ts))
}
function toPairs(value) {
  if (!Array.isArray(value)) throw new Error('Missing historical series')
  const rows=value.map(p=>Array.isArray(p)?[timestampMs(p[0]),p[1]]:[timestampMs(p?.t??p?.timestamp??p?.date),p?.v??p?.value??p?.holders??p?.holder_count??p?.count])
  if(rows.some(p=>!number(p[0])||!number(p[1])||p[1]<0))throw new Error('Invalid historical observation')
  rows.sort((a,b)=>a[0]-b[0]);if(new Set(rows.map(p=>p[0])).size!==rows.length)throw new Error('Duplicate timestamps')
  return rows
}
export function labelFromTs(ts, hours = false) {
  const d=new Date(timestampMs(ts))
  if(Number.isNaN(d.getTime()))throw new Error('Invalid timestamp')
  return hours?`${d.toISOString().slice(0,10)} ${d.toISOString().slice(11,16)} UTC`:d.toISOString().slice(0,10)
}

function q(s) {
  return JSON.stringify(String(s))
}
