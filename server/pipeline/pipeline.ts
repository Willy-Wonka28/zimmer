/** Shared, fail-closed execution pipeline. Natural-language interpretation is
 * performed exactly once by the configured model. The executor never reads the
 * prompt to choose a coin, metric, interval, chart or data source. */
import { createHash } from 'node:crypto'
import { computeInsight } from './insight.ts'
import { pickAttribution } from './attribution.ts'
import { decideQuota, createAccountStore, FREE_LIMIT } from './quota.ts'
import { validateChartRequest, adapterFor } from '../mcp/chart-schema.ts'
import { COINGECKO_MCP_TOOLS } from '../mcp/coingecko-tools.ts'
import { CAPTION_TEMPLATES } from '../llm/openrouter.ts'
import { buildEmbedSnippet } from '../export/snippet.ts'
import { log as defaultLog } from '../logger.ts'
import { safeLogoUrl } from '../export/images.ts'

const PALETTE = ['violet','blue','indigo','orange','cyan']
const finite = (v: any) => typeof v==='number' && Number.isFinite(v)
const short = (v:any) => typeof v==='string' && !!v.trim() && v.length<=160
class ExecutionError extends Error { constructor(message: string, publicCode: string) { super(message); this.name=publicCode } }
const fail = (message:string,code:string) => {throw new ExecutionError(message,code)}

