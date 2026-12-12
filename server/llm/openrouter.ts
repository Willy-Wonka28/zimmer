/** The only natural-language reasoning operation in Zimmer. No classifier,
 * regex intent fallback, secondary caption call or automatic model switch. */
import { validateChartRequest, adapterFor } from '../mcp/chart-schema.ts'
import { log, redactDiagnostic } from '../logger.ts'

export const CAPTION_TEMPLATES = [
  '{asset} {direction} by {absolute_change_pct}% over the observed period.',
  '{asset}: {change_pct}% change over the observed period.',
  '{asset} ranged from {period_low} to {period_high} over the observed period.',
  '{asset}: {first} at the start and {last} at the end.',
  '{asset} remained unchanged over the observed period.',
] as const

export const SYSTEM_PLAN = `You are Zimmer's only intent planner. Call exactly one offered planning function. Do not execute data tools or invent data. Preserve explicit assets, metric, timeframe, count and granularity. USD only. For simple "ETH vs SOL, last 7 days" use plan_comparison, assets Ethereum and Solana, metric coin_price, days 7, comparisonMode relative. For generic price comparisons use relative percentage performance; for explicit USD price use absolute. Market cap and volume comparisons default to absolute. Use comparison for historical comparisons, race for requested changing ranks, and bubbles for a snapshot. A bubble race is not supported; select a compatible historical race only if it preserves the requested metric and period, explaining the alternative in one short sentence. Use full precise coin names as lookup queries, not ambiguous tickers when you know the name (e.g. Jito Staked SOL). Preserve an explicitly requested network as coinPlatform or coinPlatforms keyed by query. Supply coinId or coins only when the user explicitly gives canonical CoinGecko IDs; otherwise use lookup queries. For explicit contract addresses without a supported lookup, clarify the coin name and network. For ecosystem categories use full names (e.g. Solana Ecosystem); for memecoins use Meme. Preserve combined category scope. The backend verifies all identities. For groups with no named assets, use the category or global universe and omit limit unless explicitly requested; default 10. For races omit granularity unless explicitly requested; default 4h for 1–7 days, 1d for longer. For biggest movers use absolute_change ranking; for unspecified bubble size use market_cap; for unspecified bubble window use 24h; gainers/losers only if requested. Do not substitute market cap for price or token volume for ecosystem DEX volume. Use a brief clarification only when materially ambiguous; decline unsupported data. No titles, captions, implementation details or numeric results. Tool parameters and available adapters are the capability catalogue. Endpoint access is verified during execution.`

