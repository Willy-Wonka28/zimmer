import { useEffect, useState } from 'react'
import { LiveChart } from '../components/LiveChart'
import { AttributionFooter } from '../components/ChartCard'
import type { ChartSpec } from '../data/charts'

type Spec = { chart: ChartSpec; lastFetchedAt: number | null; stale?: boolean }
export default function Embed({ id }: { id: string }) {
  const [spec,setSpec]=useState<Spec|null>(null)
  const [error,setError]=useState('')
  const [replay,setReplay]=useState(0)
  useEffect(()=>{
    const abort=new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function load(){
      try{
        const r=await fetch(`/api/charts/${encodeURIComponent(id)}/spec`,{signal:abort.signal,cache:'no-store'})
        if(!r.ok)throw new Error(r.status===404?'Chart not found.':'Chart data is temporarily unavailable.')
        const data=await r.json() as Spec
        if(!abort.signal.aborted){setSpec(old=>old&&old.lastFetchedAt===data.lastFetchedAt&&old.stale===data.stale?old:data);setError('')}
      }catch(err){if(!abort.signal.aborted)setError(err instanceof Error?err.message:'Chart data is temporarily unavailable.')}
      finally{if(!abort.signal.aborted)timer=setTimeout(load,180000)}
    }
    void load();return()=>{abort.abort();clearTimeout(timer)}
  },[id])
  if(!spec)return <div role="status" className="p-5 text-sm text-muted">{error||'Loading chart…'}</div>
  return <main className="min-h-screen bg-white text-ink">
    <div className="p-3 sm:p-4"><LiveChart chart={spec.chart} replayKey={replay}/></div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 text-xs text-muted">
      <span>{error||spec.stale?'Showing last available data.':spec.lastFetchedAt?'Updated '+new Date(spec.lastFetchedAt).toISOString().slice(0,16).replace('T',' ')+' UTC':'Snapshot'}</span>
      <button className="btn btn-secondary px-2 py-1" onClick={()=>setReplay(v=>v+1)}>Replay</button>
    </div>
    <AttributionFooter sourceKind={spec.chart.sourceKind} compact/>
  </main>
}
