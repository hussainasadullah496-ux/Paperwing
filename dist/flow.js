import {regional} from './voice.js'
import {count,protectedText} from './editor.js'

const lists=/^(?:[-*+•]\s+|\d+[.)]\s+|[a-z][.)]\s+)/i
const stop=/^(?:a|an|the|our|your|my|his|her|their|its|we|you|they|some|many|several|more|most|this|these|those|that|such|each|all|every|any|other|both|different|various|new|same|following|specific|first|last|large|important|great|significant|key|next|few|numerous|overall|further|careful|comprehensive|thorough|detailed|additional)$/i
const generic=/^(?:daily basis|regular basis|weekly basis|monthly basis|present time|short period|modern world|digital world|rapid advancement|wide range|small number|main purpose|research team|project team|main goal|final outcome|past history|other hand|end result)$/i
const aliases=[
  ['dataset','data set'],['datasets','data sets'],['website','web site'],['websites','web sites'],
  ['email','e-mail'],['emails','e-mails'],['online','on-line'],['offline','off-line'],
  ...regional
]
const forms=new Map(aliases.flatMap(pair=>pair.map(word=>[word,pair])))
const alternates=new RegExp('(?<![\\w-])(?:'+aliases.flat().join('|')+')(?![\\w-])','gi')
const lift=t=>t.replace(/^[a-z]/,c=>c.toUpperCase())
const sentenceStart=s=>s.match(/^[a-z]+(?: [a-z]+)?/i)?.[0]?.toLowerCase()
const opening=/^(?:Moreover|Furthermore|Additionally|In addition(?: to (?:this|that))?|However|Nevertheless|On the other hand|In contrast|For example|For instance|As a result|Consequently|Therefore|In conclusion|To sum up|In summary),\s+/i
const samples=(s,rx)=>Array.from(s.matchAll(rx),m=>m[0].toLowerCase())
function spellings(parts,opts){
  const variants=new Map(),preferred=new Map()
  for(const {plain,index} of parts){
    for(const word of samples(plain,alternates)){
      const pair=forms.get(word)
      if(!variants.has(pair))variants.set(pair,{forms:new Map(),locations:new Set()})
      const item=variants.get(pair)
      item.forms.set(word,(item.forms.get(word)||0)+1)
      item.locations.add(index)
    }
  }
  const voice=samples(opts.sample||'',alternates)
  for(const [pair,{forms,locations}] of variants){
    if(forms.size<2||locations.size<2)continue
    const choice=voice.find(w=>pair.includes(w))||[...forms].sort((a,b)=>b[1]-a[1])[0][0]
    for(const word of pair)if(word!==choice)preferred.set(word,choice)
  }
  if(opts.style?.spelling){
    const side=Number(opts.style.spelling==='uk')
    for(const pair of regional){
      preferred.delete(pair[side])
      preferred.set(pair[1-side],pair[side])
    }
  }
  return preferred
}
function harmonize(s,choices){
  if(!choices.size)return s
  return s.replace(alternates,(word,offset)=>{
    const choice=choices.get(word.toLowerCase())
    if(/^data sets?$/i.test(word)&&(!/\b(?:our|a|the|this|these|those|each|their|your|first|second|third|other|two|both|new|original|training|test|another|several|different|large|small|multiple|one) $/i.test(s.slice(0,offset))||/^ (?:out|up|off|in motion|the|a |new )/i.test(s.slice(offset+word.length))))return word
    if(!choice||(/[A-Z]/.test(word)&&offset!==0)||word===word.toUpperCase())return word
    return /^[A-Z]/.test(word)?lift(choice):choice
  })
}
function addTerm(index,key,map){
  if(!map.has(key))map.set(key,new Set())
  map.get(key).add(index)
}
export function planFlow(rows,opts){
  const parts=[],terms=new Map(),lines=[]
  let heading='',section=0,prev=null,ordinal=0,repeated=0
  for(const [i,row] of rows.entries()){
    if(row.skip){
      if(row.heading)heading=row.heading
      if(row.line.trim()){prev=null;section++}
      continue
    }
    if(lists.test(row.raw)){lines[i]={skip:true};prev=null;section++;continue}
    const index=++ordinal
    const plain=protectedText(row.raw,opts.terms).text
    const part={index,i,plain,heading,section}
    const normalized=plain.toLowerCase()
    parts.push(part)
    lines[i]={heading,back:!!prev,ahead:false}
    if(prev)lines[prev.i].ahead=true
    row.paragraph=index
    row.section=section
    let last=prev?.last,first=true
    for(const u of row.units){
      for(const noun of u.nouns||[]){
        const words=noun.toLowerCase().replace(/[^a-z -]/g,'').trim().split(/\s+/)
        if(words.length>1&&words.length<=5){
          for(const n of [2,3]){
            const tail=words.slice(-n)
            if(tail.length!==n||tail.some(w=>w.length<3||stop.test(w)))continue
            const phrase=tail.join(' ')
            if(!generic.test(phrase)&&normalized.includes(phrase))addTerm(index,phrase,terms)
          }
        }
      }
      const start=sentenceStart(u.s)
      const lead=u.s.match(opening)?.[0].trim().toLowerCase()
      const peer=first?prev?.opening:null
      const repeat=!!start&&(start===last?.start||start===peer?.start)
      const echo=!!lead&&(lead===last?.lead||lead===peer?.lead)
      const transition=!!last&&/^(?:In addition|Adding to|What is more|On top of|Despite|In spite of|As a|Due to|For the purpose|It is also|This is|The reason|However|With regard|When it comes|In terms|For this reason|To illustrate|By contrast|In light of|As previously|In the same way)\b/i.test(u.s)
      if(repeat||echo)repeated++
      u.flow={previous:!!last,repeat,echo,transition}
      if(first)part.opening={start,lead}
      first=false
      last={start,lead}
    }
    part.last=last
    prev=part
  }
  // A technical term can carry a different part-of-speech tag in another
  // paragraph. Count literal occurrences of known noun phrases there too.
  for(const {index,plain} of parts){
    const keys=plain.toLowerCase().split(/\s+/).map(w=>w.replace(/^[^a-z]+|[^a-z]+$/g,''))
    for(let i=0;i<keys.length-1;i++)for(const n of [2,3]){
      const phrase=keys.slice(i,i+n).join(' ')
      terms.get(phrase)?.add(index)
    }
  }
  const spelling=spellings(parts,opts)
  const topics=[]
  for(const [phrase,places] of [...terms].sort((a,b)=>b[1].size-a[1].size||b[0].length-a[0].length)){
    if(places.size<2||topics.some(t=>t.includes(phrase)))continue
    if(harmonize(phrase,spelling)!==phrase||[...spelling.keys()].some(word=>phrase.includes(word)))continue
    topics.push(phrase)
    if(topics.length>=6)break
  }
  // Abbreviations are safe context only when the expansion is unambiguous.
  const definitions=new Map()
  for(const {plain} of parts){
    for(const m of plain.matchAll(/([A-Za-z][a-z-]*(?: [A-Za-z][a-z-]*){1,5}) \(([A-Z]{2,6})\)/g)){
      const key=m[2],phrase=m[1].split(' ').slice(-key.length)
      if(phrase.map(t=>t[0]).join('').toUpperCase()!==key)continue
      const term=phrase.join(' ')
      if(definitions.has(key)&&definitions.get(key)?.toLowerCase()!==term.toLowerCase())definitions.set(key,null)
      else definitions.set(key,term)
    }
  }
  const known=[...definitions].filter(([,term])=>term).slice(0,24)
  const labels=known.map(([key,term])=>key+' = '+term)
  const vocabulary=[...new Set([...topics,...known.map(([,term])=>term.toLowerCase())])]
  const summary=topics.slice(0,4).join(', ').slice(0,98)
  for(const {i,plain} of parts){
    const local=known.flatMap(([key,term],idx)=>new RegExp('\\b'+key+'\\b').test(plain)?[labels[idx]]:[])
    lines[i].definitions=local.slice(0,2).join(', ')
    for(const unit of rows[i].units){
      const lower=unit.s.toLowerCase()
      unit.flow.terms=vocabulary.filter(t=>lower.includes(t))
    }
  }
  return {repeated,spelling,topics,definitions:labels,paragraphs:parts.length,guide:{summary,lines}}
}
export function preservesTopics(unit,text){
  const source=unit.s.toLowerCase(),target=text.toLowerCase()
  return !unit.flow?.terms?.some(term=>source.split(term).length!==target.split(term).length)
}
// Only shorten a link already expressed by the writer. Adjacency is not
// evidence that one event caused another.
export function flowVariant(u,text,plan){
  if(!u.flow||plan.opts.light||text.length>2500)return
  const masked=protectedText(text,plan.opts.terms)
  const {strength,tone}=plan.opts
  const formal=tone==='Professional'||tone==='Academic'
  let s=masked.text,kind
  if(u.flow.previous){
    s=s.replace(/^(?:In addition to (?:this|that)|Adding to this|What is more|On top of (?:this|that)),\s+(?=[a-z])/i,formal?'In addition, ':'Also, ')
      .replace(/^(?:Despite (?:all of )?this fact|In spite of this fact|Despite the aforementioned),\s+/i,formal?'Nevertheless, ':'Even so, ')
      .replace(/^(?:As a result of this|As a consequence of this|Due to this reason),\s+/i,'As a result, ')
      .replace(/^For the purpose of illustrating this point,\s+/i,'For example, ')
      .replace(/^(?:It is also (?:important to note|worth (?:noting|mentioning)) that )/i,'Also, ')
      .replace(/^(?:This is due to the fact that|The reason for this is that) /i,'This is because ')
      .replace(/^In light of this fact, /i,'Given this, ')
      .replace(/^In the same way, /i,'Similarly, ')
      .replace(/^To illustrate this point, /i,'For example, ')
      .replace(/^For this reason, (we|they|the team|our team) (decided|chose|opted|agreed) to /i,
        (all,who,verb)=>formal?all:"That's why "+who+' '+verb+' to ')
      .replace(/^However, (?:on the other hand|nevertheless), /i,formal?'However, ':'But ')
    if(u.flow.echo)s=s.replace(/^(?:However|But|Nevertheless),? /i,formal?'Still, ':'Yet ')
      .replace(/^(?:For example|For instance), /i,m=>/^For example/i.test(m)?'For instance, ':'For example, ')
      .replace(/^(?:Additionally|Furthermore|Moreover|In addition), /i,'')
    if(s!==masked.text){s=lift(s);kind='transition'}
    if(strength==='Deep'&&u.flow.repeat){
      const moved=s.replace(/^(We|They|The team|Our team|The researchers) (tested|reviewed|examined|measured|checked|analyzed|collected|compared|recorded) (the [a-z-]+(?: [a-z-]+){0,2}) to ((?:assess|measure|identify|determine|estimate|compare|find|check|verify|evaluate) (?:the |our )?[a-z-]+(?: [a-z-]+){0,3})\.$/,
        (_,who,action,what,goal)=>'To '+goal+', '+who.toLowerCase()+' '+action+' '+what+'.')
        .replace(/^((?:We|They|Our team|The team|The researchers|The students) (?:tested|measured|reviewed|recorded|analyzed|examined|checked|collected|compared|completed) [a-z -]{3,70}) (during (?:the |our )?(?:second|third|final|next) (?:test|phase|week|trial|round)|in the (?:second|third|final|next) (?:phase|trial|round)|on the (?:second|third|final|next) day)\.$/,(_,clause,when)=>lift(when)+', '+clause[0].toLowerCase()+clause.slice(1)+'.')
      if(moved!==s&&!/\b(and|or|since|before|until|after|without|as|except|once|only|while|with|when|that|if|not|who|which|never|on|from|for)\b/.test(s)){s=moved;kind='rhythm'}
    }
  }
  const standard=harmonize(s,plan.flow.spelling)
  if(s!==standard)kind='consistency'
  if(kind)return {kind,text:masked.restore(standard)}
}
const simple=/^(We|They|The team|Our team|The researchers|The students|The group|The committee|The device|The system|The app) ((measured|tested|reviewed|collected|compared|recorded|checked|analyzed|prepared|examined|completed|wrote|identified|designed|selected|discussed|shared|published|sent|read|created|updated|measures|checks|records|stores|tracks|displays|collects|monitors|saves|sends) [a-z -]+)\.$/
export function coordinate(first,second,plan){
  if(!second||plan.opts.light||plan.voiceMean&&plan.voiceMean<10)return
  if([first,second].some(c=>!c.source.flow||c.kind==='model'||c.source.sig.literal.length||c.source.names.length||
     /\b(?:or|and|nor|yet|if|but|so|as|for|after|before|until|each|only|also|never|not|no|now|without|first|then|later|next|that|which|who|because|during|when|while|every|always|sometimes|again|already|yesterday|today|tomorrow|separately|twice|once|finally|respectively|possibly|likely|often|usually|rarely|annually|daily|weekly|monthly|independently|together)\b/i.test(c.text)))return
  const a=first.text.match(simple),b=second.text.match(simple)
  if(!a||!b||a[1]!==b[1]||a[3]===b[3]||a[3].endsWith('s')!==b[3].endsWith('s'))return
  if(count(first.text)>10||count(second.text)>10)return
  if(a[2].slice(a[3].length)===b[2].slice(b[3].length)||a[1]==='They'||/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|all|most|few|some|both|either|per|to|at|in|on|by|from|with|except|under|over|prior|following|then)\b/.test(a[2]+' '+b[2]))return
  const text=a[1]+' '+a[2]+' and '+b[2]+'.'
  if(!preservesTopics({...second.source,s:first.text+' '+second.text},text))return
  if(count(text)>plan.target||count(text)>16)return
  return {text,kind:'rhythm',source:{from:first.source.from,to:second.source.to,space:second.source.space}}
}
