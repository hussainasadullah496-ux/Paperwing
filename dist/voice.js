import {count,split,protectedText,contractions,contract,expand} from './editor.js'
import {structure} from './structure.js'

export const regional=[
  ['behavior','behaviour'],['behaviors','behaviours'],['color','colour'],['colors','colours'],
  ['center','centre'],['centers','centres'],['analyze','analyse'],['analyzed','analysed'],
  ['analyzing','analysing'],['organization','organisation'],['organizations','organisations'],
  ['modeling','modelling'],['modeled','modelled'],['optimization','optimisation'],
  ['optimize','optimise'],['optimized','optimised'],['recognize','recognise'],['recognized','recognised'],
  ['favor','favour'],['favorite','favourite'],['favorites','favourites'],['favorable','favourable'],
  ['neighbor','neighbour'],['neighbors','neighbours'],['neighborhood','neighbourhood'],
  ['honor','honour'],['labor','labour'],
  ['organize','organise'],['organized','organised'],['organizing','organising'],
  ['summarize','summarise'],['summarized','summarised'],['summarizes','summarises'],
  ['traveling','travelling'],['traveled','travelled'],['labeled','labelled'],['labeling','labelling']
]
// Only choices in this vocabulary can reach preferences or model instructions.
export const traits={
  rhythm:['Sentence rhythm','short','flowing','Shorter','Flowing'],
  forms:['Contractions','contract','full','Use contractions','Full forms'],
  spelling:['Spelling','us','uk','American','British'],
  diction:['Word choice','plain','formal','Everyday','Formal']
}
export function preferences(input){
  const valid={}
  for(const [key,[,a,b]] of Object.entries(traits)){
    if(input?.[key]===a||input?.[key]===b)valid[key]=input[key]
  }
  return valid
}
export function describe(style){
  const hints={short:'Prefer short sentences',flowing:'Link related clauses',contract:'Use natural contractions',full:'Use full forms',uk:'Use British spelling',us:'Use American spelling',plain:'Use everyday words',formal:'Use formal wording'}
  return Object.values(preferences(style)).map(x=>hints[x]+'.').join(' ')
}
const wording=[
  ['often','frequently'],['sometimes','occasionally'],['especially','particularly'],
  ['a lot of people','many people'],
  ['find out whether','determine whether'],['make sure that','ensure that'],
  ['in short','in brief'],['for instance','for example'],['more and more people','an increasing number of people']
]
const pairs={forms:Object.entries(contractions).filter(([,x])=>!x.endsWith("'s")).map(([a,b])=>[b.toLowerCase(),a.toLowerCase()]),spelling:regional,diction:wording}
const lexicon=new Map()
for(const [key,set] of Object.entries(pairs))for(const pair of set){
  pair.forEach((word,i)=>lexicon.set(word,{key,pair,i}))
}
const variants=new RegExp("(?<![\\w'-])(?:"+[...lexicon.keys()].sort((a,b)=>b.length-a.length).map(x=>/^(?:we|i|you|they) (?:are|will|have)$/.test(x)?x+'(?! not\\b)':x).join('|')+")(?![\\w'-])",'gi')
function prose(text){
  const classify=structure()
  return text.split('\n').map(s=>classify(s.trim()).skip?'':protectedText(s,[]).text.replace(/\uE000\d+\uE001/g,' ')).join('\n').replaceAll('’',"'")
}
function vote(key,[a,b]){
  if(a+b<2||Math.max(a,b)/(a+b)<.75)return
  return traits[key][a>b?1:2]
}
export function modelVoice(sample){
  const text=prose(sample),lengths=text.split('\n').flatMap(split).map(count).filter(Boolean)
  const n=lengths.length,words=count(text),mean=n?Math.round(words/n*10)/10:0
  const evidence={forms:[0,0],spelling:[0,0],diction:[0,0]}
  for(const m of text.matchAll(variants)){
    const {key,i}=lexicon.get(m[0].toLowerCase())
    if(key==='spelling'&&/[A-Z]/.test(m[0]))continue
    evidence[key][i]++
  }
  const style={}
  if(words>=20&&words<=1000){
    // Require agreement over several sentences. One outlier cannot set rhythm.
    if(n>=3){
      const median=[...lengths].sort((a,b)=>a-b)[Math.floor(n/2)]
      if(median<=12&&mean<=14)style.rhythm='short'
      if(median>=19&&mean>=17)style.rhythm='flowing'
    }
    for(const [key,values] of Object.entries(evidence)){
      const value=vote(key,values)
      if(value)style[key]=value
    }
  }
  return {style,evidence,words,mean,n,lengths}
}

