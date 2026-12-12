/** One isolated export, never on the HTTP event loop. */
import { parentPort, workerData } from 'node:worker_threads'
import { resolveChartImagesForRaster } from './images.ts'
import { renderGif } from './gif.ts'
import { renderMp4 } from './mp4.ts'
async function run(){
  try{
    const {chart,attribution,format}=workerData
    const ready=await resolveChartImagesForRaster(chart)
    const media=format==='mp4'?await renderMp4(ready,attribution):renderGif(ready,attribution)
    const bytes=new Uint8Array(media)
    parentPort!.postMessage({bytes},[bytes.buffer])
  }catch(err){parentPort!.postMessage({error:String(err instanceof Error?err.message:err)})}
  finally{parentPort!.close()}
}
void run()
