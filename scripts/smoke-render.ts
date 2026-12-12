/** Fail the deployment build if the real server rasterizer drops chart text. */
import assert from 'node:assert/strict'
import { assertFontsRenderable, rasterizeSvg } from '../server/export/raster.ts'
import { prepareExportChart } from '../server/export/chart-svg.ts'
assertFontsRenderable()
const chart={kind:'line',title:'Solana market cap',source:'CoinGecko · USD · UTC',sourceKind:'coingecko',unit:'usdCompact',xLabels:['Dec 1','Dec 2','Dec 3'],series:[{label:'SOL',color:'violet',values:[60e9,58e9,62e9]}],caption:'Market cap increased by 3.3% over the observed period.'}
const scene=prepareExportChart(chart)
const raster=rasterizeSvg(scene.renderFrame(),640)
function dark(x0:number,y0:number,x1:number,y1:number){let n=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*raster.width+x)*4;if(raster.pixels[i+3]>200&&Math.max(...raster.pixels.subarray(i,i+3))<180)n++}return n}
assert.ok(dark(20,8,300,48)>100,'Chart title/source missing')
assert.ok(dark(470,8,625,40)>60,'Financial headline missing')
assert.ok(dark(580,92,635,285)>40,'Y-axis labels missing')
assert.ok(dark(15,287,620,316)>40,'X-axis labels missing')
assert.ok(dark(130,330,400,356)>50,'Attribution text missing')
console.log('Shared chart raster smoke test passed (title, financial value, axes, attribution).')
