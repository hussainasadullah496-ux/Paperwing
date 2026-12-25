import {Wllama} from './vendor/wllama.js'
import {infer} from './context.js'
import {sha256} from './vendor/sha.js'
let llm
const quiet=()=>{}
async function initialize({blob,digest}){
  const hash=sha256.create(),step=4*1024*1024
  for(let i=0;i<blob.size;i+=step){
    hash.update(new Uint8Array(await blob.slice(i,i+step).arrayBuffer()))
    self.postMessage({stage:'Verifying file',ratio:Math.min(1,(i+step)/blob.size)})
  }
  const actual=Array.from(hash.digest(),b=>b.toString(16).padStart(2,'0')).join('')
  if(actual!==digest)throw Error('integrity')
  self.postMessage({stage:'Loading Qwen'})
  llm=new Wllama({'single-thread/wllama.wasm':new URL('./vendor/wllama.wasm',import.meta.url).href},
    {suppressNativeLog:true,logger:{debug:quiet,log:quiet,warn:quiet,error:quiet}})
  await llm.loadModel([blob],{n_ctx:2048,n_batch:128,n_threads:1,seed:42})
  return true
}
self.onmessage=async({data})=>{
  try{
    let reused=false
    const value=data.blob?await initialize(data):await infer(llm,data.job,data.options,()=>self.postMessage({pulse:true}),()=>{reused=true})
    self.postMessage({value,reused})
  }catch(e){
    self.postMessage({error:e.message==='integrity'?'integrity':'runtime'})
  }
}
