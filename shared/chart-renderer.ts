/** Pure, DOM-free chart renderer. The browser and media workers use exactly
 * the same layout, artwork, typography, animation and financial formatters. */
import { packBubbles } from './bubble-layout.ts'

export const CANVAS = { width: 640, height: 360 } as const
export const RENDER_VERSION = 'shared-svg-v4'
export const FONT = 'Inter'
export const VALUE_FONT = 'Instrument Serif'
export const BRAND_FONT = 'Instrument Serif'
export const ATTRIBUTION_IMAGE = '/brand/coingecko-api-lockup.png'
const C: Record<string, string> = {
  blue: '#3554f5', violet: '#7c4dff', indigo: '#4338ca', orange: '#b45309', cyan: '#0e7490',
  purple: '#9333b8', amber: '#a16207', slate: '#475569', pink: '#b83280', teal: '#0f766e', up: '#0f9f78', down: '#e0475b', ink: '#0e1116',
  muted: '#5a6170', faint: '#707787', line: '#e7e6ec', bg: '#ffffff', pinkSoft: '#fde9f1',
}
export type RaceItem = { id?: string; label?: string; value: number; color?: string; image?: string }
export type ChartLike = {
  id?: string; image?: string; caption?: string; winner?: string; winnerMargin?: number; comparisonUnit?: string; timestamps?: number[]; window?: string; bubbleMetric?: string
  title?: string; source?: string; sourceKind?: string; kind?: string; unit?: string; xLabels?: string[]
  series?: Array<{ label?: string; color?: string; image?: string; values?: number[]; rawValues?: number[] }>
  candles?: Array<{ t?: number; o: number; h: number; l: number; c: number; v?: number }>
  bubbles?: Array<{ label?: string; x: number; y: number; r: number; color?: string; image?: string }>
  frames?: Array<{ label?: string; items?: RaceItem[] }>
  insight?: { deltaPct?: number | null; sharpMove?: boolean; maxCandleMovePct?: number; sharpMoveIndex?: number }
  values?: number[]
}
export type AttributionLike = { text?: string; prefix?: string; source?: string; style?: 'logo' | 'text'; logo?: { src: string; alt: string; width: number; height: number } | null }
export type Layout = { width: number; height: number; bodyHeight: number; left: number; right: number; top: number; bottom: number }
export type FrameOptions = { progress?: number; motion?: number; width?: number; height?: number; layer?: 'full' | 'background' | 'series'; surface?: 'full' | 'body' | 'footer' }
export type PrepareOptions = { logicalWidth?: number; logicalHeight?: number; idPrefix?: string; logo?: string; compact?: boolean; attribution?: AttributionLike }
export type Hit = { index: number; x: number; y: number; title: string; lines: { label: string; value: string }[]; points?: { x: number; y: number; color: string }[]; crosshair?: boolean }
const clamp = (x: number, lo=0, hi=1) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? x : lo))
const esc = (v: unknown) => String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')
const color = (v?: string) => v && /^#[0-9a-f]{3,8}$/i.test(v) ? v : C[v ?? 'blue'] ?? C.blue
const num = (x: number) => Number.isFinite(x) ? Math.round(x*100)/100 : 0
const valid = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const cdn = new Set(['coin-images.coingecko.com','assets.coingecko.com','assets.geckoterminal.com','images.geckoterminal.com'])
/** SVG markup is inserted into a live browser, so all external data is escaped
 * and image URLs are restricted to known HTTPS CDNs or raster data URIs. */
