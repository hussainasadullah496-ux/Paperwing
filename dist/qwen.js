import {schedule,align} from './passages.js'
export const fileName='qwen2.5-1.5b-instruct-q4_k_m.gguf'
export const modelURL='https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/'+fileName
const bytes=1117320736
const digest='6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e'
const cacheName='paperwing-qwen-2.5-q4-v1'
const key=new URL('./'+fileName,import.meta.url).href
let worker,temporary=null
export const ready=()=>!!worker
export const transient=()=>!!temporary
export function unload(){
  worker?.terminate()
  worker=null
  temporary=null
}
export async function cached(){
  try{
    const dir=await navigator.storage.getDirectory()
    const file=await (await dir.getFileHandle(fileName)).getFile()
    if(file.size===bytes)return file
  }catch{}
  try{return await (await caches.open(cacheName)).match(key)}catch{return null}
}
export async function remove(){
  unload()
  if(globalThis.caches)await caches.delete(cacheName)
  if(navigator.storage?.getDirectory){
    try{await (await navigator.storage.getDirectory()).removeEntry(fileName)}
    catch(e){if(e.name!=='NotFoundError')throw e}
  }
}
function request(data,signal,progress,onReuse){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    let timer
    function end(error,result){
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      if(worker)worker.onerror=worker.onmessage=null
      if(error){
        const keep=signal.aborted&&temporary
        unload()
        if(keep)temporary=keep
        reject(error)
      }
      else resolve(result)
    }
    const cancel=()=>end(signal.reason)
    function watch(){
      clearTimeout(timer)
      timer=setTimeout(()=>end(Error('timeout')),300000)
    }
    signal.addEventListener('abort',cancel,{once:true})
    watch()
    worker.onerror=()=>end(Error('runtime'))
    worker.onmessage=({data:m})=>{
      watch()
      if(m.reused)onReuse?.()
      if(m.stage)progress(m.stage,m.ratio)
      else if(!m.pulse)end(m.error?Error(m.error):null,m.value)
    }
    try{worker.postMessage(data)}catch{end(Error('runtime'))}
  })
}
async function download(signal,progress){
  progress('Connecting to Hugging Face')
  const res=await fetch(modelURL,{signal,credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok||!res.body)throw Error('download')
  let received=0,last=-1
  const stream=res.body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      received+=chunk.byteLength
      if(received>bytes)throw Error('integrity')
      const percent=Math.floor(received*1000/bytes)
      if(percent!==last)progress('Downloading',received/bytes)
      last=percent
      controller.enqueue(chunk)
    }
  }))
  return new Response(stream).blob()
}
export async function prepare(source,signal,progress){
  if(worker)return
  let blob
  if(source==='cache'){
    progress('Opening saved model')
    const res=temporary||await cached()
    if(!res)throw Error('missing')
    blob=res instanceof Blob?res:await res.blob()
  }else blob=source==='download'?await download(signal,progress):source
  signal.throwIfAborted()
  if(blob.size!==bytes)throw Error('integrity')
  worker=new Worker(new URL('./inference.js',import.meta.url),{type:'module'})
  await request({blob,digest},signal,progress)
  if(source!=='cache'){
    progress('Saving model in this browser')
    try{
      const dir=await navigator.storage.getDirectory()
      const file=await dir.getFileHandle(fileName,{create:true})
      await blob.stream().pipeTo(await file.createWritable(),{signal})
    }catch{
      try{
        signal.throwIfAborted()
        const cache=await caches.open(cacheName)
        await cache.put(key,new Response(blob))
      }catch{temporary=blob}
    }
  }
  if(signal.aborted){unload();signal.throwIfAborted()}
}
export async function propose(rows,params,signal,progress){
  signal.throwIfAborted()
  const {jobs,eligible}=schedule(rows,params.guide,params.coverage)
  const total=jobs.reduce((n,job)=>n+job.slots.length,0)
  const output=rows.map(row=>row.map(()=>null))
  const {sample,terms=[],tone,strength}=params
  const stats={output,attempted:0,reused:0,batches:0,unaligned:0,total,eligible,scheduled:jobs.length,unmatched:0}
  if(!jobs.length)return stats
  try{
    await prepare('cache',signal,progress)
    for(const job of jobs){
      const current=stats.batches+1
      progress('Qwen · Passage '+current+' of '+jobs.length+(eligible>jobs.length?' · Focused':''))
      const options={sample:params.styleHint||sample?.slice(0,240),terms:terms.filter(t=>job.current.includes(t)),tone,strength}
      const raw=await request({job,options},signal,progress,()=>stats.reused++)
      const parts=align(job,raw,options.terms)
      if(parts)job.slots.forEach(({i,j},k)=>output[i][j]=parts[k])
      const missed=job.slots.length-(parts?.filter(Boolean).length||0)
      if(missed)stats.unaligned++
      stats.unmatched+=missed
      stats.batches++
      stats.attempted+=job.slots.length
    }
    return stats
  }catch(e){
    if(signal.aborted&&signal.reason==='finish')return {...stats,skipped:true}
    signal.throwIfAborted()
    if(e.message==='integrity')await remove().catch(()=>{})
    return {...stats,issue:e.message==='missing'?'missing':'runtime'}
  }
}
