/** Obtain the same open-source font assets on Railway and Vercel at build time. */
import { mkdir, readFile, writeFile, stat, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
const target=fileURLToPath(new URL('../app/public/fonts/',import.meta.url))
const names=['Inter-Regular.otf','Inter-Medium.otf','Inter-SemiBold.otf','Inter-Bold.otf']
await mkdir(target,{recursive:true})
const present=async name=>Boolean((await stat(join(target,name)).catch(()=>null))?.size)
async function download(url){const r=await fetch(url,{signal:AbortSignal.timeout(120000)});if(!r.ok)throw new Error(`Font download failed: ${r.status} ${url}`);return Buffer.from(await r.arrayBuffer())}
// Extract only named files from the official release ZIP; no dependency on unzip.
function extract(zip,wanted){
  let e=zip.length-22;while(e>=Math.max(0,zip.length-65557)&&zip.readUInt32LE(e)!==0x06054b50)e--
  if(e<0||zip.readUInt32LE(e)!==0x06054b50)throw new Error('Invalid Inter release ZIP')
  const count=zip.readUInt16LE(e+10);let at=zip.readUInt32LE(e+16)
  for(let i=0;i<count;i++){
    if(zip.readUInt32LE(at)!==0x02014b50)throw new Error('Invalid ZIP directory')
    const method=zip.readUInt16LE(at+10),size=zip.readUInt32LE(at+20),rawSize=zip.readUInt32LE(at+24),n=zip.readUInt16LE(at+28),extra=zip.readUInt16LE(at+30),comment=zip.readUInt16LE(at+32),local=zip.readUInt32LE(at+42),name=zip.toString('utf8',at+46,at+46+n)
    if(name===wanted||name.endsWith('/'+wanted)){
      if(rawSize>4_000_000||zip.readUInt32LE(local)!==0x04034b50)throw new Error('Invalid font entry')
      const start=local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28),bytes=zip.subarray(start,start+size)
      const out=method===0?bytes:method===8?inflateRawSync(bytes,{maxOutputLength:4_000_000}):null
      if(!out||out.length!==rawSize)throw new Error('Invalid font entry size')
      return out
    }
    at+=46+n+extra+comment
  }
  throw new Error(`Missing ${wanted} in Inter release`)
}
if(!(await Promise.all([...names,'Inter-OFL.txt'].map(present))).every(Boolean)){
  if(process.env.INTER_FONT_DIR){for(const name of names)await copyFile(join(process.env.INTER_FONT_DIR,name),join(target,name));if(!process.env.INTER_LICENSE)throw new Error('Set INTER_LICENSE with local Inter fonts');await copyFile(process.env.INTER_LICENSE,join(target,'Inter-OFL.txt'))}
  else {const zip=await download('https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip');for(const name of names)await writeFile(join(target,name),extract(zip,'extras/otf/'+name));await writeFile(join(target,'Inter-OFL.txt'),extract(zip,'LICENSE.txt'))}
}
const base='https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif/'
for(const [name,source,env] of [['InstrumentSerif-Regular.ttf','InstrumentSerif-Regular.ttf','INSTRUMENT_SERIF_FONT'],['InstrumentSerif-OFL.txt','OFL.txt','INSTRUMENT_SERIF_LICENSE']]){
  if(process.env[env])await copyFile(process.env[env],join(target,name));else if(!await present(name))await writeFile(join(target,name),await download(base+source))
}
for(const name of names){if((await readFile(join(target,name))).subarray(0,4).toString()!=='OTTO')throw new Error(`Invalid static OTF: ${name}`)}
if(!(await readFile(join(target,'InstrumentSerif-Regular.ttf'))).subarray(0,4).equals(Buffer.from([0,1,0,0])))throw new Error('Invalid Instrument Serif TTF')
console.log('Inter and Instrument Serif are ready for both SVG surfaces.')
