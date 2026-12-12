/** Common frame source: precompute chart geometry once, rasterize static
 * series/background once, and reuse final hold frames across both encoders. */
import { animationDuration, animationProgress, CANVAS, type ChartLike, type AttributionLike } from '../../shared/chart-renderer.ts'
import { prepareExportChart } from './chart-svg.ts'
import { composeReveal, rasterizeSvg } from './raster.ts'
export function createFrameSource(chart:ChartLike,attribution:AttributionLike|undefined,width:number){
  const scene=prepareExportChart(chart,attribution),height=Math.round(width*CANVAS.height/CANVAS.width)
  const raster=(progress:number,layer:'full'|'series'|'background'='full')=>rasterizeSvg(scene.renderFrame({progress,layer,width,height}),width)
  const background=scene.dynamic?null:raster(1,'background')
  const series=scene.dynamic?null:raster(1,'series')
  const final=background&&series?composeReveal(background,series,1,scene.layout):raster(1).pixels
  const frame=(fraction:number)=>{
    const progress=animationProgress(chart,fraction)
    if(progress>=1)return final
    if(background&&series)return composeReveal(background,series,progress,scene.layout)
    return raster(progress).pixels
  }
  return {width,height,final,frame,dynamic:scene.dynamic,duration:animationDuration(chart)}
}
