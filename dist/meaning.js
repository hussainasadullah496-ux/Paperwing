import {claimDifferences,contentRisk} from './claims.js'
// Guardrails for comparisons, not a general entailment test. Use the
// inexpensive document checks again after users type in the result pane.
export const labels={
  measurement:'Measurement or type of data',
  qualifier:'Added or missing qualification',
  evidence:'Strength of evidence or attribution',
  participants:'People, objects or locations',
  action:'Action or outcome',
  terminology:'Recurring document terms',
  details:'Numbers, references or protected text',
  units:'Units and time periods',
  bindings:'Quantities and what they describe',
  dates:'Dates and timing',
  conditions:'Conditions and exceptions',
  scope:'Scope and frequency',
  certainty:'Certainty or research intent',
  cause:'Cause and effect',
  relation:'Relationship between ideas',
  negation:'Negation',
  polarity:'Outcomes and direction',
  roles:'Who did what',
  names:'Names or attribution',
  clause:'Added or missing clauses',
  form:'Wording or structure'
}
const list=(s,rx)=>Array.from(s.matchAll(rx),m=>m[0].toLowerCase()).sort().join('|')
const units=/\b\d+(?:[.,]\d+)?\s*(?:percentage points?|percent|milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?|kilograms?|grams?|kilometers?|meters?|miles?|liters?|degrees?|dollars?|rupees?|(?:[kmgt]?b(?:\/s|ps)?)|[kmgt]?hz|ms|s|kg|mg|g|ml|l|cm|mm|km|m|mph|kph|fps|rpm|db|kw|kwh|w|°[fc])\b|\bper (?:second|minute|hour|day|week|month|year|person|student|user|unit)\b/gi
const dates=/\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|march|april|june|july|august|september|october|november|december|today|tomorrow|yesterday|noon|midnight|next (?:year|month|week)|last (?:year|month|week))\b|\b\d{1,2}(?::\d\d)?\s*[ap]\.?m\b|\b\d{1,2}\s+May\b/gi
const negative=/\b(?:not|no|never|none|neither|without|nor|nothing|nobody|hardly|barely|cannot)\b|n['’]t\b/gi
const condition=/\b(?:only if|even if|unless|if|provided that|except|otherwise|until|whenever|as long as|in case|assuming|depending on)\b/gi
const scope=/\b(?:all|any|each|every|most|many|some|few|none|both|either|neither|several|always|sometimes|often|rarely|usually|never|exactly|nearly|almost|at least|at most|at times|up to|at best|at worst|only(?:\s+\w+)?)\b/gi
const modality=/\b(?:can|could|might|may|must|will|would|should|shall|possibly|possible|probably|likely|unlikely|potential|proven|definitely|certainly|prove[ds]?|proves|estimate[ds]?|suspect(?:s|ed)?|appear(?:s|ed)?|suggest(?:s|ed)?|indicat(?:es?|ed)|seem(?:s|ed)?)\b/gi
const causation=/\b(?:because|due to|caus(?:e[ds]?|ing)|(?<!the )result(?:s|ed)? (?:from|in)(?! \d{4})|lead(?:s|ing)? to|led to|therefore|consequently|correlat(?:ion|ed|es?)|associated|association|linked)\b/gi
const polarity=/\b(?:positive(?:ly)?|negative(?:ly)?|significant(?:ly)?|insignificant|approv(?:e[ds]?|al)|reject(?:ed|s|ion)?|safe|unsafe|valid|invalid|reliable|unreliable|eligible|ineligible|able|unable|legal|illegal|necessary|unnecessary|available|unavailable|likely|unlikely|correct|incorrect|accurate|inaccurate|possible|impossible|complete|incomplete|effective|ineffective|accept(?:s|ed)?|declin(?:es?|ed|ing)|pass(?:ed|es)?|fail(?:ed|s|ure)?|profit(?:s|able)?|loss(?:es)?|won|lost|success(?:ful)?|unsuccessful|allow(?:s|ed)?|deny|denied|increase[ds]?|decrease[ds]?|growth|grow(?:s|ing)?|grew|shrank|drop(?:s|ped)?|gain(?:ed|s)?|higher|lower|better|worse|minimum|maximum|rise|rose|fall|fell|above|below|before|after|more|less|fewer|earlier|later)\b/gi
const normalize=s=>s
  .replace(/\b(?:found no|didn['’]t find any)\b/gi,'did not find any')
  .replace(/\bto complete(?=\s*[.!?]?$)/gi,'to finish')
  .replace(/\b(?:do not|does not|don['’]t|doesn['’]t) have the (?:ability|capacity) to\b/gi,'can not')
  .replace(/\b(?:did not|didn['’]t) have the (?:ability|capacity) to\b/gi,'could not')
  .replace(/\b(?:(?:has|have) the (?:ability|capacity)|(?:is|are) able) to\b/gi,'can')
  .replace(/\b(?:require|need) (?:help|assistance)\b/gi,'need help').replace(/\bdo not hesitate to contact\b/gi,'contact').replace(/\bdon['’]t hesitate to contact\b/gi,'contact').replace(/\ba large number of\b|\blots of\b/gi,'many').replace(/\brelationship between\b/gi,'link between').replace(/\b(?:in today['’]s (?:fast-paced )?(?:digital )?world, )/gi,'').replace(/\beach(?: of the)?\b/gi,'every').replace(/['’]ll\b/gi,' will').replace(/\bwon['’]t\b/gi,'will not').replace(/\bcan(?:not|['’]t)\b/gi,'can not').replace(/n['’]t\b/gi,' not').replace(/\bin the event that\b/gi,'if').replace(/\bprior to\b/gi,'before').replace(/\bsubsequent to\b/gi,'after').replace(/\bon a daily basis\b/gi,'every day').replace(/\bon a weekly basis\b/gi,'every week').replace(/\bdue to the fact that\b/gi,'because')
const checks=[['dates',dates],['negation',negative],['conditions',condition],['scope',scope],['certainty',modality],['cause',causation],['polarity',polarity]]
const unitKey=s=>Array.from(s.matchAll(units),m=>m[0].replace(/\s/g,'')).sort().join('|')
function quantities(s){
  return Array.from(s.matchAll(/\b(\d+(?:[.,]\d+)?%?)\s+([a-z]+)\b/gi),m=>[m[1],m[2].toLowerCase()])
}
function changedAssignment(a,b){
  const left=quantities(a),right=quantities(b)
  // A noun attached to a number can change the entire claim. Ignore
  // prepositions so "in 2024" can move to the start or end of a sentence.
  const content=w=>!/^(?:a|an|the|in|to|at|for|by|of|with|was|were|and|is|are|from|as|on|we|they|it|when|or|before|after|during|until|which|that|but|this|than|out|who)$/.test(w)
  const groups=entries=>{
    const map=new Map()
    for(const [quantity,item] of entries){
      if(!content(item))continue
      if(!map.has(quantity))map.set(quantity,[])
      map.get(quantity).push(item)
    }
    return map
  }
  const revised=groups(right)
  for(const [number,items] of groups(left)){
    if(revised.has(number)&&items.sort().join('|')!==revised.get(number).sort().join('|'))return true
  }
  return false
}
export function changedSignals(source,candidate){
  if(source===candidate)return []
  const a=normalize(source),b=normalize(candidate),changed=[]
  if(unitKey(a)!==unitKey(b))changed.push('units')
  else if(changedAssignment(a,b))changed.push('bindings')
  for(const [id,pattern] of checks)if(list(a,pattern)!==list(b,pattern))changed.push(id)
  const boundaries=/\b(?:includes?|excludes?|including|excluding|allows?|forbids?|requires?|prohibits?|permits?)\s+(?:the |an? )?\w+/gi
  if(list(a,boundaries)!==list(b,boundaries))changed.push('scope')
  return [...new Set([...changed,...claimDifferences(a,b)])]
}
const core=s=>s.toLowerCase().match(/\b[a-z]+\b/g)?.filter(w=>!/^(?:a|an|the|in|to|of|for|on|was|is|are|were|be|been|has|have|by|did|do|had|because|that|with|from|and|but|or|so|not)$/.test(w))||[]
function reversed(a,b){
  if(!a||!b)return false
  const [x,y]=a.map(core),[u,v]=b.map(core)
  const match=(first,second)=>first.some(word=>!second.includes(word))
  const cross=(left,right,own)=>left.some(w=>right.includes(w)&&!own.includes(w))
  return match(x,y)&&cross(x,v,u)&&cross(y,u,v)
}
function causeParts(s){
  const m=s.match(/^because (.+?), (.+)$/i)
  if(m)return [m[2],m[1]]
  const pair=s.split(/ because /i)
  return pair.length===2?pair:null
}
function canonical(s){
  return s.replace(/^(If|Unless|Because|When|Before|After) ([^,]+), (.+?)([.!?]?)$/i,
    (_,marker,clause,main,ending)=>main+' '+marker.toLowerCase()+' '+clause+ending)
}
function roles(doc,s){
  const passive=s.match(/^(.+?)\s+(?:(?:has|have|had) been|was|were|is|are|will be)\s+\w+\s+by\s+(.+)$/i)
  if(passive)return [passive[2],passive[1]]
  const verb=doc.verbs().out('array')[0]
  const pos=verb?s.indexOf(' '+verb+' '):-1
  if(pos>0)return [s.slice(0,pos),s.slice(pos+verb.length+2)]
}
const names=doc=>doc.match('#ProperNoun+').out('array').flatMap(core)
const negTarget=s=>list(s,/\b(?:not|never|no|without|neither)\s+(?:\w+ly\s+)?\w+/gi)
export function proposalRisk(source,candidate,nlp){
  const relation=s=>{
    if(/^(?:however,|nevertheless,|yet |but |even so,|in contrast,|by contrast,|on the other hand,|still,|despite )/i.test(s))return 'contrast'
    if(/^(?:consequently,|as a (?:direct )?result\b|as a consequence\b|so |thus,|therefore,|hence,|for this reason,|because of this,)/i.test(s))return 'consequence'
    if(/^(?:for instance,|for example,|to illustrate)/i.test(s))return 'example'
    return ''
  }
  if(relation(source)!==relation(candidate))return 'relation'
  const [risk]=changedSignals(source,candidate)
  if(risk)return risk
  const a=normalize(source),b=normalize(candidate)
  if(negTarget(a)!==negTarget(b))return 'negation'
  if(reversed(causeParts(a),causeParts(b)))return 'cause'
  if(list(a,/\b(?:and|but|or|yet|whereas)\b/gi)!==list(b,/\b(?:and|but|or|yet|whereas)\b/gi))return 'clause'
  if(a.length>3000||b.length>3000)return 'form'
  const l=canonical(a),r=canonical(b)
  const left=nlp(l),right=nlp(r)
  if(names(left).sort().join('|')!==names(right).sort().join('|'))return 'names'
  if(reversed(roles(left,l),roles(right,r)))return 'roles'
  return contentRisk(l,r,left,right)
}
