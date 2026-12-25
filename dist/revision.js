import {adapt} from './voice.js'
import {structure} from './structure.js'
import {planFlow,flowVariant,coordinate,preservesTopics} from './flow.js'
import {canonical,claimDifferences} from './claims.js'
import {proposalRisk} from './meaning.js'
import nlp from './vendor/nlp.js'
import {edit,profile,protectedText,split,count,acceptable} from './editor.js'

const upper=s=>s.replace(/^[a-z]/,c=>c.toUpperCase())
const lower=s=>s.replace(/^(The|This|These|Those|A|An|Our|Their|Its|We|They|You|It|Students|Users|People|Teachers|Researchers|Teams)\b/,w=>w.toLowerCase())
const tokens=(s,rx)=>s.match(rx)||[]
const quantities=/[+\-−<>≤≥≈$€£]?\d+(?:[.,:/–\-]\d+)*(?:%|°[FC]?|\s?(?:GB|MB|kg|mg|km|kWh|Mbps|ms|Hz|GHz)\b)?/g
const negative=/\b(?:cannot|not|no|neither|never|none|without|nor|nothing|nobody|hardly|barely)\b|n['’]t\b/gi
const intent=/\b(?:aim(?:s|ed|ing)?|goal|objectives?|purpose|intend(?:ed|s)?|plan(?:s|ned)? to|seek(?:s)? to|sought to|designed to|hopes? to|set out to)\b/gi
const numberWords=/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|dozen|half|twice)\b/gi
const direction=/\b(?:increas(?:e[ds]?|ing)|decreas(?:e[ds]?|ing)|ris(?:e[sn]?|ing)|rose|fell|fall(?:s|ing|en)?|reduc(?:e[ds]?|ing)|higher|lower|more|less|fewer|above|below|before|after)\b/gi
const uncertainty=/\b(?:might|may|possibly|probably|perhaps|seem(?:ed|s)?|unlikely|uncertain|estimated|roughly|could|potentially|likely|suggest(?:ed|s)?)\b/gi
const namesRx=/\b(?:[A-Z][A-Z0-9-]+|[a-zA-Z]+[A-Z][a-zA-Z]+|[a-zA-Z]+-\d[\w-]*)\b/g
const boilerplate=/\b(?:it is (?:important|essential|crucial) to (?:note|remember|understand) that|it should be noted that|in order to|the fact that|utiliz\w+|a large number of|at this point in time|[a-z]+ the ability to|it is worth noting that|in conclusion|moreover|furthermore|additionally|plays? a (?:crucial|vital|pivotal) role|in today['’]s)\b/gi
const start=s=>s.toLowerCase().match(/^[a-z]+ [a-z]+/)?.[0]
function signature(text,terms){
  const literal=protectedText(text,terms).parts
  return {literal,locked:terms.map(t=>text.split(t).length-1),aims:tokens(text,intent).length,hypothesis:tokens(text,/\b(?:hypothes(?:is|es|ize[ds]?)|hypothesise[ds]?|assum(?:e[sd]?|ptions?))\b/gi).length,
    strength:tokens(text,/\b(?:must|should|would|might|shall|will|ought|potential|approximately|at least|at most|more than|less than|up to|only|about(?= \d))\b|['’]ll\b|\bwon['’]t\b/gi).map(x=>x.toLowerCase().replace(/^(?:['’]ll|won['’]t)$/,'will').replace(/^approximately$/,'about').trim()),
    numbers:tokens(text,quantities),special:tokens(text,namesRx),negations:tokens(text.replace(/^please (?:do not|don['’]t) hesitate to contact (?:me|us) if you (?:require|need) (?:any )?(?:assistance|help)\.?$/i,''),negative).length,
    hedges:tokens(text,uncertainty).map(s=>s.toLowerCase().replace(/^suggest(?:ed|s)?$/,'suggest')).sort()}
}
function preserves(source,next,terms){
  const now=signature(next,terms)
  for(const key of Object.keys(source)){
    if(JSON.stringify(now[key])!==JSON.stringify(source[key]))return false
  }
  return true
}
const safeClause=s=>nlp(s).has('(#Noun|#Pronoun) #Adverb? #Verb')&&!/^(when|after|although|because|if|as|while|unless|since|once|before|until|whereas|which|who|that|whenever|whether|despite|even if|even though)\b/i.test(s)
function syntax(text){
  const doc=nlp(text)
  const names=doc.match('#ProperNoun+').out('array').map(s=>s.replace(/^[^\p{L}]+|[^\p{L}\d]+$/gu,'')).filter(s=>s&&/[A-Z]/.test(s))
  return {names,nouns:doc.match('#Adjective? #Noun+').out('array'),clauses:doc.match('(#Noun|#Pronoun) #Adverb? #Verb+').length,
    passive:doc.has('(was|were) #Verb by'),verbs:doc.verbs().length}
}
export function analyze(before,opts){
  const strength=opts.light?'Light':opts.strength||'Balanced'
  opts={tone:'Natural',...opts,strength,light:strength==='Light'}
  const terms=opts.terms||[]
  const voice=opts.style?.rhythm?{mean:opts.style.rhythm==='short'?8:24}:opts.sample?profile(opts.sample):null
  const target=strength==='Deep'&&!voice?({Natural:17,Casual:14,Professional:17,Academic:22}[opts.tone]):voice?Math.round(Math.min(33,Math.max(15,voice.mean+5))):({Natural:22,Casual:17,Professional:21,Academic:28}[opts.tone]||22)
  const stats={sentences:0,long:0,repeated:0,details:0,passive:0,openers:0,words:count(before),target}
  const classify=structure()
  let offset=0
  // Reuse syntax only inside this draft. Plain numeric values carry no
  // syntactic information here. Names, units and detail signatures stay exact.
  const parsedByForm=new Map()
  function parse(s){
    const key=s.replace(/(?<![\w.:,+%/-])\d+(?![\w:%/-]|[.,]\d)/g,'0')
    if(!parsedByForm.has(key))parsedByForm.set(key,syntax(s))
    return parsedByForm.get(key)
  }
  const rows=before.split('\n').map(line=>{
    const raw=line.trim()
    let cursor=offset+line.indexOf(raw)
    offset+=line.length+1
    const layout=classify(raw)
    if(layout.skip||!count(raw))return {line,...layout,skip:true}
    const masked=protectedText(raw,terms)
    let previous
    const units=split(masked.text).map(fragment=>{
      const s=masked.restore(fragment.trim())
      const len=count(s)
      const parsed=len>=3&&s.length<3000?parse(s):{names:[],verbs:0,clauses:0,passive:false}
      const key=start(s)
      const repeat=!!key&&key===previous
      previous=key
      stats.sentences+=1;stats.long+=+(len>=25);stats.repeated+=+repeat
      stats.passive+=+parsed.passive
      stats.openers+=tokens(s,boilerplate).length
      const space=fragment.match(/\s*$/)[0],from=cursor
      cursor+=s.length+space.length
      return {s,len,repeat,...parsed,space,from,to:from+s.length,sig:signature(s,terms)}
    })
    const sig=signature(raw,terms)
    stats.details+=sig.literal.length
    return {line,raw,units,sig,names:[...new Set(units.flatMap(u=>u.names))]}
  })
  const flow=planFlow(rows,{...opts,terms})
  if(opts.dedicated||opts.model){
    for(const [i,row] of rows.entries()){
      if(row.skip)continue
      flow.guide.lines[i].priority=row.units.map(u=>
        Math.min(5,Math.floor(u.len/10))+2*Number(u.passive)+2*Number(u.flow.repeat||u.flow.echo)+
        2*Number(u.flow.transition)+Math.min(5,tokens(u.s,boilerplate).length*2)+
        Number(u.clauses>1)+Number(u.len>target))
    }
  }
  stats.paragraphs=flow.paragraphs
  stats.repeated=flow.repeated
  return {before,stats,rows,flow,voiceMean:voice?.mean,voiceContracts:!!voice?.contractions,opts:{...opts,terms},target}
}

// Prefer a clear subject and an action. Only move a clause when both parts
// stand alone, or when the relationship between them is explicit.
function refine(text,u,plan){
  const {tone}=plan.opts
  const conversational=['Natural','Casual'].includes(tone)
  if(!u.verbs||text.length>2800)return text
  let s=text
  if(u.passive){
    s=s.replace(/^(The |Our |These |This |A |An )?([A-Za-z -]{2,55}?) (?:was|were) ([a-z]+ed|written|made|built|sent|taken|found|shown|chosen|given|seen|read) by ((?:the |our |a |two |three |four |five )?(?:(?:research|project|development) )?(?:authors|students|editor|faculty|team|engineers|scientists|researchers|managers|teachers|participants|staff|reviewers)|[A-Z][a-z]+(?: [A-Z][a-z]+)?)(?=[.]?$| (?:at|in|on|during|using|after|before|for|to|with) )/, (whole,det='',obj,verb,agent)=>{
      if(!nlp(det+obj).has('#Noun')||/^(?:it|he|she|they|we|you|i)\b/i.test(obj)||/\b(and|or|that|who|which|when|how|if)\b/.test(obj))return whole
      const past=({written:'wrote',taken:'took',shown:'showed',chosen:'chose',given:'gave',seen:'saw'})[verb]||verb
      return upper(agent)+' '+past+' '+lower(det+obj)
    })
  }
  s=s.replace(/^(?:There (?:are|exist)) ((?:many|several|numerous|multiple|various|some|few|different) (?:[a-z-]+ ){1,3})(?:that|who) ([a-z].+)$/, (all,np,vp)=>nlp(vp).has('^#Verb')?upper(np)+vp:all)
  s=s.replace(/^(We|They|Students|People|Researchers|Users|Teachers|Teams|Employees) (?:are able to|have the opportunity to|have the ability to) /,'$1 can ')
  s=s.replace(/^(?:It is (?:clear|evident|apparent) (?:from|based on) (the (?:results|findings|data|evidence)) that )/i,(_,source)=>upper(source)+(source==='the evidence'?' shows that ':' show that '))
  if(conversational){
    s=s.replace(/^(?:in the modern (?:era|world)|in today['’]s (?:fast[- ]paced|rapidly evolving|ever-changing) (?:technological |digital )?(?:age|world|landscape)|in an era of rapid technological (?:change|advancement)),\s+/i,'')
      .replace(/^(?:nowadays|today), more and more (people|students|teachers|individuals|businesses|teams) are ([a-z-]+ing) /i,'More $1 are $2 ')
      .replace(/\bin their (?:everyday|daily) lives\b/gi,'in daily life')
      .replace(/^(?:it is|it['’]s) (?:crucial|essential|important|necessary|vital) to (?:make sure|ensure) that (we|you|they) /i,'$1 need to make sure $1 ')
      .replace(/^(?:it is|it['’]s) (?:clear|evident|obvious) that (?!there )/i,'')
      .replace(/\bwith the rapid (?:advancement|development|growth) of technology,\s*/gi,'as technology advances, ')
      .replace(/\b(?:the rapid advancement of technology|rapid technological advancement) has\s+/gi,'rapid advances in technology have ')
      .replace(/\btechnological advancements\b/gi,'advances in technology')
      .replace(/\b(?:significantly|dramatically) (?:impacted|transformed|altered) (?:the way|how) /gi,'greatly changed how ')
      .replace(/\b(?:significantly|dramatically) (?:impacted|transformed|altered) (?:various|numerous|many) aspects of (?:human life|our daily lives|our lives), including /gi,'greatly changed many areas of life, including ')
      .replace(/\b(is|are) (?:transforming|reshaping|revolutionizing) the way (people|we|you|businesses|companies|students|individuals|teachers) /gi,'$1 changing how $2 ')
      .replace(/\bprovided ((?:the |our )?(?:students|team|people|parents|participants|employees|staff|researchers|customers|users)) with (a |an |the |more |additional )/gi,'gave $1 $2')
      .replace(/\b(?:that|which) (?:were|was) made available to\b/gi,'available to')
      .replace(/\bin a university campus environment\b/gi,'on a university campus')
      .replace(/\b(?:the results|the findings) of (this|the) study (suggest|show|indicate|reveal) that /gi,(_,a,v)=>a+' study '+v+'s that ')
      .replace(/\b(?:there is a positive correlation between|there is a negative correlation between) (the two variables)([.])$/i,(m,a,b)=>a+' are '+(/positive/i.test(m)?'positively':'negatively')+' correlated'+b)
      .replace(/\b(?:has|have) emerged as a (?:powerful|transformative|significant|key|driving) force, (?=revolutionizing|reshaping|transforming|changing)/gi,m=>m.toLowerCase().startsWith('has')?'is now ':'are now ')
      .replace(/\breshaping the way (we|you|people|students|companies|businesses) /gi,'changing how $1 ')
      .replace(/\bhas (?:fundamentally )?(?:revolutionized|transformed) the way (?:in which )?/gi,'has changed how ')
      .replace(/\bplays? an? (?:integral|critical|significant) role in\b/gi,m=>m.toLowerCase().startsWith('plays')?'is central to':'are central to')
      .replace(/\bin an increasingly interconnected world\b/gi,'as the world grows more connected')
      .replace(/\bis a (?:tool|platform|system) that (helps|lets|allows|enables|provides|supports) /gi,'$1 ')
      .replace(/\b(?:in a short period of time|in a short amount of time)\b/gi,'quickly')
      .replace(/\b(?:a critical|a vital|an essential) aspect of\b/gi,'a key part of')
      .replace(/\bthe overall quality of\b/gi,'the quality of')
      .replace(/\bhelps? to ensure that\b/gi,m=>m.startsWith('helps')?'helps ensure that':'help ensure that')
      .replace(/\bfor the benefit of\b/gi,'for')
  }
  if(s===text&&u.repeat){
    s=s.replace(/^(.{2,55}?) (also|then) (.+?) (in (?:this|the) (?:study|experiment|trial|test|analysis))\.$/i,(_,subject,a,b,context)=>upper(context)+', '+lower(subject)+' '+a+' '+b+'.')
  }
  if(u.len>=plan.target&&u.clauses>=1&&!/[“”"]/.test(s)){
    s=s.replace(/^([^;.!?]+?)(?:; |, (?:and )?which (means|allows|helps|makes|reduces|increases|improves|enables|gives|leads|can|may) )(.{12,})$/, (m,a,relation,b)=>{
      if(count(a)<7||!safeClause(a)||/[?!]$/.test(b)||/^(?:we|they|he|she|you|i) (?:believe|think|assume|hope|expect)/i.test(a))return m
      if(!relation)return safeClause(b)?a+'. '+upper(b):m
      if(!/^(means|allows|helps|makes|enables|gives|leads)$/.test(relation)||/\b(may|might|could|not|never|can|would|if|should|will)\b/i.test(a))return m
      return a+'. This '+relation+' '+b
    })
  }
  return /^[A-Z]/.test(text)?upper(s):s
}

function good(row,text,plan){
  if(!text||!text.trim()||/[\r\n\uE000\uE001]/.test(text))return false
  if(!preserves(row.sig,text,plan.opts.terms))return false
  if(claimDifferences(row.raw,text).some(id=>['bindings','participants','measurement','evidence'].includes(id)))return false
  if(/^[a-z]/.test(text)&&/^[A-Z]/.test(row.raw))return false
  if(/[?!]$/.test(row.raw)&&row.raw.at(-1)!==text.at(-1))return false
  if(row.sig.aims&&/\b(?:found|shows?|demonstrates?|proved?|confirmed?|determined|concludes?|results? show)\b/i.test(text)&&!/\b(?:found|shows?|demonstrates?|proved?|confirmed?|determined|concludes?|results? show)\b/i.test(row.raw))return false
  if(row.sig.aims&&/\b(?:was|were) to\b/i.test(row.raw)&&!/\b(?:was|were) to|aimed to|sought to\b/i.test(text))return false
  if(row.names.some(name=>row.raw.split(name).length!==text.split(name).length))return false
  if(/[.!?]$/.test(row.raw)&&!/[.!?]$/.test(text))return false
  const mistakes=/\b(?:the the|a a|a an|an an|to to|is is|can can|of of|in in|to and|a [aeiou](?:pproach|nalysis|ttempt|xtension|mprovement)|an (?:key|new|central)|(?:the|and|or|to|of|but|with|a|an|that|can|also|from|by|for) *[.!?])/gi
  if(tokens(text,mistakes).length>tokens(row.raw,mistakes).length)return false
  // Recheck any new sentence boundaries. A list item after a comma
  // is not necessarily an independent clause.
  if(profile(text).n>profile(row.raw).n){
    const sentences=split(text)
    if(sentences.some(t=>count(t)<3||!nlp(t).has('#Verb')))return false
  }
  return true
}

// Candidate generation is separate from selection. Every sentence retains
// its source offsets so a rejected edit never rolls back an adjacent one.
const formal=t=>t==='Academic'||t==='Professional'
function correct(s){
  return s
    .replace(/\b(the|and|to|of|in|for|with|from|an|a) +\1\b/gi,'$1')
    .replace(/\b(these|those) (results|findings|tools|methods|systems|changes|students|models|data points) (is|has|was|does)\b/gi,
      (_,d,n,v)=>d+' '+n+' '+({is:'are',was:'were',has:'have',does:'do'})[v.toLowerCase()])
    .replace(/\b(this|that) (result|finding|tool|method|system|change|student|model|approach) (are|have|were|do)\b/gi,
      (_,d,n,v)=>d+' '+n+' '+({are:'is',were:'was',have:'has',do:'does'})[v.toLowerCase()])
    .replace(/^(We|They|You) (has|is|was|does) /,(_,p,v)=>p+' '+({has:'have',is:'are',was:'were',does:'do'})[v]+' ')
    .replace(/\b(a|an) (important|essential|effective|efficient|accurate|useful|unique|university|user|one-time|European|hourly|honest)\b/gi,(_,a,w)=>{
      const article=/^(?:i|e|a|h)/i.test(w)?'an':'a'
      return (a==='A'||a==='An'?upper(article):article)+' '+w
    })
    .replace(/ +([,!?])/g,'$1')
}
function voicePass(s,{tone,strength}){
  const casual=tone==='Casual', academic=tone==='Academic'
  // Preserve tense, modal auxiliaries and qualifiers. Only collapse an
  // unmodified action noun with an explicit object.
  let text=s
    .replace(/\b(conduct|conducts|conducted|conducting|carry out|carries out|carried out|carrying out|perform|performs|performed|performing) (an evaluation|a comparison|a review|an examination|an assessment|a measurement) of (?=(?:the|our|their|each|these|those|this|both|all|its|your) )/g,
      (whole,verb,noun)=>{
        const stem={'an evaluation':'evaluate','a comparison':'compare','a review':'review','an examination':'examine','an assessment':'assess','a measurement':'measure'}[noun]
        const v=verb.split(' ')[0]
        return (v.endsWith('ing')?stem.replace(/e$/,'')+'ing':v.endsWith('ed')?stem+(stem.endsWith('e')?'d':'ed'):v.endsWith('s')?stem+(stem.endsWith('s')?'es':'s'):stem)+' '
      })
    .replace(/\b(gave|give|gives|giving) consideration to (?=(?:the|our|their|each|these|those|this|both|all|its|your) )/g,(_,v)=>({gave:'considered',give:'consider',gives:'considers',giving:'considering'})[v]+' ')
    .replace(/^please do not hesitate to contact (me|us) if you (?:require|need) (?:any )?(?:assistance|help)\.?$/i,(_,person)=>
      casual?'If you need help, just reach out to '+person+'.':'Please contact '+person+' if you need '+(academic?'assistance.':'help.'))
    .replace(/^I am writing to (?:inform you|let you know) that (the|our|your|we|you|this|it) /i,
      (m,subject)=>academic?m:upper(subject)+' ')
    .replace(/\b(?:make a decision about|reach a decision on) (?:whether|if) /gi,'decide whether ')
    .replace(/\b(?:make a decision about|reach a decision on) /gi,'decide on ')
    .replace(/\bassist in the development of\b/gi,'help develop')
    .replace(/\b(?:help in the development of|provide assistance in developing)\b/gi,'help develop')
    .replace(/\b(?:tools|systems|platforms|features) that facilitate communication\b/gi,m=>m.split(' ')[0]+(academic?' that support communication':' that make communication easier'))
    .replace(/\b(?:facilitate|help with) communication between /gi,'support communication between ')
    .replace(/\b(aims?|seeks?) to investigate the relationship between ([^.,;!?]+) and ([^.,;!?]+)([.])$/i,
      (m,v,a,b,end)=>{
        if(academic||/\b(and|or|of|among|in|on|with)\b/.test(a))return m
        const head=nlp(a).nouns()
        if(head.length!==1)return m
        const relation=head.has('#Plural')?' relate to ':head.has('#Singular')?' relates to ':null
        return relation?v+' to examine how '+a+relation+b+end:m
      })
  if(!formal(tone)){
    text=text.replace(/\b(?:aims|seeks) to determine whether\b/g,casual?'aims to find out if':'aims to find out whether')
      .replace(/\bmobile applications\b/gi,'mobile apps')
      .replace(/\binteract with one another\b/g,'interact')
      .replace(/\b(?:a comprehensive understanding of)\b/g,'a thorough understanding of')
  }
  if(strength==='Deep'){
    text=text
      .replace(/^The reason (we|they|you|I|he|she) ([^,;.!?]+?) (?:was|is) because ([^,;.!?]+)\.$/i,
        (all,who,action,why)=>/\b(?:only|not|never|whether|if|unless|said|thought|believed|assumed)\b/i.test(all)?all:upper(who)+' '+action+' because '+why+'.')
      .replace(/^(?:Due to the fact that|Because) ([^,;.!?]+), (we|they|students|researchers|teachers|people|you|the [a-z]+) ([^,;.!?]+)\.$/i,(m,cause,subject,action)=>{
        if(!safeClause(cause)||!safeClause(subject+' '+action)||/\b(never|no|not|only|cannot|unless|if|without)\b|n['’]t\b/i.test(m))return m
        return upper(subject)+' '+action+' because '+cause+'.'
      })
      .replace(/^((?:The|This|Our|Your) [a-z -]+?) (allows|enables|helps) (people|users|students|teachers|teams|researchers|employees) to ([^,.!?;]+)\.$/,
        (m,tool,verb,who,task)=>verb==='helps'||count(m)<10?m:upper(who)+' can '+task+' with '+lower(tool)+'.')
      .replace(/^(We|They|I) (?:made use of|used|utilized) (.+?) (?:in order )?to (.+?)\.$/, (m,who,obj,action)=>{
        if(count(m)<11||/[,;.]|\band\b|\bto\b/.test(obj+' '+action)||count(action)>10)return m
        return 'To '+action+', '+lower(who)+' used '+obj+'.'
      })
      .replace(/^(We|You|They|Students|Teachers|Teams|People|Researchers) (?:use|utilize) (.+?) (?:in order )?to ([^,!?;]+)\.$/,
      (m,subject,object,purpose)=>{
        if(count(m)<13||count(purpose)>10||/[,;.]| and | or | to /.test(object+purpose))return m
        return 'To '+purpose+', '+lower(subject)+' use '+object+'.'
      })
      .replace(/^(.{2,58}?) (provides|offers) (students|people|users|teams|researchers|customers|teachers) (?:with )?(?:a way|the opportunity|the ability) to (.+)$/,
       (_,subject,v,person,action)=>subject+' '+(formal(tone)?'enables '+person+' to ':'lets '+person+' ')+action)
      .replace(/^One reason (.+?) is that (.+?)\.$/, (m,effect,cause)=>safeClause(effect)&&safeClause(cause)?upper(effect)+' partly because '+cause+'.':m)
  }
  return /^[A-Z]/.test(s)?upper(text):text
}
// Consider an additional reordering after simpler edits have exposed the
// subject. Do not move conditions across negations or reported speech.
function recast(text,plan){
  const {tone}=plan.opts
  if(!text.endsWith('.')||/[\n:“”"]/.test(text))return text
  const result=text
    .replace(/^(Our|My|Their) (?:goal|objective|aim) is to /,(_,who)=>({Our:'We aim to ',My:'I aim to ',Their:'They aim to '})[who])
    .replace(/^(Our|My|Their) (?:goal|objective|aim) was to /,(_,who)=>({Our:'We aimed to ',My:'I aimed to ',Their:'They aimed to '})[who])
    .replace(/^((?:Our|The|This) (?:paper|article|study|research|report|survey|project)) (aims|seeks) to (?:examine|investigate|determine|explore|find out|assess) (whether|how|why|if) (.+)\.$/,
      (m,subject,aim,ask,topic)=>topic.includes(',')?m:subject+' '+aim+' to understand '+(ask==='if'?'whether':ask)+' '+topic+'.')
    .replace(/^((?:Our|The|This) (?:paper|study|research|report|project)) aims to investigate the relationship between (.+?) and (.+)\.$/,
      (m,subject,a,b)=>/\band\b/.test(b)?m:subject+' aims to examine the link between '+a+' and '+b+'.')
    .replace(/^(We|They|You|Students|People|Teachers|Researchers|Teams) (may|can|could) (.+?) by ([a-z]+ing [^,;.!?]+)\.$/,
      (m,actor,modal,action,means)=>{
        if(formal(tone)||!action.includes(' and ')||/\b(not|never|only|without|if|by)\b|[,;]/.test(action)||/ and /.test(means))return m
        return upper(means)+' '+modal+' help '+(({We:'us',They:'them'})[actor]||lower(actor))+' '+action+'.'
      })
    .replace(/^((?:We|They|You|Students|People|Researchers|Teams) (?:need|have) to [^,;.!?]+) before (the (?:end|start|beginning) of (?:this |the )?[a-z]+)\.$/,
      (_,main,when)=>'Before '+when+', '+lower(main)+'.')
    .replace(/^((?:The|This|Our) [a-z -]+?) (is|was) (?:committed|dedicated) to (?:fostering|encouraging|creating) (?:a culture|an environment) of (.+?) (across|throughout|within) ([^,.]+)\.$/,
      (m,subject,tense,what,where,scope)=>subject+' '+tense+' committed to promoting '+what+' '+where+' '+scope+'.')
    .replace(/^(To [^,;.]+), (we|they|you|students|teachers|researchers|teams) (used|use|tested|measured|compared|analyzed|collected) (.{3,80})\.$/,
      (m,goal,who,verb,obj)=>/[,;.]| and (?:then|we|they)|\b(?:before|after|while|to)\b/i.test(obj)?m:upper(who)+' '+verb+' '+obj+' '+goal.replace(/^To /,'to ')+'.')
  if(result!==text)return result
  if(count(text)>=plan.target&&!/\b(?:might|may|could|if|unless|assuming|believe|suspect|claim|reported|said|whether|should|likely|suggest|either|neither|both|only)\b/i.test(text)){
    const match=text.match(/^([^,;.!?]+), (and|but|so|yet) ((?:we|they|you|he|she|it|the|this|these|those|our) [^,;.!?]+)\.$/)
    if(match){
      const [,a,link,b]=match
      if(count(a)>=5&&count(b)>=5&&safeClause(a)&&safeClause(b)){
        const next=link==='and'?upper(b):link==='so'?'As a result, '+b:formal(tone)?'However, '+b:upper(link)+' '+b
        return a+'. '+next+'.'
      }
    }
  }
  return text
}


function compose(u,plan){
  const config=plan.opts
  const masked=protectedText(u.s,config.terms)
  const clean=correct(masked.text)
  const candidates=[]
  function add(text,kind){
    if(text!==u.s&&!candidates.some(c=>c.text===text))candidates.push({text,kind})
  }
  add(masked.restore(clean),'grammar')
  if(!config.light&&u.len<=150){
    const improved=refine(clean,u,plan)
    const voiced=voicePass(improved,config)
    // Most stages return identical text. Only run the full editor once
    // for each distinct input to this sentence.
    const simplified=edit(masked.restore(voiced),config)
    if(config.strength==='Deep'){
      const locked=protectedText(simplified,config.terms)
      const alternative=locked.restore(recast(locked.text,plan))
      if(alternative!==simplified&&!(voiced.startsWith('To ')&&!clean.startsWith('To ')))add(alternative,'recast')
    }
    add(simplified,voiced!==improved?'context':improved!==clean?'structure':'wording')
    add(masked.restore(voiced),'structure')
    if(improved!==voiced)add(edit(masked.restore(improved),config),'structure')
    if(clean!==improved&&clean!==voiced)add(edit(masked.restore(clean),config),'wording')
  }else add(edit(masked.restore(clean),config),'wording')
  if(!config.light||clean!==masked.text)add(edit(u.s,{...config,light:true}),'minimal')
  return candidates
}

export function rewrite(plan){
  const composed=new Map(),templates=new Map()
  // Only reuse a pattern for plain decimal integers in the same syntactic
  // form. Each output is rehydrated with this sentence's numbers, then
  // checked against its own source. Never cache user locks by shape.
  function local(u){
    if(plan.opts.terms.some(t=>/\d/.test(t)&&u.s.toLowerCase().includes(t.toLowerCase()))||!u.sig.literal.length||u.sig.literal.some(v=>!/^\d+$/.test(v))||
       /[a-z]\d|\d[a-z]|\d[.,:/-]\d/i.test(u.s))return compose(u,plan)
    const key=[+u.repeat,+u.passive,u.len,u.verbs,u.clauses,u.s.replace(/\d+/g,'\uE000')].join(':')
    if(!templates.has(key)){
      const choices=compose(u,plan)
      const reliable=choices.every(c=>JSON.stringify(c.text.match(/\d+/g)||[])===JSON.stringify(u.sig.literal))
      templates.set(key,reliable?choices:null)
      return choices
    }
    const choices=templates.get(key)
    return choices?choices.map(c=>{
      let i=0
      return {...c,text:c.text.replace(/\d+/g,()=>u.sig.literal[i++])}
    }):compose(u,plan)
  }
  return plan.rows.map(row=>row.skip?[]:row.units.map(u=>{
    const key=Number(u.repeat)+u.s
    if(!composed.has(key))composed.set(key,local(u))
    const base=composed.get(key)
    if(!u.flow||plan.opts.light||(!plan.flow.spelling.size&&!u.flow.repeat&&!u.flow.echo&&!u.flow.transition))return base
    const additions=[]
    for(const text of new Set([u.s,...base.map(c=>c.text)])){
      const variant=flowVariant(u,text,plan)
      if(variant&&variant.text!==u.s&&!additions.some(c=>c.text===variant.text))additions.push(variant)
    }
    return additions.length?[...base,...additions]:base
  }))
}

const words=t=>t.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
const stem=w=>w.replace(/(?:ing|ed|es|s)$/,'')
function overlap(original,proposal){
  const before=words(original).filter(w=>w.length>=4).map(stem)
  const after=new Set(words(proposal).map(stem))
  return before.length?before.filter(w=>after.has(w)).length/before.length:0
}
const stranded=/\b(?:do|does|did|will|would|should|must|can)(?:n['’]t| not)? (?:can|could|must|should|will|would)\b|\b(?:i['’]m|we['’]re|you['’]re|they['’]re|(?:we|i|they|you)['’](?:ll|ve))(?=\s+(?:and|or|but|yet|too|as|than|though|because|if|unless|when|where|then|now|today|not)\b|[.,?!;:]|$)/i
function score(source,candidate,plan){
  const {text,kind}=candidate
  const {tone,strength,sample}=plan.opts
  const stats=profile(text),raw=source.s
  const reduction=source.len-stats.words
  let points=0
  if(source.needsCorrection&&correct(text)===text)points+=5
  points+=Math.min(4,tokens(raw,boilerplate).length-tokens(text,boilerplate).length)*2
  if(source.passive&&!/\b(?:was|were) \w+ by\b/i.test(text))points+=2
  if(source.len>plan.target&&stats.longest<source.len)points+=Math.min(3,(source.len-stats.longest)*.22)
  if(source.len>=plan.target&&stats.n>1&&stats.longest>=plan.target/2)points+=2
  const preferShort=plan.opts.style?.forms?plan.opts.style.forms==='contract':sample?plan.voiceContracts:!formal(tone)
  points+=Math.sign(stats.contractions-source.contractions)*(preferShort ? 0.3 : -1)
  points+=Math.max(-2,Math.min(2,reduction*.45))
  if(/\b(\w{4,})\b(?:\W+\w+){0,5}\W+\1\b/i.test(text)&&!/\b(\w{4,})\b(?:\W+\w+){0,5}\W+\1\b/i.test(raw))points-=3
  if(kind==='model')points+=strength==='Deep'?3:1.2
  if(['transition','consistency','rhythm'].includes(kind))points+=5
  if(kind==='recast')points+=4
  if(kind==='context')points+=strength==='Deep'?3:1.5
  if(kind==='structure')points+=1.3
  if(kind==='wording'&&text!==raw)points+=.6
  if(kind==='grammar')points+=.25
  if(source.sig.aims&&/\b(?:aims|seeks|aimed|sought) to\b/.test(text))points+=1
  if(strength==='Light'&&Math.abs(reduction)>Math.max(4,source.len*.3))return -1
  return points
}
function select(u,candidates,plan,model){
  const {style,terms}=plan.opts
  const personalized=adapt(u.s,style,terms)
  if(personalized!==u.s)candidates=[...candidates,{text:personalized,kind:'voice'}]
  if(!candidates.length&&(!model||model===u.s))return {text:u.s,kind:'original',source:u}
  const syntaxText=protectedText(u.s,plan.opts.terms).text
  const features={...u,contractions:profile(u.s).contractions,needsCorrection:correct(syntaxText)!==syntaxText}
  const original={text:u.s,kind:'original',points:0}
  const row={raw:u.s,sig:u.sig,names:u.names}
  const sameDirection=model&&tokens(u.s,direction).join(' ').toLowerCase()===tokens(model,direction).join(' ').toLowerCase()
  const sameCounts=model&&tokens(u.s,numberWords).join(' ').toLowerCase()===tokens(model,numberWords).join(' ').toLowerCase()
  let flag
  if(model&&model!==u.s){
    if(!preservesTopics(u,model))flag='terminology'
    else if(!sameCounts)flag='details'
    else if(!sameDirection)flag='polarity'
    else if(!acceptable(u.s,model,plan.opts.terms))flag='details'
    else if(overlap(u.s,model)<.5&&canonical(u.s)!==canonical(model))flag='form'
    else flag=proposalRisk(u.s,model,nlp)
    if(!flag)candidates=[...candidates,{text:model,kind:'model'}]
  }
  let best=original,blocked=!!(model&&model!==u.s&&!candidates.some(c=>c.kind==='model'))
  for(let c of candidates){
    if(style){
      const text=adapt(c.text,style,terms)
      if(text!==c.text){
        if(c.kind==='model'&&proposalRisk(u.s,text,nlp)){blocked=true;flag='form';continue}
        c={...c,text}
      }
    }
    if(!c.text||c.text===u.s)continue
    if(!preservesTopics(u,c.text)||!good(row,c.text,plan)||stranded.test(c.text)){
      if(c.kind==='model')flag='form'
      blocked=true
      continue
    }
    const points=score(features,c,plan)+(personalized!==u.s?4:0)
    if(points>best.points)best={...c,points}
  }
  return {...best,blocked,flag,source:u}
}

// Merge only complete adjacent sentences with the same subject and
// parallel complements. Time, negation, numerical or citation changes veto a join.
function parallel(text){
  if(!/^[A-Z][a-z ]+\.$/.test(text)||count(text)>13||
    /\b(?:not|never|no|only|also|first|then|after|before|later|once|always|sometimes|usually|today|yesterday|if|unless|and|or|but|because|when|during|until|while|yet|instead|otherwise)\b/i.test(text))return
  const match=text.match(/^((?:The|This|Our|Your) [a-z-]+ (?:helps|lets|allows|enables|supports|offers|provides|includes|tracks|measures|records|uses|requires|contains|collects|monitors|analyzes|checks|stores|shows|reduces|improves|increases|sends|manages)|(?:We|They|You|Students|Users|Teams|Researchers|Teachers) (?:can|use|need|collect|study|track|measure|record|analyze|review|test|provide|manage)) (.+)\.$/)
  if(!match)return
  let [,prefix,tail]=match
  if(/ (helps|lets|allows|enables)$/.test(prefix)){
    const m=tail.match(/^((?:parents|students|people|users|teachers|teams|companies|employees|researchers|customers|children|us|you|them)(?: to)?) (.+)$/)
    if(!m)return
    prefix+=' '+m[1];tail=m[2]
  }
  if(count(tail)>7||/\b(?:is|are|has|have|was|were|that|which|who|per|each|every)\b/.test(tail))return
  return {prefix,tail}
}
function combine(selected,plan){
  let merged=[]
  for(let i=0;i<selected.length;){
    const first=selected[i],pattern=parallel(first.text)
    const group=[],tails=[]
    if(pattern&&!plan.opts.light&&!(plan.voiceMean&&plan.voiceMean<10)){
      for(const item of selected.slice(i,i+4)){
        const p=parallel(item.text)
        if(item.kind==='model'||!p||p.prefix!==pattern.prefix||tails.includes(p.tail)||item.source.sig.literal.length||
           item.source.sig.hedges.length||item.source.names.length)break
        group.push(item);tails.push(p.tail)
      }
    }
    if(group.length>=2){
      const last=group.at(-1)
      const text=pattern.prefix+' '+(tails.length===2?tails.join(' and '):tails.slice(0,-1).join(', ')+', and '+tails.at(-1))+'.'
      if(count(text)<=plan.target+3){
        merged.push({text,kind:'parallel',source:{from:first.source.from,to:last.source.to,space:last.source.space}})
        i+=group.length;continue
      }
    }
    const pair=merged.at(-1)?.kind!=='rhythm'&&coordinate(first,selected[i+1],plan)
    if(pair){merged.push(pair);i+=2;continue}
    merged.push(first);i++
  }
  return merged
}
export function review(plan,variants,modelText){
  const proposed=(typeof modelText==="string"?modelText:null)?.split('\n')
  const report={...plan.stats,topics:plan.flow.topics,definitions:plan.flow.definitions,passages:[],changed:0,checked:0,retained:0,modelEdits:0,edits:[],flags:[],rejected:0,strength:plan.opts.strength}
  const localSelections=new Map()
  const result=plan.rows.map((row,i)=>{
    if(row.skip)return row.line
    report.checked++
    const passage={line:i,heading:plan.flow.guide.lines[i].heading,paragraph:row.paragraph,edits:[],words:count(row.raw)}
    report.passages.push(passage)
    const suggestion=proposed?.length===plan.rows.length?proposed[i].trim():''
    const masked=protectedText(suggestion,plan.opts.terms)
    const modelUnits=Array.isArray(modelText)?modelText[i]||[]:suggestion?split(masked.text).map(t=>masked.restore(t.trim())):[]
    const selected=row.units.map((u,j)=>{
      const candidates=variants[i][j]
      const model=modelUnits.length===row.units.length?modelUnits[j]:null
      if(model)return select(u,candidates,plan,model)
      if(!localSelections.has(candidates))localSelections.set(candidates,select(u,candidates,plan,null))
      return {...localSelections.get(candidates),source:u}
    })
    for(const {flag,source} of selected)if(flag)report.flags.push({id:flag,from:source.from,to:source.to})
    const changed=combine(selected,plan)
    const text=changed.map(c=>c.text+c.source.space).join('')
    report.rejected+=selected.filter(c=>c.blocked).length
    if(!preserves(row.sig,text,plan.opts.terms)||text===row.raw){
      if(text!==row.raw||selected.some(c=>c.blocked)||suggestion&&suggestion!==row.raw)report.retained++
      return row.line
    }
    report.changed++
    for(const c of changed){
      if(c.kind==='original')continue
      if(c.kind==='model'){report.modelEdits++;passage.neural=(passage.neural||0)+1}
      const {from,to}=c.source
      const src=plan.before.slice(from,to)
      let reason=c.kind
      if(!['voice','parallel','transition','consistency','rhythm'].includes(c.kind)){
        if(tokens(src,intent).length&&tokens(c.text,intent).length)reason='intent'
        else if(correct(src)!==src&&correct(c.text)===c.text)reason='grammar'
        else if(c.source.passive&&!/\b(?:was|were) \w+ by\b/i.test(c.text))reason='active'
        else if(profile(c.text).n>profile(src).n)reason='split'
        else if(tokens(src,boilerplate).length>tokens(c.text,boilerplate).length)reason='filler'
        else if(profile(src).contractions!==profile(c.text).contractions)reason='tone'
      }
      passage.edits.push(reason)
      report.edits.push({from,to,kind:reason,size:c.text.length,linked:['voice','transition','rhythm','consistency','parallel','recast','structure','context','model'].includes(c.kind)||reason==='split'||reason==='active'})
    }
    const left=row.line.indexOf(row.raw)
    return row.line.slice(0,left)+text+row.line.slice(left+row.raw.length)
  }).join('\n')
  return {after:result,report}
}
