/** Permit only known public CoinGecko image CDN origins. No arbitrary URL/SSRF. */
const hosts=new Set(['coin-images.coingecko.com','assets.coingecko.com','assets.geckoterminal.com','images.geckoterminal.com'])
export function safeLogoUrl(value:unknown):string|undefined {
  if(typeof value!=='string'||value.length>2048)return undefined
  try{const u=new URL(value);if(u.protocol==='https:'&&hosts.has(u.hostname)&&!u.username&&!u.password&&!u.port)return u.toString()}catch{}
  return undefined
}
export async function resolveChartImagesForRaster(chart:any,fetchImpl:typeof fetch=fetch) {
  const copy=structuredClone(chart)
  const targets=[copy,...(copy.series??[]),...(copy.bubbles??[]),...(copy.frames??[]).flatMap(f=>f.items??[])]
  const urls=[...new Set<string>(targets.map(t=>safeLogoUrl(t.image)).filter(Boolean))].slice(0,12)
  const resolved=new Map<string,string>()
  await Promise.all(urls.map(async url=>{
    try{
      const res=await fetchImpl(url,{redirect:'error',signal:AbortSignal.timeout(7000)})
      const mime=res.headers.get('content-type')?.split(';')[0]
      if(!res.ok||!['image/png','image/jpeg'].includes(mime)||Number(res.headers.get('content-length'))>1_000_000||!res.body)return
      const reader=res.body.getReader();const chunks:Uint8Array[]=[];let size=0
      for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1_000_000){await reader.cancel();return}chunks.push(value)}
      const buf=Buffer.concat(chunks)
      if(mime==='image/png'&&!buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return
      if(mime==='image/jpeg'&&!(buf[0]===255&&buf[1]===216))return
      resolved.set(url,`data:${mime};base64,${buf.toString('base64')}`)
    }catch{/* Missing optional image must not invalidate real financial data. */}
  }))
  for(const target of targets){const url=safeLogoUrl(target.image);target.image=url?resolved.get(url):undefined}
  return copy
}