export function createPipeline(deps: any) {
  const store=deps.store??createAccountStore()
  const freeLimit=deps.freeLimit??FREE_LIMIT
  const log=deps.log??defaultLog
  const liveCache=new Map<string,any>()
  const refreshes=new Map<string,Promise<any>>()
  async function execute(chartType: string, input: any, requestedTool: string|undefined, template: any, resolve=true) {
    const initial=validateChartRequest(chartType,input)
    if(!initial.ok)fail('The AI selected unsupported chart parameters.','INVALID_PLAN')
    const params={...input}
    const tool=adapterFor(chartType,params)
    if(requestedTool!==undefined && requestedTool!==tool)fail('Selected data tool cannot supply this chart.','INVALID_PLAN')
    if(resolve) {
      async function resolveCoin(query:string) {
        const result=await deps.mcpClient.call('resolve_coin',{query})
        if(!result?.coinId)fail(result?.reason==='ambiguous'?'Multiple coins match that name. Specify the full name.':'No exact coin match found on CoinGecko.','ASSET_NOT_RESOLVED')
        return result.coinId
      }
      if(params.coinQuery!==undefined){params.coinId=await resolveCoin(params.coinQuery);delete params.coinQuery}
      if(params.metric==='holder_history'&&!params.tokenAddress){
        const result=await deps.mcpClient.call('resolve_token',{coinId:params.coinId,network:params.network})
        if(!result?.tokenAddress)fail('No unique token address found on the requested network.','ASSET_NOT_RESOLVED')
        params.tokenAddress=result.tokenAddress;delete params.coinId
      }
      if(params.poolQuery!==undefined){
        const result=await deps.mcpClient.call('resolve_pool',{query:params.poolQuery,network:params.network,dex:params.poolDex})
        if(!result?.poolAddress)fail(result?.reason==='ambiguous'?'Multiple pools match. Specify the DEX or pool address.':'No matching pool found on that network.','ASSET_NOT_RESOLVED')
        params.poolAddress=result.poolAddress;delete params.poolQuery;delete params.poolDex
      }
      if(params.coinQueries!==undefined){params.coins=await Promise.all(params.coinQueries.map(resolveCoin));delete params.coinQueries}
    }
    const checked=validateChartRequest(chartType,params)
    if(!checked.ok)fail('The resolved chart parameters are invalid.','INVALID_PLAN')
    const raw=await deps.mcpClient.call(tool,params)
    const chart=buildChart(chartType,params,raw,template)
    return {chart,params,tool,source:chart.sourceKind,caption:chart.caption}
  }
  function describeError(err:any) {
    if(err instanceof ExecutionError)return {code:err.name,text:err.message}
    const msg=String(err?.message??err)
    if(/429|rate limit/i.test(msg))return {code:'DATA_RATE_LIMIT',text:'CoinGecko is temporarily rate-limited. Try again shortly.'}
    if(/401|403|access tier|paid plan|subscription/i.test(msg))return {code:'DATA_ACCESS_RESTRICTED',text:'CoinGecko denied access to the requested data.'}
    if(/timeout|fetch failed|503|502|504/i.test(msg))return {code:'DATA_PROVIDER_UNAVAILABLE',text:'CoinGecko is temporarily unavailable.'}
    return {code:'DATA_UNAVAILABLE',text:'CoinGecko did not return enough valid data for this request.'}
  }
  return {
    store,
    async run(req:any):Promise<any> {
      const surface=req.surface??'web'
      const account=store.get(req.wallet)
      const paidAccess=req.paymentVerified===true||account.unlimited===true||account.paymentCredits>0||(deps.verifyPayment?await deps.verifyPayment(req.wallet):false)
      const quota=decideQuota({generationsUsed:account.generationsUsed,freeLimit,paymentVerified:paidAccess,unlimited:account.unlimited===true})
      const usage=()=>{const a=store.get(req.wallet);return {remaining:Math.max(0,freeLimit-a.generationsUsed),paymentCredits:a.paymentCredits,unlimited:a.unlimited}}
      if(!quota.allowed)return {ok:false,kind:'limit',text:'Your free chart limit has been reached.',quota,...usage()}
      store.increment(req.wallet)
      const error=(text:string,code:string)=>({ok:false,kind:'error',text,code,...usage()})
      // Explicit MCP calls have already been interpreted by their calling model.
      // A web request cannot bypass the planner with an injected chartType.
      const explicit=surface==='mcp' && (req.chartType!==undefined||req.params!==undefined)
      let plan:any
      if(explicit) plan={action:'generate_chart',chartType:req.chartType,params:req.params}
      else {
        if(typeof deps.llm?.plan!=='function')return error('Zimmer’s AI service is unavailable.','AI_UNAVAILABLE')
        let listing:any
        try {listing=await deps.mcpClient.discover();if(!Array.isArray(listing?.tools))throw new Error('Invalid catalogue')}
        catch(err){log.warn?.('pipeline.discovery_failed',{error:String(err)});return error('CoinGecko is temporarily unavailable.','DATA_PROVIDER_UNAVAILABLE')}
        const wireNames=new Set(listing.tools.map(t=>t.name))
        const adapters=COINGECKO_MCP_TOOLS.filter(t=>wireNames.has('execute')||wireNames.has(t.name))
        if(!adapters.length)return error('CoinGecko has no compatible data tools.','DATA_TOOLS_UNAVAILABLE')
        try{plan=await deps.llm.plan(req.prompt,{upstream:listing.tools,adapters,access:listing.access??'unknown'})}
        catch(err){log.warn?.('pipeline.plan_failed',{error:String(err)});return error(err?.status===429?'Zimmer’s AI service is temporarily rate-limited.':err?.status||err?.code==='PLAN_PROVIDER_ERROR'?'Zimmer’s AI service is temporarily unavailable.':err?.code==='PLAN_TRUNCATED'?'The AI response was incomplete. Try again.':'The AI returned an invalid plan. Try again.','PLAN_FAILED')}
        if(['decline_request','clarify_request'].includes(plan?.action)&&short(plan.reason))return {ok:true,kind:'decline',decision:plan.action,text:plan.reason,...usage()}
        if(!['generate_chart','generate_alternative'].includes(plan?.action)||!adapters.some(t=>t.name===plan.dataTool)||plan.action==='generate_alternative'&&!short(plan.message))return error('Zimmer returned an invalid chart plan. Try again.','INVALID_PLAN')
        if(plan.params?.poolQuery&&!adapters.some(t=>t.name==='resolve_pool'))return error('CoinGecko pool lookup is unavailable.','DATA_TOOLS_UNAVAILABLE')
        if(plan.params?.metric==='holder_history'&&!plan.params?.tokenAddress&&!adapters.some(t=>t.name==='resolve_token'))return error('CoinGecko token lookup is unavailable.','DATA_TOOLS_UNAVAILABLE')
        if((plan.params?.coinQuery||plan.params?.coinQueries)&&!adapters.some(t=>t.name==='resolve_coin'))return error('CoinGecko asset lookup is unavailable.','DATA_TOOLS_UNAVAILABLE')
      }
      let result:any
      try{result=await execute(plan.chartType,plan.params,explicit?undefined:plan.dataTool,plan.captionTemplate)}
      catch(err){log.warn?.('pipeline.execution_failed',{error:String(err),chartType:plan.chartType,tool:plan.dataTool});const e=describeError(err);return error(e.text,e.code)}
      const {chart,params,tool,source,caption}=result
      const attribution=pickAttribution(source)
      // Immutable snapshot: exports always represent the actual generated data.
      const id=`${plan.chartType}-${createHash('sha256').update(JSON.stringify(chart)).digest('hex').slice(0,24)}`
      chart.id=id
      const fetchedAt=Date.now()
      const refresh={chartType:plan.chartType,params,tool,source,captionTemplate:plan.captionTemplate,lastFetchedAt:fetchedAt}
      deps.artifacts?.set(id,{chart,attribution,refresh})
      if(quota.decision==='zimmer-paid'&&!account.unlimited)store.consumePaymentCredit(req.wallet)
      const exports={gif:`/api/charts/${id}/export?format=gif`,mp4:`/api/charts/${id}/export?format=mp4`}
      const embed=buildEmbedSnippet(id,{source,base:deps.publicBaseUrl,height:chart.frames?520:440})
      const artifact={id,chartType:plan.chartType,params,artifact:exports.gif,exports,embed,attribution,caption,insight:chart.insight}
      const intent={answerable:true,branch:'answer',tool,reason:explicit?'explicit structured MCP request':'model execution plan'}
      log.info?.('pipeline.chart_ready',{id,tool,chartType:plan.chartType,source})
      if(surface==='mcp')return {ok:true,kind:'artifact',artifact,quota,intent,...usage()}
      return {ok:true,kind:'chart',...(plan.action==='generate_alternative'?{alternativeMessage:plan.message}:{}),text:plan.action==='generate_alternative'?`${plan.message}\n\n${caption}`:caption,chart,chartType:plan.chartType,params,caption,attribution,exports,embed,insight:chart.insight,quota,intent,dataSource:source,dataTool:tool,...usage()}
    },
    async refreshArtifact(id:string,{maxAgeMs=180_000}: {maxAgeMs?:number}={}) {
      const original=deps.artifacts?.get(id)
      if(!original)return null
      const r=original.refresh
      if(!r)return {...original,stale:false}
      const cached=liveCache.get(id)??{chart:original.chart,lastFetchedAt:r.lastFetchedAt,stale:false}
      if(Date.now()-cached.lastFetchedAt<maxAgeMs)return {...original,chart:cached.chart,refresh:{...r,lastFetchedAt:cached.lastFetchedAt},stale:cached.stale}
      if(!refreshes.has(id))refreshes.set(id,(async()=>{
        try{const fresh=await execute(r.chartType,r.params,r.tool,r.captionTemplate,false);const entry={chart:{...fresh.chart,id},lastFetchedAt:Date.now(),stale:false};liveCache.set(id,entry);return entry}
        catch(err){log.warn?.('pipeline.refresh_failed',{id,error:String(err)});return {...cached,stale:true}}
      })().finally(()=>refreshes.delete(id)))
      const next=await refreshes.get(id)
      if(liveCache.size>500)liveCache.delete(liveCache.keys().next().value)
      return {...original,chart:next.chart,refresh:{...r,lastFetchedAt:next.lastFetchedAt},stale:next.stale}
    },
  }
}

