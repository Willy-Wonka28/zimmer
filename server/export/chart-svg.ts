/** Server bridge for the shared, framework-independent chart renderer. */
import { readFileSync } from 'node:fs'
import { prepareChart, CANVAS, type ChartLike, type AttributionLike, type FrameOptions } from '../../shared/chart-renderer.ts'
export type { ChartLike, AttributionLike, FrameOptions } from '../../shared/chart-renderer.ts'
let officialLogo:string|undefined
function getLogo(){return officialLogo??= `data:image/png;base64,${readFileSync(new URL('../assets/coingecko-api-lockup.png',import.meta.url)).toString('base64')}`}
export function prepareExportChart(chart:ChartLike={},attribution?:AttributionLike){return prepareChart(chart,{attribution,logo:getLogo(),logicalWidth:CANVAS.width,logicalHeight:CANVAS.height,idPrefix:'export'})}
export function renderChartSvg(chart:ChartLike={},attribution?:AttributionLike,opts:FrameOptions={}){return prepareExportChart(chart,attribution).renderFrame({width:1280,...opts})}
