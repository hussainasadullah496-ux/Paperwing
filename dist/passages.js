import {jobsFor,usable} from './context.js'
import {split,protectedText} from './editor.js'

// A request never spans a paragraph or crosses a skipped sentence. The original
// slots stay attached so one malformed answer cannot shift a later passage.
export function passages(rows,guide={}){
  const jobs=jobsFor(rows)
  const groups=[]
  let group
  for(const job of jobs){
    const {i,j,current}=job
    const meta=guide.lines?.[i]
    if(meta?.skip)continue
    if(meta){
      if(!j&&!meta.back)job.prev=''
      if(j===rows[i].length-1&&!meta.ahead)job.next=''
    }
    const full=/[.!?]$/.test(current)&&!/[“”"\x60]|\b(?:Mr|Mrs|Dr|Prof|e\.g|i\.e)\./.test(current)
    if(!group||!full||!group.full||group.i!==i||group.end!==j-1||
      group.slots.length>=4||group.current.length+current.length>535){
      group={i,end:j,current,full,prev:job.prev,next:job.next,slots:[job],
        guide:[meta?.heading,meta?.definitions,guide.summary].filter(Boolean).join(' / ')}
      groups.push(group)
    }else{
      group.current+=' '+current
      group.next=job.next
      group.end=j
      group.slots.push(job)
    }
  }
  return groups
}
export function unpack(group,answer,terms=[]){
  const {slots}=group
  if(!answer)return null

  if(/[\uE000\uE001]/.test(answer))return null
  const masked=protectedText(answer,terms)
  const parts=split(masked.text).map(s=>masked.restore(s.trim())).filter(Boolean)
  if(parts.length!==slots.length)return null
  if(slots.length===1)return [usable(parts[0],slots[0])]
  // Do not align a reordered sentence with the wrong source, even if both
  // sentences are individually plausible and contain similar vocabulary.
  const termsOf=t=>new Set(t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[])
  const source=slots.map(slot=>termsOf(slot.current))
  const aligned=parts.map((part,index)=>{
    const words=termsOf(part)
    const scores=source.map(original=>[...words].filter(w=>original.has(w)).length)
    if(scores[index]<Math.max(...scores))return null
    if(slots.some((slot,k)=>k!==index&&slot.current!==slots[index].current&&part===slot.current))return null
    return usable(part,slots[index])
  })
  // Keep a single compromised passage from leaking a neighbor or a duplicated claim.
  if(aligned.some(x=>!x)||new Set(parts).size<new Set(slots.map(s=>s.current)).size)return null
  return aligned
}

// The local editor always runs on the whole document. Focused mode spends
// inference on up to three passages with the strongest editing cues.
export function schedule(rows,guide,mode){
  const all=passages(rows,guide)
  const ranked=all.map((group,index)=>{
    const priority=group.slots.map(({i,j})=>guide?.lines?.[i]?.priority?.[j]||0)
    return {group,index,weight:Math.max(...priority)+priority.reduce((a,b)=>a+b,0)/10}
  })
  if(mode==='focused')ranked.sort((a,b)=>b.weight-a.weight||a.index-b.index)
  const jobs=ranked.slice(0,mode==='focused'?3:all.length).map(({group})=>group)
  return {jobs,eligible:all.length}
}

// Numbered lines can be checked independently. Unlabelled prose still
// requires complete, ordered alignment, as in the earlier editor.
export function align(group,response,terms=[]){
  if(!response)return null
  const raw=response.trim()
  const numbered=/^\s*(?:\d{1,2}[.)]|\[\d{1,2}\])\s+/
  if(!numbered.test(raw)||group.slots.length===1)return unpack(group,raw.replace(/\s*\n+\s*/g,' '),terms)
  const output=group.slots.map(()=>null)
  let last=0
  const words=t=>new Set(t.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[])
  const sources=group.slots.map(s=>words(s.current))
  for(const line of raw.split(/\n+/)){
    const m=line.match(/^\s*(?:([1-9]\d?)[.)]|\[([1-9]\d?)\])\s+(.+?)\s*$/)
    if(!m)return null
    const id=Number(m[1]||m[2])
    if(id<=last||id>output.length)return null
    last=id
    const index=id-1,part=m[3],slot=group.slots[index]
    if(numbered.test(part)||/\s\d[.)]\s+[A-Z]/.test(part))continue
    const accepted=unpack({slots:[slot]},part,terms)?.[0]
    if(!accepted)continue
    const keys=words(part)
    const similarities=sources.map(original=>{
      let hits=0
      for(const word of keys)if(original.has(word))hits++
      return hits/(original.size+keys.size||1)
    })
    if(!similarities[index]||similarities[index]<Math.max(...similarities))continue
    if(group.slots.some((s,k)=>k!==index&&s.current!==slot.current&&s.current===part))continue
    output[index]=accepted
  }
  if(output.some((s,i)=>s&&output.indexOf(s)!==i&&
    group.slots[output.indexOf(s)].current!==group.slots[i].current))return null
  return output.some(Boolean)?output:null
}