const str={type:'string',minLength:1,maxLength:256}
const en=(...values:string[])=>({type:'string',enum:values})
const days={type:'integer',minimum:1,maximum:365}
const group={coins:{type:'array',items:str,minItems:2,maxItems:10},coinPlatforms:{type:'object',additionalProperties:str,description:'Optional explicit network for a named query; keys must match coinQueries.'},coinQueries:{type:'array',items:str,minItems:2,maxItems:10},category:str,limit:{type:'integer',minimum:2,maximum:10}}
const granularity=en('1h','4h','12h','1d')
const alternative={type:'string',maxLength:160,description:'Only for an incompatible requested visualization: explain the alternative in one short sentence.'}
const pool={network:str,poolQuery:str,poolAddress:str,poolDex:str}
const coinLookup={coinQuery:str,coinId:str,coinPlatform:str}
const interval={timeframe:en('1h','4h','1d'),limit:{type:'integer',minimum:10,maximum:500}}
const tool=(name:string,description:string,properties:any,required:string[])=>({type:'function',function:{name,description,parameters:{type:'object',properties:{...properties,...(name.startsWith('plan_')?{alternative}: {})},required,additionalProperties:false}}})
export const PLANNING_TOOLS=[
  tool('plan_history','One coin historical price, market cap or rolling 24h total trading volume.',{...coinLookup,metric:en('coin_price','coin_market_cap','coin_volume'),days},['metric','days']),
  tool('plan_comparison','Historical multi-line comparison, not a race. Relative price performance by default; absolute for explicitly requested USD prices.',{coinQueries:group.coinQueries,coins:group.coins,coinPlatforms:group.coinPlatforms,days,metric:en('coin_price','coin_market_cap','coin_volume'),granularity,comparisonMode:en('relative','absolute')},['metric','days']),
  tool('plan_bar_race','Historical horizontal bar ranking over time. Choose explicit coinQueries or a category name (global for all coins); category leaders are selected by current market cap.',{...group,days,metric:en('price','market_cap','volume'),granularity},['metric','days']),
  tool('plan_bubble','Cross-sectional bubble snapshot. Choose coinQueries or category (global for all coins). Rank category by market cap, volume, absolute change, gainers or losers. Size is current market cap or volume; colour is price change.',{...group,window:en('1h','24h','7d','14d','30d','200d','1y'),metric:en('market_cap','volume'),ranking:en('market_cap','volume','absolute_change','gainers','losers')},['window','metric']),
  tool('plan_coin_candles','Coin OHLC (no volume). 4h automatic granularity; 1h/1d may require paid tier. Limit is number of candles, not days.',{...coinLookup,...interval},['timeframe','limit']),
  tool('plan_pool_candles','Specific on-chain pool OHLCV. Supply exact pool address or pair lookup and network; optional DEX ID.',{...pool,...interval},['network','timeframe','limit']),
  tool('plan_pool_volume','Daily USD trading volume for one specific pool, not historical liquidity or ecosystem volume.',{...pool,days:{type:'integer',minimum:2,maximum:365}},['network','days']),
  tool('plan_holder_history','Historical token holder count (7 or 30 days, may require paid access). Specify network and coin lookup or contract address.',{network:str,coinQuery:str,tokenAddress:str,days:{type:'integer',enum:[7,30]}},['network','days']),
  tool('clarify_request','Ask one concise question when the request is materially ambiguous.',{reason:{type:'string',minLength:1,maxLength:160}},['reason']),
  tool('decline_request','Explain an unsupported or non-chart request in one concise sentence.',{reason:{type:'string',minLength:1,maxLength:160}},['reason']),
]
const route:Record<string,{chartType:string,adapter:string,metric?:string}>={
  plan_history:{chartType:'line',adapter:'get_coin_market_chart'},
  plan_comparison:{chartType:'line',adapter:'get_coins_market_chart'},
  plan_bar_race:{chartType:'bar_race',adapter:'get_coins_market_chart'},
  plan_bubble:{chartType:'bubble',adapter:'get_coin_bubbles'},
  plan_coin_candles:{chartType:'candlestick',adapter:'get_coin_ohlc'},
  plan_pool_candles:{chartType:'candlestick',adapter:'get_pool_ohlcv'},
  plan_pool_volume:{chartType:'line',adapter:'get_pool_volume',metric:'pool_volume'},
  plan_holder_history:{chartType:'line',adapter:'get_token_holders_chart',metric:'holder_history'},
}
export function availablePlanningTools(catalogue:any){
  const names=new Set((catalogue?.adapters??[]).map((x:any)=>x.name))
  return PLANNING_TOOLS.filter(t=>{const name=t.function.name,r=route[name];if(!r)return true;if(!names.has(r.adapter))return false;return !['plan_history','plan_comparison','plan_coin_candles'].includes(name)||names.has('resolve_coin')})
}
export function parsePlan(raw:string,name:string){
  const p=JSON.parse(raw)
  const spec=PLANNING_TOOLS.find(t=>t.function.name===name)?.function.parameters
  if(!spec||!p||typeof p!=='object'||Array.isArray(p))throw new Error('Invalid planning response')
  const short=(v:any,max=160)=>typeof v==='string'&&v.trim().length>0&&v.length<=max
  const cosmetic=name.startsWith('plan_')?['title','caption','caption_template']:[]
  const unexpected=Object.keys(p).filter(k=>!Object.hasOwn(spec.properties,k)&&!cosmetic.includes(k))
  if(unexpected.length)throw new Error(`Unexpected plan fields: ${unexpected.join(', ')}`)
  // A stale model response may still carry a title/caption. Neither affects intent.
  for(const field of cosmetic)delete p[field]
  if(spec.required.some(k=>p[k]===undefined))throw new Error(`Missing required fields: ${spec.required.filter(k=>p[k]===undefined).join(', ')}`)
  if(name==='decline_request'||name==='clarify_request'){
    if(!short(p.reason))throw new Error('Invalid decline response')
    return {action:name,reason:p.reason}
  }
  const r=route[name],params={...p};delete params.alternative
  const explanation=typeof p.alternative==='string'&&p.alternative.trim()?p.alternative.trim().slice(0,160):undefined
  if(r.metric)params.metric=r.metric
  const groupTool=['plan_comparison','plan_bar_race','plan_bubble'].includes(name)
  const defaultedLimit=groupTool&&!params.coinQueries&&!params.coins&&params.limit===undefined
  if(groupTool&&!params.coinQueries&&!params.coins){params.category=params.category??'global';params.limit=params.limit??10}
  if(name==='plan_comparison')params.comparisonMode=params.comparisonMode??(params.metric==='coin_price'?'relative':'absolute')
  if(name==='plan_comparison'&&!params.coinQueries&&!params.coins)throw new Error('Comparison requires explicitly selected assets')
  if(name==='plan_bar_race'||name==='plan_comparison')params.granularity=params.granularity??(params.days<=7?'4h':'1d')
  const checked=validateChartRequest(r.chartType,params)
  if(!checked.ok)throw new Error(`Invalid chart parameters: ${checked.errors.join(' ')}`)
  if(adapterFor(r.chartType,params)!==r.adapter)throw new Error('Incompatible chart data tool')
  return {action:explanation?'generate_alternative':'generate_chart',chartType:r.chartType,dataTool:r.adapter,params,message:explanation,defaultedLimit,captionTemplate:undefined}
}