// A correction must replace an equivalent form at the same local anchors.
// Only the category is returned. Insertions and unrelated edits cast no vote.
function observations(s){
  const items=new Map()
  const normalized=s.replace(variants,w=>' '+lexicon.get(w.toLowerCase()).pair[0].replaceAll(' ','_')+' ').toLowerCase()
  const tokens=normalized.match(/[\p{L}\p{N}_']+/gu)||[]
  let cursor=0
  for(const m of s.matchAll(variants)){
    const {key,pair,i}=lexicon.get(m[0].toLowerCase())
    const name=pair[0].replaceAll(' ','_')
    const index=tokens.indexOf(name,cursor)
    if(index<0)continue
    cursor=index+1
    if(key==='spelling'&&/[A-Z]/.test(m[0]))continue
    const id=tokens.slice(Math.max(0,index-2),index).join(' ')+'|'+name+'|'+tokens.slice(index+1,index+3).join(' ')
    if(!items.has(id))items.set(id,{key,votes:[0,0]})
    items.get(id).votes[i]++
  }
  return {items,tokens}
}
export function suggestions(before,current){
  if(!before||!current||before===current)return {}
  const a=prose(before),b=prose(current),left=observations(a),right=observations(b)
  const changes={},result={}
  for(const [key,{key:trait,votes}] of left.items){
    const next=right.items.get(key)?.votes
    if(!next||votes[0]+votes[1]!==next[0]+next[1]||votes[0]===next[0])continue
    changes[trait]??=new Set()
    changes[trait].add(traits[trait][next[0]>votes[0]?1:2])
  }
  for(const [key,values] of Object.entries(changes))if(values.size===1)result[key]=[...values][0]
  // Splitting a coordinated sentence often removes the linking "and".
  // Ignore it only at a clause boundary with a repeated explicit subject.
  const aligned=s=>s.toLowerCase().replace(/,? and (?=(?:we|they|the team|the system|i|you) )/g,' ').replace(/[.,!?;:]+/g,'').replace(/\s+/g,' ').trim()
  if(left.tokens.length>=10&&(left.tokens.join(' ')===right.tokens.join(' ')||aligned(a)===aligned(b))){
    const sentences=s=>s.split('\n').flatMap(split).filter(t=>count(t)).length
    const delta=sentences(b)-sentences(a)
    if(delta)result.rhythm=delta>0?'short':'flowing'
  }
  return result
}

export function adapt(text,style,terms){
  if(!style)return text
  const mask=protectedText(text,terms)
  let s=mask.text.replace(variants,(word,offset)=>{
    const {key,pair}=lexicon.get(word.toLowerCase())
    if(key==='forms'||!style[key]||/[A-Z]/.test(word)&&offset!==0||word===word.toUpperCase())return word
    const target=pair[Number(style[key]===traits[key][2])]
    return /^[A-Z]/.test(word)?target[0].toUpperCase()+target.slice(1):target
  })
  if(style.forms==='full')s=expand(s.replace(/(\w)’(?=\w)/g,"$1'"))
  if(style.forms==='contract'){
    // Give the negative priority over overlapping forms such as "we are".
    s=contract(s.replace(/\b(?:are|will|have|is) not\b/gi,m=>contract(m)))
  }
  return mask.restore(s)
}