function imageUrl(s?: string, official = false): string | undefined {
  if (!s) return
  if (official && s === ATTRIBUTION_IMAGE) return s
  if (s.length <= 1_400_000 && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s)) return s
  try { const u = new URL(s); if (u.protocol==='https:' && cdn.has(u.hostname) && !u.username && !u.password && !u.port) return u.href } catch { /* no arbitrary URL */ }
}
function txt(x:number,y:number,value:unknown,opts:{size?:number;fill?:string;anchor?:string;font?:string;weight?:number;extra?:string}={}) {
  return `<text x="${num(x)}" y="${num(y)}" font-family="${opts.font??FONT}" font-size="${opts.size??12}" font-weight="${opts.weight??400}" fill="${opts.fill??C.ink}"${opts.anchor?` text-anchor="${opts.anchor}"`:''}${opts.extra?` ${opts.extra}`:''}>${esc(value)}</text>`
}
function line(x1:number,y1:number,x2:number,y2:number,stroke=C.line,extra='') {return `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${stroke}" ${extra}/>`}
function logo(s:string|undefined,x:number,y:number,r:number,id:string,border?:string) {
  const url=imageUrl(s); if(!url)return ''
  return `<defs><clipPath id="${id}"><circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}"/></clipPath></defs><image href="${esc(url)}" x="${num(x-r)}" y="${num(y-r)}" width="${num(r*2)}" height="${num(r*2)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>${border?`<circle cx="${num(x)}" cy="${num(y)}" r="${num(r)}" fill="none" stroke="${border}" stroke-width="1"/>`:''}`
}
export function formatValue(v:number|undefined,unit='usd',axis=false):string {
  if(!valid(v))return '—'
  const a=Math.abs(v), sign=v<0?'−':'', prefix=unit==='count'?'':'$'
  if(unit==='pct')return `${v>0&&!axis?'+':''}${v.toFixed(axis?(a>=10?0:a>=1?1:2):a>0&&a<.1?2:1)}%`
  if(unit==='count'||unit==='usdCompact'||axis&&a>=1000) {
    for(const [limit,suffix] of [[1e12,'T'],[1e9,'B'],[1e6,'M'],[1e3,'K']] as const) {
      if(a>=limit)return `${sign}${prefix}${(a/limit).toFixed(axis?1:2).replace(/\.0+$|(?<=\.[0-9])0$/,'')}${suffix}`
    }
    if(unit==='count')return Math.round(v).toLocaleString('en-US')
    if(unit==='usdCompact'&&a>=1)return `${sign}$${a.toFixed(axis?0:1)}`
  }
  return `${sign}$${a>=1000?a.toLocaleString('en-US',{maximumFractionDigits:0}):a>=1?a.toFixed(2):a>=.01?a.toFixed(3):a===0?'0':a.toPrecision(3)}`
}
function shortLabel(s:string,max:number){return s.length<=max?s:s.slice(0,Math.max(1,max-1))+'…'}
function dateLabel(s:string, narrow:boolean){return narrow&&/^\d{4}-\d{2}-\d{2} /.test(s)?s.slice(5,16):s}
function niceStep(raw:number){const p=10**Math.floor(Math.log10(raw>0?raw:1)),m=raw/p;return (m<1.5?1:m<3?2:m<7?5:10)*p}
export function animationDuration(chart:ChartLike){return chart.frames&&chart.frames.length>1?6000:chart.kind==='bubble'?4000:2000}
/** Shared animation clock: hold the final frame, ease ordinary chart reveals. */
export function animationProgress(chart:ChartLike,elapsedFraction:number){const p=clamp(elapsedFraction/.82);return chart.frames&&chart.frames.length>1||chart.kind==='bubble'?p:1-(1-p)**3}
function axisScale(chart:ChartLike,series:{values:number[]}[]) {
  const all=series.flatMap(s=>s.values).concat((chart.candles??[]).flatMap(c=>[c.h,c.l])).filter(valid)
  let lo=all.length?Math.min(...all):0,hi=all.length?Math.max(...all):1
  const pad=(hi-lo)*.12||Math.max(Math.abs(hi)*.05,1e-12)
  lo=chart.kind==='bar'?Math.min(0,lo):lo-pad;hi+=pad
  if(hi<=lo)hi=lo+1
  const step=niceStep((hi-lo)/4),ticks:number[]=[]
  for(let i=0,t=Math.ceil(lo/step)*step;i<16&&t<=hi;i++,t+=step)ticks.push(Number(t.toPrecision(10)))
  return {lo,hi,ticks}
}
function idFor(item:RaceItem){return item.id??item.label??''}
/** Numeric bar widths and positions interpolate; displayed values and dates are
 * from the nearest actual observation, never fictional interpolated data. */