function normalizeKeys({apiKey,apiKeys}: {apiKey?:string,apiKeys?:string[]}) {
  const source=Array.isArray(apiKeys)&&apiKeys.length?apiKeys:[apiKey]
  return [...new Set(source.flatMap(v=>typeof v==='string'?v.split(/[\s,]+/):[]).map(v=>v.trim()).filter(Boolean))]
}
export function createLlm({apiKey,apiKeys,model,fetchImpl=fetch,baseUrl='https://openrouter.ai/api/v1'}: {apiKey?:string,apiKeys?:string[],model?:string,fetchImpl?:typeof fetch,baseUrl?:string}={}) {
  const keys=normalizeKeys({apiKey,apiKeys})
  if (!keys.length) return {enabled:false,keyCount:0,plan:undefined}
  let cursor=0
  return {
    enabled:true,keyCount:keys.length,model,
    async plan(prompt: string, catalogue: unknown) {
      const cat = catalogue as any
      const tools=availablePlanningTools(cat)
      const context=JSON.stringify({transport:(cat?.upstream??[]).map(t=>t.name),access:cat?.access??'unknown; verified during execution',lookups:(cat?.adapters??[]).map(t=>t.name).filter(n=>n.startsWith('resolve_'))})
      const messages=[{role:'system',content:`${SYSTEM_PLAN}\nUpstream: ${context}`},{role:'user',content:prompt}]
      // Rotate credentials only for explicit provider rate limits. Never call a
      // different model or retry an otherwise successful planning response.
      for (let i=0;i<keys.length;i++) {
        const key=keys[cursor]
        const started=Date.now()
        const res=await fetchImpl(`${baseUrl}/chat/completions`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${key}`,'HTTP-Referer':'https://zimmer.chat','X-Title':'Zimmer'},signal:AbortSignal.timeout(60_000),body:JSON.stringify({model,messages,temperature:0.1,max_tokens:4096,reasoning:{effort:'low',exclude:true},tools,tool_choice:'required',provider:{require_parameters:true}})})
        if (!res.ok) {const detail=await res.text().catch(()=>'<unreadable response>');log.warn('llm.http_error',{model,status:res.status,detail:redactDiagnostic(detail),duration_ms:Date.now()-started})}
        if (res.status===429) {cursor=(cursor+1)%keys.length;continue}
        if (!res.ok) {const e:any=new Error(`OpenRouter HTTP ${res.status}`);e.status=res.status;throw e}
        const data:any=await res.json()
        const choice=data?.choices?.[0], message=choice?.message, calls=message?.tool_calls
        const usage=data?.usage
        log.info('llm.plan_response',{model,provider:data?.provider,generation_id:data?.id,finish_reason:choice?.finish_reason,native_finish_reason:choice?.native_finish_reason,prompt_tokens:usage?.prompt_tokens,completion_tokens:usage?.completion_tokens,reasoning_tokens:usage?.completion_tokens_details?.reasoning_tokens,content_length:typeof message?.content==='string'?message.content.length:0,tool_calls:Array.isArray(calls)?calls.length:0,arguments_length:Array.isArray(calls)?calls.reduce((n,c)=>n+(typeof c?.function?.arguments==='string'?c.function.arguments.length:0),0):0,duration_ms:Date.now()-started,plans:redactDiagnostic(calls)})
        const reject=(code:string,detail:string)=>{log.warn('llm.plan_invalid',{model,code,validation_error:redactDiagnostic(detail),plans:redactDiagnostic(calls),generation_id:data?.id});const e:any=new Error(detail);e.code=code;throw e}
        if(choice?.finish_reason==='length')reject('PLAN_TRUNCATED','Planning output exceeded token budget')
        if(data?.error||choice?.finish_reason==='error'||choice?.finish_reason==='content_filter'){log.error('llm.provider_error',{model,generation_id:data?.id,detail:redactDiagnostic(data?.error??choice?.finish_reason)});reject('PLAN_PROVIDER_ERROR','Provider did not complete planning')}
        if(!Array.isArray(calls)||calls.length!==1||!tools.some(t=>t.function.name===calls[0]?.function?.name)||typeof calls[0]?.function?.arguments!=='string')reject('PLAN_INVALID','Expected exactly one available planning tool call')
        try{return parsePlan(calls[0].function.arguments,calls[0].function.name)}catch(err){reject('PLAN_INVALID',err instanceof SyntaxError?'Invalid JSON arguments':String(err?.message??err))}

      }
      const e:any=new Error('OpenRouter HTTP 429');e.status=429;throw e
    },
  }
}
