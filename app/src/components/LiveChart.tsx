import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useReducedMotion } from 'framer-motion'
import { animationDuration, animationProgress, ATTRIBUTION_IMAGE, prepareChart, type Hit } from '../../../shared/chart-renderer'
import type { ChartSpec } from '../data/charts'

/** The DOM owns only the clock and interaction overlay. Every chart pixel is
 * described by the shared SVG core used by the media worker. */
export function useChartWidth() {
  const ref=useRef<HTMLDivElement>(null)
  const [width,setWidth]=useState(640)
  useLayoutEffect(()=>{
    const el=ref.current;if(!el)return
    const measure=()=>{const w=Math.round(el.getBoundingClientRect().width);if(w>0)setWidth(Math.max(300,Math.min(900,w)))}
    measure()
    const observer=new ResizeObserver(measure);observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  return {ref,width}
}
export function LiveChart({chart,compact=false,replayKey=0}:{chart:ChartSpec;compact?:boolean;replayKey?:number}) {
  const reduce=useReducedMotion(), id=useId(), {ref,width}=useChartWidth()
  const artwork=useRef<HTMLDivElement>(null),progress=useRef(1),motion=useRef(1)
  const pointer=useRef<{x:number;y:number}|null>(null)
  const [hit,setHit]=useState<Hit|null>(null)
  const scene=useMemo(()=>prepareChart(chart,{logicalWidth:width,idPrefix:id,logo:ATTRIBUTION_IMAGE,compact}),[chart,width,id,compact])
  const {layout}=scene
  useEffect(()=>{
    const el=artwork.current;if(!el)return
    let raf=0,lastDraw=-Infinity,cancelled=false,visible=true
    const observer=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??true});observer.observe(el)
    setHit(null);pointer.current=null
    const draw=(p:number,m=p)=>{
      progress.current=p;motion.current=m
      if(scene.bubble){for(const state of scene.bubbleStates(p,m)){const group=el.querySelector(`[data-bubble-index="${state.index}"]`);group?.setAttribute('transform',state.transform);group?.setAttribute('opacity',String(state.opacity))}}
      else if(scene.dynamic)el.innerHTML=scene.renderFrame({surface:'body',progress:p,motion:m})
      else el.querySelector('[data-reveal]')?.setAttribute('width',String((layout.right-layout.left+2)*p))
      if(pointer.current)setHit(scene.hitTest(pointer.current.x,pointer.current.y,p,m))
    }
    el.innerHTML=scene.renderFrame({surface:'body',progress:reduce?1:0})
    if(reduce){progress.current=1;motion.current=1;return ()=>observer.disconnect()}
    const start=performance.now(),duration=animationDuration(chart)
    progress.current=0;motion.current=0
    const tick=(now:number)=>{
      if(cancelled)return
      const t=Math.min(1,(now-start)/duration)
      // Browser uses the same timeline as the encoders. Limit dynamic DOM
      // updates to 24fps; simple line reveals only mutate one clip rectangle.
      if(t<1){if(!scene.dynamic||now-lastDraw>=1000/24){draw(animationProgress(chart,t));lastDraw=now}}
      else if(scene.bubble){if(visible&&!document.hidden&&now-lastDraw>=1000/15){draw(1,1+Math.max(0,now-start-duration)/6000);lastDraw=now}}
      else draw(1)
      if(t<1||scene.bubble)raf=requestAnimationFrame(tick)
    }
    raf=requestAnimationFrame(tick)
    return ()=>{cancelled=true;cancelAnimationFrame(raf);observer.disconnect()}
  },[scene,chart,layout,reduce,replayKey])
  const clear=()=>{pointer.current=null;setHit(null)}
  const move=(e:ReactPointerEvent<HTMLDivElement>)=>{
    const bounds=artwork.current?.getBoundingClientRect();if(!bounds?.width||!bounds.height)return
    const x=(e.clientX-bounds.left)/bounds.width*layout.width,y=(e.clientY-bounds.top)/bounds.height*layout.bodyHeight
    pointer.current={x,y};setHit(scene.hitTest(x,y,progress.current,motion.current))
  }
  return <div ref={ref} className="relative w-full min-w-0" onPointerMove={move} onPointerDown={move} onPointerLeave={clear} onPointerCancel={clear}>
    <div ref={artwork} className="zimmer-svg w-full" style={{aspectRatio:`${layout.width} / ${layout.bodyHeight}`}}/>
    {hit?.crosshair&&<svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${layout.width} ${layout.bodyHeight}`} aria-hidden="true">
      <line x1={hit.x} x2={hit.x} y1={layout.top} y2={layout.bottom} stroke="var(--line-strong)" strokeWidth={1}/>
      {hit.points?.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={3.6} fill={p.color} stroke="#fff" strokeWidth={1.5}/>)}
    </svg>}
    {hit&&<div role="status" className="pointer-events-none absolute z-20 max-w-[min(250px,85%)] rounded-lg border border-line bg-white p-2.5 text-[11px] leading-snug shadow-lg" style={{top:`${Math.max(2,Math.min(65,layout.top/layout.bodyHeight*100))}%`,...(hit.x>layout.width*.55?{right:`${Math.max(2,(1-hit.x/layout.width)*100+2)}%`}:{left:`${Math.max(2,hit.x/layout.width*100+2)}%`})}}>
      <p className="mb-1 font-semibold text-ink">{hit.title}</p>
      {hit.lines.map((l,i)=><p key={i} className="flex flex-wrap items-baseline justify-between gap-x-2 text-muted"><span>{l.label}</span><span className="font-financial text-[15px] text-ink">{l.value}</span></p>)}
    </div>}
  </div>
}