export function raceState(chart:ChartLike,progress:number) {
  const frames=chart.frames??[]
  if(!frames.length)return {label:'',items:[] as Array<RaceItem&{rank:number;drawValue:number}>}
  const p=clamp(progress)*(frames.length-1),i=Math.floor(p),j=Math.min(i+1,frames.length-1),f=p-i
  const a=frames[i].items??[],b=frames[j].items??[],obs=f<.5?frames[i]:frames[j]
  const lookup=new Map(b.map((item,rank)=>[idFor(item),{item,rank}]))
  const items=a.map((item,rank)=>{const next=lookup.get(idFor(item))??{item,rank};return {...(f<.5?item:next.item),rank:rank+(next.rank-rank)*f,drawValue:item.value+(next.item.value-item.value)*f}})
  return {label:obs.label??'',items:items.sort((a,b)=>a.rank-b.rank)}
}
export function prepareChart(chart:ChartLike={},opts:PrepareOptions={}) {
  const width=Math.max(300,Math.min(900,opts.logicalWidth??CANVAS.width))
  const narrow=width<500, race=chart.kind==='bar'&&!!chart.frames?.length, bubble=chart.kind==='bubble', dynamic=race||bubble
  const height=opts.logicalHeight??(narrow?Math.max(340,race?210+Math.max(2,chart.frames?.[0]?.items?.length??2)*22:chart.kind==='line'&&(chart.series?.length??0)>1?280+Math.ceil((chart.series?.length??2)/2)*(chart.winner?34:18):340):CANVAS.height)
  const footerH=36,bodyHeight=height-footerH
  const relative=chart.unit==='pct'&&!!chart.winner
  const ink=C.ink, muted=C.muted, faint=C.faint
  const layout:Layout={width,height,bodyHeight,left:narrow?14:20,right:width-(race||bubble?20:narrow?60:66),top:narrow?137:92,bottom:bodyHeight-(chart.series?.length&&chart.series.length>1&&!race&&!bubble?39+Math.ceil(chart.series.length/(narrow?2:4))*(relative?34:18):39)}
  const {left,right,top,bottom}=layout,pw=right-left,ph=bottom-top
  const id=String(opts.idPrefix??'zimmer').replace(/[^a-zA-Z0-9_-]/g,'')||'zimmer'
  const values=chart.values??chart.series?.[0]?.values??[]
  const series=(chart.series?.length?chart.series:[{label:chart.title??'Series',color:'blue',values}]).map(s=>({...s,values:s.values??[]}))
  const labels=chart.xLabels?.length?chart.xLabels:values.map((_,i)=>String(i+1))
  const n=Math.max(1,labels.length,series[0]?.values.length??0),primary=series[0],unit=chart.unit??'usd'
  const timestamps=chart.timestamps
  const timeScale=!!timestamps&&timestamps.length===n&&n>1&&timestamps[n-1]>timestamps[0]&&timestamps.every((t,i)=>valid(t)&&(!i||t>timestamps[i-1]))
  const band=chart.kind==='bar'||chart.kind==='candlestick'
  const x=(i:number)=>left+(band?(i+.5)/n:timeScale?(timestamps![i]-timestamps![0])/(timestamps![n-1]-timestamps![0]):i/Math.max(n-1,1))*pw
  const {lo,hi,ticks}=axisScale(chart,series)
  const y=(v:number)=>bottom-(v-lo)/(hi-lo)*ph
  const categorical=['#2563eb','#c2410c','#15803d','#be185d','#7c3aed','#a16207','#475569','#0e7490','#b91c1c','#6b4e3d']
  const colors=series.map((s,i)=>s.color?.startsWith('#')?color(s.color):series.length>1?categorical[i%categorical.length]:color(s.color))
  const dash=(i:number)=>i<4?'':` stroke-dasharray="${['7 3','3 3','9 3 2 3','2 3','12 4','4 2 1 2'][(i-4)%6]}"`
  const last=primary?.values.at(-1),first=primary?.values[0]
  const change=unit==='pct'&&valid(last)?last:valid(first)&&first!==0&&valid(last)?(last-first)/first*100:null
  const bubbles=chart.bubbles??[],packed=bubble?packBubbles(bubbles.map(b=>b.r),pw,ph):[]
  const raceMax=race?Math.max(1,...(chart.frames??[]).flatMap(f=>(f.items??[]).map(it=>it.value))):1
  const prefix=opts.attribution?.prefix??((opts.attribution?.source??chart.sourceKind)==='geckoterminal'?'On-chain data provided by':'Powered by')
  const attributionText=opts.attribution?.text??`Zimmer; ${prefix} CoinGecko API`
  const official=imageUrl(opts.logo,true)
  const footer=(()=>{const prefixW=prefix.length*5.5,logoW=112,wordW=48,total=wordW+8+prefixW+8+logoW,start=(width-total)/2,yy=height-12;return `<rect x="0" y="${bodyHeight}" width="${width}" height="${footerH}" fill="${C.bg}"/>${line(0,bodyHeight,width,bodyHeight)}<g aria-label="${esc(attributionText)}"><title>${esc(attributionText)}</title>${txt(start,yy,'Zimmer;',{font:BRAND_FONT,size:15,weight:400})}${txt(start+wordW+8,yy,prefix,{size:10,fill:C.muted})}${official?`<image href="${esc(official)}" x="${num(start+wordW+8+prefixW+8)}" y="${height-28}" width="${logoW}" height="22" preserveAspectRatio="xMidYMid meet"/>`:txt(start+wordW+8+prefixW+8,yy,'CoinGecko API',{size:11,weight:600})}</g>`})()
  const staticGrid=(()=>{
    if(dynamic)return ''
    let art=ticks.map(t=>line(left,y(t),right,y(t),C.line,'stroke-dasharray="2 4"')+txt(width-16,y(t)+3,formatValue(t,unit,true),{font:VALUE_FONT,size:12,fill:C.faint,anchor:'end'})).join('')
    const indices=[...new Set([0,Math.floor((n-1)/2),n-1])]
    art+=indices.map((i,j)=>txt(j===0?left:j===indices.length-1?right:x(i),bottom+17,dateLabel(labels[i]??'',narrow),{size:narrow?8.5:10,fill:C.faint,anchor:j===0?'start':j===indices.length-1?'end':'middle'})).join('')
    if(series.length>1){const cols=Math.min(series.length,narrow?2:4),cell=pw/cols;for(let i=0;i<series.length;i++){const lx=left+(i%cols)*cell,ly=bottom+34+Math.floor(i/cols)*(relative?34:18);const name=shortLabel(series[i].label??'Series',Math.max(4,Math.floor((cell-20)/5.8)));art+=line(lx,ly,lx+10,ly,colors[i],'stroke-width="2.5" stroke-linecap="round"'+dash(i))+txt(lx+15,ly+3,name,{size:10,fill:C.muted})+(relative?txt(lx+15,ly+16,formatValue(series[i].rawValues?.at(-1),chart.comparisonUnit)+' · '+formatValue(series[i].values.at(-1),'pct'),{size:11,font:VALUE_FONT}):'')}if(relative){const yy=bottom+34+(Math.ceil(series.length/cols)-1)*34+29;art+=txt((left+right)/2,yy,chart.winner==='Tie'?'Tie for first':`${chart.winner} · ${chart.winnerMargin?.toFixed(2)} pp ahead`,{size:11,weight:600,anchor:'middle',fill:C.ink})}}
    return art
  })()
  const bodyFooter=(()=>{
    if(bubble)return txt(left,bottom+20,narrow?`Size: ${chart.bubbleMetric==='volume'?'volume':'market cap'} · ${chart.window??'24h'} change`:`Size: ${chart.bubbleMetric==='volume'?'24h volume':'market cap'} · colour: ${chart.window??'24h'} price change`,{size:10,fill:muted})
    return ''
  })()
  function header(progress:number){
    const r=race?raceState(chart,progress):null, leader=r?.items.reduce<RaceItem|undefined>((best,it)=>!best||it.value>best.value?it:best,undefined)
    const comparison=!race&&!bubble&&series.length>1
    const headline=comparison?`${series.length} assets`:bubble?`${bubbles.length} coins`:race?formatValue(leader?.value,unit):formatValue(last,unit)
    const secondary=comparison?(relative?'Relative performance (%)':'Compared in USD'):bubble?`${chart.window??'24h'} price change`:race?`${leader?.label??''} · leader`:change===null?'Change unavailable':`${change>0?'+':''}${change.toFixed(1)}% over period`
    const maxTitle=Math.max(15,Math.floor((narrow?width-2*left:width*.63-left-(chart.image?22:0))/8.2))
    const title=chart.title??'Zimmer chart',img=logo(chart.image,left+8,24,8,`${id}-asset`),titleX=left+(img?23:0)
    let art=img+txt(titleX,29,shortLabel(title,maxTitle),{size:16,weight:600,fill:ink})+txt(left,45,chart.source??'',{size:10.5,fill:faint})
    const valueY=narrow?74:29, secondaryY=narrow?90:45
    art+=txt(width-left,valueY,headline,{font:bubble||comparison?FONT:VALUE_FONT,size:bubble||comparison?16:24,anchor:'end',fill:ink})+txt(width-left,secondaryY,secondary,{size:10,anchor:'end',fill:race||bubble||comparison||change===null?muted:change>=0?C.up:C.down,weight:500})
    if(chart.insight?.sharpMove){const label=`SHARP MOVE${valid(chart.insight.maxCandleMovePct)?` · ${chart.insight.maxCandleMovePct}%`:''}`,w=label.length*5.3+12,pillX=width-left-w,pillY=narrow?93:50;art+=`<rect x="${num(pillX)}" y="${pillY}" width="${num(w)}" height="16" rx="4" fill="${C.pinkSoft}"/>`+txt(pillX+w/2,pillY+11,label,{size:9,weight:600,fill:C.down,anchor:'middle'})}
    // Insight/caption is not the chat-only alternative explanation. Preserve all
    // text in a width-bounded display line rather than allowing overlap.
    if(chart.caption&&!race){const cap=shortLabel(chart.caption,Math.floor((narrow?width-2*left:width*.68)/5.2));art+=txt(left,narrow?124:72,cap,{size:10,fill:muted})}
    if(race&&r?.label)art+=txt(left,top-8,r.label,{size:10,fill:C.muted})
    return art
  }
  const ordinaryArt=(()=>{
    if(dynamic)return ''
    if(chart.kind==='candlestick')return (chart.candles??[]).map((c,i)=>{const col=c.c>=c.o?C.up:C.down,w=Math.max(.8,Math.min(12,pw/n*.56));return line(x(i),y(c.h),x(i),y(c.l),col,'stroke-width="1"')+`<rect x="${num(x(i)-w/2)}" y="${num(y(Math.max(c.o,c.c)))}" width="${num(w)}" height="${num(Math.max(1,Math.abs(y(c.o)-y(c.c))))}" rx=".6" fill="${col}"${chart.insight?.sharpMoveIndex===i&&chart.insight?.sharpMove?` stroke="${C.ink}" stroke-width=".8"`:''}/>`}).join('')
    if(chart.kind==='bar')return primary.values.map((v,i)=>{const w=pw/n*.62,base=y(0),vy=y(v);return `<rect x="${num(x(i)-w/2)}" y="${num(Math.min(vy,base))}" width="${num(w)}" height="${num(Math.abs(base-vy))}" rx="2" fill="${colors[0]}"/>`}).join('')
    return series.map((s,i)=>{const d=s.values.map((v,k)=>`${k===0?'M':'L'}${num(x(k))},${num(y(v))}`).join(' ');return d?`${chart.kind==='area'?`<path d="${d} L${num(x(s.values.length-1))},${bottom} L${left},${bottom} Z" fill="${colors[i]}" fill-opacity=".10"/>`:''}<path d="${d}" fill="none" stroke="${colors[i]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${dash(i)}/>`:''}).join('')
  })()
  function bubblePosition(p:{x:number;y:number;r:number;i:number},progress:number,motion=progress){
    const amplitude=Math.min(p.r*.08,Math.min(pw,ph)*.0085)
    const phase=motion*Math.PI*2+p.i*1.7
    const cx=left+p.x+amplitude*Math.sin(phase),cy=top+p.y+amplitude*Math.cos(phase)
    const appear=clamp((progress-p.i*.015)/.35),scale=.75+.25*appear
    return {cx,cy,scale,appear}
  }
  function bubbleStates(progress:number,motion=progress){return packed.map(p=>{
    const {cx,cy,scale,appear}=bubblePosition(p,progress,motion)
    return {index:p.i,transform:`translate(${num(cx)} ${num(cy)}) scale(${num(scale)}) translate(${-num(left+p.x)} ${-num(top+p.y)})`,opacity:num(appear)}
  })}
  // Shared directional gradients are static. The browser only updates each
  // bubble's transform and opacity, rather than rebuilding SVG/image nodes.
  const bubbleGradients=bubble?`<defs><radialGradient id="${id}-glow-up"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f2fbf5"/><stop offset=".82" stop-color="#d1f5db"/><stop offset=".95" stop-color="#86dba0"/><stop offset="1" stop-color="#35b968"/></radialGradient><radialGradient id="${id}-glow-down"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#fff6f6"/><stop offset=".82" stop-color="#fbdadd"/><stop offset=".95" stop-color="#eea0a8"/><stop offset="1" stop-color="#df6473"/></radialGradient><radialGradient id="${id}-glow-flat"><stop offset="0" stop-color="#ffffff"/><stop offset=".85" stop-color="#e7e6ec"/><stop offset="1" stop-color="#a0a0a0"/></radialGradient></defs>`:''
  const bubbleContents=packed.map(p=>{
    const {r,i}=p,b=bubbles[i],cx=left+p.x,cy=top+p.y,sign=b.x>0?'up':b.x<0?'down':'flat',cc=sign==='up'?'#35b968':sign==='down'?'#df6473':'#a0a0a0',ir=r*.23
    const badge=logo(b.image,cx,cy-r*.38,ir,`${id}-bubble-${i}`)
    const name=b.label??'',fs=Math.max(6,Math.min(15,r*.29,r*2.1/Math.max(1,name.length)))
    return `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" fill="url(#${id}-glow-${sign})" stroke="${cc}" stroke-width=".8"/>${badge}${txt(cx,cy+r*.12,shortLabel(name,16),{size:fs,weight:600,anchor:'middle',fill:C.ink})}${txt(cx,cy+r*.48,`${b.x>0?'+':''}${b.x.toFixed(2)}%`,{font:VALUE_FONT,size:Math.min(18,r*.34),fill:sign==='up'?'#166534':sign==='down'?'#991b1b':C.muted,anchor:'middle'})}`
  })
  function bubbleArt(progress:number,motion=progress){return bubbleGradients+bubbleStates(progress,motion).map(({index,transform,opacity})=>`<g data-bubble-index="${index}" transform="${transform}" opacity="${opacity}">${bubbleContents[index]}</g>`).join('')}
  function barArt(progress:number){const state=raceState(chart,progress),rh=ph/Math.max(1,state.items.length),r=Math.min(10,Math.max(5,rh*.29)),gutter=narrow?67:86,maxBar=pw-gutter-68;return state.items.map((it,i)=>{const row=it.rank,cy=top+(row+.5)*rh,cc=categorical[(chart.frames?.[0]?.items??[]).findIndex(x=>idFor(x)===idFor(it))%categorical.length]??color(it.color),cx=left+r+1,bw=Math.max(0,it.drawValue/raceMax*maxBar),bx=left+gutter,hh=rh*.65;return `<g><rect x="${bx}" y="${num(cy-hh/2)}" width="${num(maxBar)}" height="${num(hh)}" rx="2.5" fill="${C.line}" opacity=".35"/>${logo(it.image,cx,cy,r,`${id}-race-${i}`,cc)||`<circle cx="${cx}" cy="${num(cy)}" r="${r}" fill="none" stroke="${cc}" stroke-width="1"/>${txt(cx,cy+3,(it.label??'').slice(0,2),{size:7,fill:cc,anchor:'middle',weight:600})}`}${txt(cx+r+5,cy+3,shortLabel(it.label??'',narrow?5:8),{size:10,weight:600})}<rect x="${bx}" y="${num(cy-hh/2)}" width="${num(bw)}" height="${num(hh)}" rx="2.5" fill="${cc}"/>${txt(bx+bw+5,cy+4,formatValue(it.value,unit,true),{font:VALUE_FONT,size:14,fill:C.ink})}</g>`}).join('')}
  function art(progress:number,motion=progress){return race?barArt(progress):bubble?bubbleArt(progress,motion):ordinaryArt}
  function renderFrame(frame:FrameOptions={}) {
    const progress=clamp(frame.progress??1),layer=frame.layer??'full',surface=frame.surface??'full'
    const viewY=surface==='footer'?bodyHeight:0,viewH=surface==='footer'?footerH:surface==='body'?bodyHeight:height
    const outW=frame.width??width,outH=frame.height??Math.round(outW*viewH/width)
    let content=''
    if(surface==='footer')content=footer
    else {
      if(layer!=='series')content=`<rect width="${width}" height="${height}" fill="${C.bg}"/>${header(progress)}${staticGrid}${bodyFooter}`
      if(layer!=='background'){
        if(dynamic)content+=art(progress,frame.motion??progress)
        else content+=`<defs><clipPath id="${id}-reveal"><rect data-reveal="true" x="${left-1}" y="${top-2}" width="${num((pw+2)*progress)}" height="${ph+4}"/></clipPath></defs><g clip-path="url(#${id}-reveal)">${ordinaryArt}</g>`
      }
      if(layer!=='series'&&surface==='full')content+=footer
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${outW}" height="${outH}" viewBox="0 ${viewY} ${width} ${viewH}" role="img" aria-label="${esc(surface==='footer'?attributionText:chart.title??'Zimmer chart')}">${content}</svg>`
  }
  function hitTest(px:number,py:number,progress=1,motion=progress):Hit|null {
    if(px<left||px>right||py<top||py>bottom)return null
    if(bubble){const hit=packed.find(p=>{const pos=bubblePosition(p,progress,motion);return progress>p.i*.015&&Math.hypot(px-pos.cx,py-pos.cy)<=p.r*pos.scale});if(!hit)return null;const b=bubbles[hit.i];const pos=bubblePosition(hit,progress,motion);return {index:hit.i,x:pos.cx,y:pos.cy,title:b.label??'Coin',lines:[{label:`${chart.window??'24h'} change`,value:`${b.x>0?'+':''}${b.x.toFixed(2)}%`},{label:chart.bubbleMetric==='volume'?'24h volume':'Market cap',value:formatValue(b.r,'usdCompact')}]}}
    if(race){const state=raceState(chart,progress),rh=ph/Math.max(1,state.items.length);const item=state.items.reduce<(typeof state.items)[number]|undefined>((best,it)=>!best||Math.abs(top+(it.rank+.5)*rh-py)<Math.abs(top+(best.rank+.5)*rh-py)?it:best,undefined);if(!item)return null;return {index:Math.round(item.rank),x:px,y:py,title:state.label,lines:[{label:item.label??'Coin',value:formatValue(item.value,unit)}]}}
    if(!primary.values.length)return null
    let index=0,best=Infinity;for(let i=0;i<n;i++){const d=Math.abs(x(i)-px);if(d<best){best=d;index=i}}
    if(px>left+pw*progress+4)return null
    const candle=chart.kind==='candlestick'?chart.candles?.[index]:undefined
    const lines=candle?[{label:'Open',value:formatValue(candle.o,unit)},{label:'High',value:formatValue(candle.h,unit)},{label:'Low',value:formatValue(candle.l,unit)},{label:'Close',value:formatValue(candle.c,unit)},...(valid(candle.v)?[{label:'Volume',value:formatValue(candle.v,'usdCompact')}]:[])]:series.map(s=>({label:s.label??'Value',value:formatValue(s.values[index],unit)+(relative?` · ${formatValue(s.rawValues?.[index],chart.comparisonUnit)}`:'')}))
    const points=series.flatMap((s,i)=>valid(s.values[index])?[{x:x(index),y:y(s.values[index]),color:colors[i]}]:[])
    return {index,x:x(index),y:points[0]?.y??py,title:labels[index]??'',lines,crosshair:true,points}
  }
  return {layout,dynamic,race,bubble,renderFrame,hitTest,bubbleStates}
}
