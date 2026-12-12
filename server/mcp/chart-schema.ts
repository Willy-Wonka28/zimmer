/** Canonical capabilities shared by the planner, MCP and execution validator.
 * No asset, network, metric or period is silently inferred here. */
export const CHART_TYPES = ['bar_race', 'bubble', 'line', 'candlestick']
export const WINDOWS = ['1h', '24h', '7d', '14d', '30d', '200d', '1y']
const text = (v: any) => typeof v === 'string' && v.trim().length > 0 && v.length <= 256
const int = (v: any, lo: number, hi: number) => Number.isInteger(v) && v >= lo && v <= hi
const ids = (v: any) => Array.isArray(v) && v.length >= 2 && v.length <= 10 && v.every(text) && new Set(v).size === v.length
const coinFields = { coinId: { type: 'string' }, coinPlatform: {type:'string'}, coinQuery: { type: 'string', description: 'Exact coin name, symbol or ID; resolve with CoinGecko search before retrieval.' } }
const groupFields = { coins: {type:'array', items:{type:'string'}, minItems:2,maxItems:10}, coinQueries:{type:'array',items:{type:'string'},minItems:2,maxItems:10}, coinPlatforms:{type:'object',additionalProperties:{type:'string'}}, category:{type:'string'}, limit:{type:'integer',minimum:2,maximum:10} }
const enumField = (...values: string[]) => ({type:'string',enum:values})
const days = {type:'integer',minimum:1,maximum:365}
export const GRANULARITIES = ['1h','4h','12h','1d']
export const RANKINGS = ['market_cap','volume','absolute_change','gainers','losers']
const lineMetric = ['coin_price','coin_market_cap','coin_volume','holder_history','pool_volume']
export const CHART_PARAM_SCHEMAS = {
  line: { description:'USD price, market cap or rolling 24h total trading volume history for one coin or a group of explicit coins; holder history or daily DEX pool volume for an explicit network/address. No ecosystem-wide DEX volume or historical liquidity adapter.', fields:{...coinFields,...groupFields,comparisonMode:enumField('relative','absolute'),granularity:enumField(...GRANULARITIES), metric:enumField(...lineMetric),days,network:{type:'string'},tokenAddress:{type:'string'},poolAddress:{type:'string'},poolQuery:{type:'string'},poolDex:{type:'string'} } },
  bar_race: {description:'Historical horizontal bar race (the only racing visualization) of 2–10 coins, selected explicitly or by present-day market-cap category ranking. Historical USD price, market cap or rolling 24h trading volume; comparisons do not automatically imply a race.',fields:{...groupFields,days,granularity:enumField(...GRANULARITIES),metric:enumField('market_cap','price','volume')}},
  bubble: {description:'Animated snapshot, not a historical race, for 2–10 explicitly chosen coins or current category leaders ranked by market cap, volume, or price change, with real price change over the selected window; bubble size is current market cap or rolling 24h trading volume, not capital inflow/outflow.',fields:{...groupFields,window:enumField(...WINDOWS),ranking:enumField(...RANKINGS),metric:enumField('market_cap','volume')}},
  candlestick: {description:'Coin OHLC or specific on-chain pool OHLCV. Coin 4h candles use automatic granularity; 1h/1d may require paid access. Pool candles require network and exact pool address or unique lookup.',fields:{...coinFields,network:{type:'string'},poolAddress:{type:'string'},poolQuery:{type:'string'},poolDex:{type:'string'},timeframe:enumField('1h','4h','1d'),limit:{type:'integer',minimum:10,maximum:500}}},
}
function pool(p:any){return (text(p.poolAddress)&&p.poolQuery===undefined&&p.poolDex===undefined)||(p.poolAddress===undefined&&text(p.poolQuery)&&(p.poolDex===undefined||text(p.poolDex)))}
function single(p: any) {return [p.coinId,p.coinQuery].filter(text).length === 1 && !(p.coinId !== undefined && p.coinQuery !== undefined)}
function group(p: any) {return [p.coins !== undefined,p.coinQueries !== undefined,p.category !== undefined].filter(Boolean).length===1 && (p.coins!==undefined?ids(p.coins)&&p.limit===undefined:p.coinQueries!==undefined?ids(p.coinQueries)&&p.limit===undefined:text(p.category)&&int(p.limit,2,10))}
export function validateChartRequest(chartType: any, p: any) {
  const errors: string[] = []
  if (!CHART_TYPES.includes(chartType)) return {ok:false,errors:['Unsupported chart type.']}
  if (!p || typeof p !== 'object' || Array.isArray(p)) return {ok:false,errors:['Chart parameters must be an object.']}
  const schema = CHART_PARAM_SCHEMAS[chartType]
  for (const k of Object.keys(p)) {
    if (!Object.hasOwn(schema.fields,k)) errors.push(`Unsupported parameter: ${k}.`)
    else if (schema.fields[k].type==='string'&&!text(p[k])) errors.push(`Invalid ${k}.`)
  }
  if(p.coinPlatform!==undefined&&!text(p.coinQuery))errors.push('Coin platform requires a coin lookup query.')
  if(p.coinPlatforms!==undefined&&(!Array.isArray(p.coinQueries)||!p.coinPlatforms||typeof p.coinPlatforms!=='object'||Array.isArray(p.coinPlatforms)||Object.entries(p.coinPlatforms).some(([q,v])=>!p.coinQueries.includes(q)||!text(v))))errors.push('Coin platforms must qualify named lookup queries.')
  if (chartType==='line') {
    if (!lineMetric.includes(p.metric)) errors.push('Requested historical metric is not supported.')
    if (!int(p.days,1,365)) errors.push('History must be 1–365 days.')
    const multi=p.coins!==undefined||p.coinQueries!==undefined||p.category!==undefined
    if (multi) {
      if (!group(p)||!['coin_price','coin_market_cap','coin_volume'].includes(p.metric)||p.coinId!==undefined||p.coinQuery!==undefined||p.coinPlatform!==undefined||p.network!==undefined||p.tokenAddress!==undefined||p.poolAddress!==undefined||p.poolQuery!==undefined||p.poolDex!==undefined) errors.push('Historical comparison requires a valid coin group and market metric.')
      if(p.granularity!==undefined&&!GRANULARITIES.includes(p.granularity))errors.push('Unsupported comparison granularity.')
      if(p.comparisonMode!==undefined&&!['relative','absolute'].includes(p.comparisonMode))errors.push('Unsupported comparison mode.')
    } else if(p.limit!==undefined||p.granularity!==undefined||p.comparisonMode!==undefined||p.coinPlatforms!==undefined) errors.push('Unexpected group parameters for a single series.')
    else if (p.metric==='holder_history') {
      if (!text(p.network)||!((text(p.tokenAddress)&&p.coinId===undefined&&p.coinQuery===undefined)||(p.tokenAddress===undefined&&single(p)))||![7,30].includes(p.days)||p.poolAddress!==undefined||p.poolQuery!==undefined||p.poolDex!==undefined) errors.push('Holder history requires a network, token address or coin lookup, and 7 or 30 days.')
    } else if (p.metric==='pool_volume') {
      if (!text(p.network)||!pool(p)||p.days<2||p.coinId!==undefined||p.coinQuery!==undefined||p.tokenAddress!==undefined) errors.push('Pool volume requires a network and pool address or lookup.')
    } else if (!single(p)||p.network!==undefined||p.poolAddress!==undefined||p.poolQuery!==undefined||p.poolDex!==undefined||p.tokenAddress!==undefined) errors.push('Specify exactly one coin ID or asset lookup.')
  } else if (chartType==='bar_race'||chartType==='bubble') {
    if (!group(p)) errors.push('Specify 2–10 distinct coins or a category and limit (2–10).')
    if (chartType==='bar_race') {
      if (!int(p.days,1,365)) errors.push('History must be 1–365 days.')
      if (!['market_cap','price','volume'].includes(p.metric)) errors.push('Unsupported race metric.')
      if(p.granularity!==undefined&&!GRANULARITIES.includes(p.granularity))errors.push('Unsupported race granularity.')
    } else {
      if(p.ranking!==undefined&&(!RANKINGS.includes(p.ranking)||!p.category))errors.push('Ranking requires a category and supported ranking metric.')
      if (!WINDOWS.includes(p.window)) errors.push('Unsupported price-change window.')
      if (!['market_cap','volume'].includes(p.metric)) errors.push('Bubble size must be market cap or rolling 24h volume.')
    }
  } else {
    if (!['1h','4h','1d'].includes(p.timeframe)||!int(p.limit,10,500)) errors.push('Candles require a valid interval and 10–500 observations.')
    if (p.poolAddress!==undefined||p.poolQuery!==undefined) {
      if (!pool(p)||!text(p.network)||p.coinId!==undefined||p.coinQuery!==undefined) errors.push('Pool candles require a network and pool address or lookup.')
    } else if (!single(p)||p.network!==undefined||p.poolDex!==undefined) errors.push('Specify a single coin or an explicit pool.')
  }
  return {ok:errors.length===0,errors}
}
export function chartParamsJsonSchema() {
  return {type:'object', description:'Chart-specific parameters; see capability catalogue for required combinations.',properties:{...coinFields,...groupFields,comparisonMode:enumField('relative','absolute'),days,metric:enumField(...new Set([...lineMetric,'market_cap','price','volume'])),window:enumField(...WINDOWS),granularity:enumField(...GRANULARITIES),ranking:enumField(...RANKINGS),network:{type:'string'},tokenAddress:{type:'string'},poolAddress:{type:'string'},poolQuery:{type:'string'},poolDex:{type:'string'},timeframe:enumField('1h','4h','1d'),limit:{type:'integer',minimum:2,maximum:500}},additionalProperties:false}
}
/** Registered deterministic data adapter for a validated plan. This is routing,
 * not intent inference. A model-selected adapter must match this contract. */
export function adapterFor(chartType: string, params: any): string {
  if (chartType==='bubble') return 'get_coin_bubbles'
  if (chartType==='bar_race') return 'get_coins_market_chart'
  if (chartType==='candlestick') return params.poolAddress||params.poolQuery ? 'get_pool_ohlcv' : 'get_coin_ohlc'
  if (chartType==='line'&&(params.coins||params.coinQueries||params.category)) return 'get_coins_market_chart'
  if (chartType==='line') return params.metric==='holder_history'?'get_token_holders_chart':params.metric==='pool_volume'?'get_pool_volume':'get_coin_market_chart'
  throw new Error('Unsupported chart type')
}
