/** SVG -> RGBA. Explicit local fonts; no system discovery, no browser. */
import { Resvg } from '@resvg/resvg-js'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Layout } from '../../shared/chart-renderer.ts'
export type Raster={width:number;height:number;pixels:Uint8Array}
const dir=process.env.ZIMMER_FONT_DIR||fileURLToPath(new URL('../../app/public/fonts/',import.meta.url))
const fontFiles=['Inter-Regular.otf','Inter-Medium.otf','Inter-SemiBold.otf','Inter-Bold.otf','InstrumentSerif-Regular.ttf'].map(name=>join(dir,name))
let verified=false
function render(svg:string,width:number,background?:string):Raster{
  const raster=new Resvg(svg,{fitTo:{mode:'width',value:width},...(background?{background}:{}),font:{fontFiles,loadSystemFonts:false,defaultFontFamily:'Inter'}}).render()
  return {width:raster.width,height:raster.height,pixels:raster.pixels}
}
/** Reject a missing/invalid font setup instead of silently encoding blank text.
 * Run once per export worker (and in the deployment smoke test). */
export function assertFontsRenderable(){
  if(verified)return
  if(fontFiles.some(file=>!existsSync(file)))throw new Error('Chart fonts are missing. Run npm run fonts:prepare before exporting.')
  const smoke=render('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="84"><text x="8" y="27" font-family="Inter" font-size="24" fill="#111111">Zimmer Chart</text><text x="8" y="70" font-family="Instrument Serif" font-size="30" fill="#111111">$61.5B</text></svg>',240)
  const count=(start:number,end:number)=>{let dark=0;for(let y=start;y<end;y++)for(let x=0;x<smoke.width;x++){const i=(y*smoke.width+x)*4;if(smoke.pixels[i+3]>100&&smoke.pixels[i]<100)dark++}return dark}
  if(count(0,40)<100||count(40,84)<100)throw new Error('Chart font rasterization failed; refusing to export blank labels.')
  verified=true
}
export function rasterizeSvg(svg:string,width:number,background?:string):Raster{assertFontsRenderable();return render(svg,width,background)}
/** Blend transparent RGBA series onto the cached opaque background, using the
 * exact same clip geometry as the browser. Never buffer a full animation. */
export function composeReveal(background:Raster,series:Raster,progress:number,layout:Layout):Uint8Array{
  if(background.width!==series.width||background.height!==series.height)throw new Error('Mismatched raster layers')
  const width=background.width,height=background.height,out=new Uint8Array(background.pixels),src=series.pixels
  const sx=width/layout.width,sy=height/layout.height
  const x0=Math.max(0,Math.floor((layout.left-1)*sx)),x1=Math.min(width,Math.ceil((layout.right+1)*sx))
  const y0=Math.max(0,Math.floor((layout.top-2)*sy)),y1=Math.min(height,Math.ceil((layout.bottom+2)*sy))
  const revealX=Math.max(x0,Math.min(x1,Math.round((layout.left-1+(layout.right-layout.left+2)*Math.max(0,Math.min(1,progress)))*sx)))
  for(let y=y0;y<y1;y++)for(let x=x0,i=(y*width+x0)*4;x<revealX;x++,i+=4){
    const a=src[i+3];if(!a)continue
    if(a===255){out[i]=src[i];out[i+1]=src[i+1];out[i+2]=src[i+2]}
    else {const f=a/255;out[i]=Math.round(src[i]*f+out[i]*(1-f));out[i+1]=Math.round(src[i+1]*f+out[i+1]*(1-f));out[i+2]=Math.round(src[i+2]*f+out[i+2]*(1-f))}
    out[i+3]=255
  }
  return out
}
