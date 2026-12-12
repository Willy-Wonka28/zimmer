import { Worker } from 'node:worker_threads'
export function runExportJob(chart:any,attribution:any,format:'gif'|'mp4'):Promise<Buffer>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./worker.ts',import.meta.url),{workerData:{chart,attribution,format},resourceLimits:{maxOldGenerationSizeMb:96}})
    const timer=setTimeout(()=>{void worker.terminate();reject(new Error('Export timed out.'))},70_000)
    const done=()=>clearTimeout(timer)
    worker.once('message',msg=>{
      done()
      if(msg?.error)reject(new Error(msg.error))
      else if(msg?.bytes instanceof Uint8Array)resolve(Buffer.from(msg.bytes.buffer,msg.bytes.byteOffset,msg.bytes.byteLength))
      else reject(new Error('Export worker returned invalid media'))
    })
    worker.once('error',err=>{done();reject(err)})
    worker.once('exit',code=>{done();reject(new Error(`Export worker exited without media (${code})`))})
  })
}