function numericSeries(v:any):number[] {if(!Array.isArray(v)||v.length<2||!v.every(x=>finite(x)&&x>=0))fail('Insufficient valid historical observations.','DATA_UNAVAILABLE');return v}
function timestamps(v:any,n:number):number[]{if(!Array.isArray(v)||v.length!==n||v.some((x,i)=>!finite(x)||x<=0||i>0&&x<=v[i-1]))fail('Invalid or missing observation timestamps.','DATA_UNAVAILABLE');return v}
const dateLabel=(t:number)=>new Date(t).toISOString().slice(0,16).replace('T',' ')+' UTC'
const color=()=>PALETTE[Math.floor(Math.random()*PALETTE.length)]
const metricLabel=(m:string)=>({coin_price:'price',coin_market_cap:'market cap',coin_volume:'rolling 24h trading volume',market_cap:'market cap',volume:'rolling 24h trading volume',price:'price',holder_history:'holder count',pool_volume:'daily pool trading volume'}[m]??m)
export function buildChart(chartType:string,p:any,raw:any,template:any):any {
  const onchain=!!p.poolAddress||p.metric==='holder_history'
  const sourceKind=onchain?'geckoterminal':'coingecko'
  const source=onchain?`GeckoTerminal · ${p.network} · UTC`:'CoinGecko · USD · UTC'
  const asset=String(raw?.assetName??p.coinId??p.tokenAddress??p.poolAddress??'').slice(0,100)
  const chart:any={id:'pending',sourceKind,source,unit:p.metric==='holder_history'?'count':['coin_price','price'].includes(p.metric)||chartType==='candlestick'?'usd':'usdCompact',kind:chartType==='bar_race'?'bar':chartType,series:[],xLabels:[]}
  if(chartType==='bubble') {
    const b=raw?.bubbles
    if(!Array.isArray(b)||b.length<2||b.length>10||b.length!==(p.coins?.length??p.limit)||b.some(v=>!short(v.label)||!finite(v.x)||!finite(v.r)||v.r<0))fail('Requested bubble statistics are unavailable.','DATA_UNAVAILABLE')
    chart.bubbles=b.map(v=>({label:v.label,x:v.x,y:finite(v.y)?v.y:0,r:v.r,color:v.x>=0?'up':'down',image:safeLogoUrl(v.image)}))
    chart.series=[{label:metricLabel(p.metric),values:b.map(v=>v.r),color:'blue'}]
    chart.xLabels=b.map(v=>v.label)
    chart.window=p.window;chart.bubbleMetric=p.metric
    chart.title=`${p.category?`${p.category} · `:''}${b.length} coins · ${p.window} price change`
    chart.caption=`Bubble size: ${metricLabel(p.metric)}. Colour: ${p.window} price change.`
    return chart
  }
  if(chartType==='bar_race') {
    const list=raw?.seriesList
    if(!Array.isArray(list)||list.length!==(p.coins?.length??p.limit)||list.length<2||list.length>10)fail('Insufficient matching historical series.','DATA_UNAVAILABLE')
    const normalized=list.map((s,i)=>{const values=numericSeries(s.values);return {id:String(s.id??s.label),label:String(s.label),values,timestamps:timestamps(s.timestamps,values.length),color:PALETTE[i%PALETTE.length],image:safeLogoUrl(s.image)}})
    const maps=normalized.map(s=>new Map(s.timestamps.map((t,i)=>[t,s.values[i]])))
    const common=normalized[0].timestamps.filter(t=>maps.every(m=>m.has(t)))
    if(common.length<2)fail('The requested assets have no matching historical timestamps.','DATA_UNAVAILABLE')
    const take=common.length>120?Array.from({length:120},(_,i)=>common[Math.round(i*(common.length-1)/119)]):common
    chart.series=normalized.map((s,i)=>({label:s.label,color:s.color,image:s.image,values:take.map(t=>maps[i].get(t))}))
    chart.timestamps=take;chart.xLabels=take.map(dateLabel)
    chart.frames=take.map(t=>({label:dateLabel(t),items:normalized.map((s,i)=>({id:s.id,label:s.label,value:maps[i].get(t),color:s.color,image:s.image})).sort((a,b)=>b.value-a.value)}))
    chart.title=`${p.category?`${p.category} · `:''}${metricLabel(p.metric)} race · ${p.days}d`
    chart.caption=p.category?`Historical ${metricLabel(p.metric)} of today's ${list.length} category leaders, at matching UTC observations.`:`Historical ${metricLabel(p.metric)} of ${list.length} coins at matching UTC observations.`
    return chart
  }
  const series=numericSeries(raw?.series)
  const times=timestamps(raw?.timestamps,series.length)
  chart.timestamps=times;chart.xLabels=times.map(dateLabel)
  chart.image=safeLogoUrl(raw?.image)
  const label=chartType==='candlestick'?`${asset} close`:`${asset} ${metricLabel(p.metric)}`
  chart.series=[{label,color:color(),values:series}]
  chart.title=chartType==='candlestick'?`${asset} ${onchain?'OHLCV':'OHLC'} · ${p.timeframe} · ${p.limit} candles`:`${asset} ${metricLabel(p.metric)} · ${p.days}d`
  let insight=computeInsight(series)
  if(chartType==='candlestick') {
    if(!Array.isArray(raw.candles)||raw.candles.length!==series.length||raw.candles.length!==p.limit||raw.candles.some((c,i)=>![c.o,c.h,c.l,c.c,c.t].every(finite)||c.t!==times[i]||c.c!==series[i]||c.l>Math.min(c.o,c.c)||c.h<Math.max(c.o,c.c)))fail('Valid candles are unavailable for the requested interval.','DATA_UNAVAILABLE')
    chart.candles=raw.candles
    insight={...insight,...candleInsight(raw.candles)}
  }
  chart.insight=insight
  chart.caption=fillCaption(template,insight,series,label)
  return chart
}
export function candleInsight(candles:any[]) {
  let maxPct=0, at=0
  for(let i=0;i<candles.length;i++){const {o,c}=candles[i];if(o>0){const pct=Math.abs((c-o)/o*100);if(pct>maxPct){maxPct=pct;at=i}}}
  return {maxCandleMovePct:Math.round(maxPct*100)/100,sharpMove:maxPct>=5,sharpMoveIndex:at}
}
export function fillCaption(template:any,insight:any,values:number[],asset:string) {
  if(insight.deltaPct===null)return `${asset}: percentage change unavailable (zero starting value).`
  if(insight.delta===0)return `${asset} remained unchanged over the observed period.`
  const stats={asset,direction:insight.delta>0?'increased':'decreased',change_pct:insight.deltaPct,absolute_change_pct:Math.abs(insight.deltaPct),first:insight.first,last:insight.last,period_low:Math.min(...values),period_high:Math.max(...values)}
  const selected=CAPTION_TEMPLATES.includes(template)&&template!==CAPTION_TEMPLATES[4]?template:CAPTION_TEMPLATES[0]
  return selected.replace(/\{([^}]+)\}/g,(_,k)=>String(stats[k]))
}
