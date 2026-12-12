/** Deterministic non-overlapping circle packing shared by live and exported charts.
 * Area broadly follows the requested size metric with a readability floor. */
export function packBubbles(values:number[],width:number,height:number) {
  const count=values.length;if(!count)return []
  const max=Math.max(...values,Number.MIN_VALUE), gap=Math.min(width,height)*0.022
  const weights=values.map(v=>Math.max(.30,Math.sqrt(Math.max(0,v)/max)))
  const order=weights.map((w,i)=>({w,i})).sort((a,b)=>b.w-a.w)
  const scale=Math.min(height*.39,Math.sqrt(width*height*.64/(Math.PI*weights.reduce((a,w)=>a+w*w,0))))
  for(let attempt=0;attempt<26;attempt++){
    const packed:Array<{x:number,y:number,r:number,i:number}>=[]
    for(const item of order){
      const r=item.w*scale*Math.pow(.91,attempt)
      const candidates=[{x:width/2,y:height/2}]
      for(const p of packed)for(let angle=0;angle<48;angle++){
        const t=angle*Math.PI/24,d=p.r+r+gap
        candidates.push({x:p.x+Math.cos(t)*d,y:p.y+Math.sin(t)*d})
      }
      const best=candidates.filter(c=>c.x-r>=gap&&c.x+r<=width-gap&&c.y-r>=gap&&c.y+r<=height-gap&&packed.every(p=>Math.hypot(p.x-c.x,p.y-c.y)>=p.r+r+gap-0.00001)).sort((a,b)=>Math.hypot(a.x-width/2,a.y-height/2)-Math.hypot(b.x-width/2,b.y-height/2))[0]
      if(!best)break
      packed.push({...best,r,i:item.i})
    }
    if(packed.length===count){
      const minX=Math.min(...packed.map(p=>p.x-p.r)),maxX=Math.max(...packed.map(p=>p.x+p.r)),minY=Math.min(...packed.map(p=>p.y-p.r)),maxY=Math.max(...packed.map(p=>p.y+p.r))
      const dx=(width-minX-maxX)/2,dy=(height-minY-maxY)/2
      return packed.map(p=>({...p,x:p.x+dx,y:p.y+dy})).sort((a,b)=>a.i-b.i)
    }
  }
  const cols=Math.ceil(Math.sqrt(count*width/height)),rows=Math.ceil(count/cols),w=width/cols,h=height/rows
  return values.map((_,i)=>({x:(i%cols+.5)*w,y:(Math.floor(i/cols)+.5)*h,r:Math.min(w,h)*.43*weights[i],i}))
}
