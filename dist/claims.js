// Compare the role of a value, not just its digits. Keep this pass cheap
// enough to run against the current output, including manual corrections.
const numberRole=/\b(?:by|to|from|within|under|over|up to|at least|at most|more than|less than|fewer than|between|around|nearly|exactly|about|approximately|before|after|below|above|until)\s+[$£€]?\d+(?:[.,]\d+)*%?/gi
const anchors=[
 ['bindings',numberRole],
 ['dates',/\b(?:morning|afternoon|evening|overnight|night|already|yet to|eventually|previously|recently|twice|once|daily|weekly|monthly|annually|hourly|per day|per month|per week)\b/gi],
 ['participants',/\b(?:undergraduate|graduate|postgraduate|doctoral|domestic|international|adult|pediatric|adolescent|anonymous|identified|employed|unemployed|private|public|urban|rural|male|female|experimental|control)\b/gi],
 ['measurement',/\b(?:average|mean|median|mode|maximum|minimum|absolute|relative|annualized|cumulative|net|gross|total|percentage points?|statistically|clinically|simulated|empirical|synthetic|observed data|training data|test data|testing data|validation data|incoming|outgoing|inbound|outbound)\b/gi],
 ['qualifier',/\b(?:successfully|unsuccessfully|publicly|privately|independently|entirely|fully|partially|permanently|temporarily|directly|indirectly|automatically|manually|randomly|blindly|consistently|preliminary|unexpectedly|exclusively|necessarily|theoretically|in fact)\b/gi],
 ['polarity',/\b(?:consistent|inconsistent|stable|unstable|compatible|incompatible|reversible|irreversible|sufficient|insufficient|dependent|independent|intentional|unintentional|permitted|prohibited|reduction|decline|improvement|deterioration|degradation|benefit|harm|consent|refusal)\b/gi],
 ['evidence',/\b(?:reported|confirmed|verified|assumed|predicted|hypothesized|proposed|claimed|asserted|established|speculated|concluded|observed|demonstrated|denied|alleged|suspected)\b/gi]
]
function keys(s,re){
  return Array.from(s.matchAll(re),m=>m[0].toLowerCase().replace(/^approximately /,'about ')).sort().join('|')
}
export function claimDifferences(a,b){
  const diffs=[]
  for(const [id,rx] of anchors)if(keys(a,rx)!==keys(b,rx))diffs.push(id)
  return diffs
}
const words=s=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
const stem=s=>s.replace(/ies$/,'y').replace(/(?<!s)s$/,'')
const nouns=d=>d.match('#Noun').out('array').flatMap(words).map(stem)
const ignore=new Set('it they he she that this you we us them me i his her our their its my your one there all both every each some other than what which when where why how who'.split(' '))
const equivalence=[
 'answer response','laboratory lab','child kid','assistance help','person people individual'
]
const synonyms=new Map(equivalence.flatMap(group=>group.split(' ').map(w=>[w,group])))
function missing(left,right){
  return left.filter(w=>!ignore.has(w)&&!right.has(w)&&!synonyms.get(w)?.split(' ').some(t=>right.has(t)))
}
function predicates(doc){
  return doc.match('#Verb').out('array').flatMap(words)
    .filter(s=>!/^(?:am|is|are|was|were|be|being|been|did|does|do|has|had|have|may|might|can|could|will|would|shall|should|must|to|not|t|re|ve|ll)$/.test(s))
}
export function canonical(s){
  return s.toLowerCase().replace(/\b(?:made (?:a|the) decision to|decided to)\b/g,'decide')
    .replace(/\b(?:conducted|performed|carried out) an analysis of\b|\banaly[sz]ed\b/g,'analyze')
    .replace(/\b(?:conducted|performed|carried out) a review of\b|\b(?:reviewed|checked|examined)\b/g,'review')
    .replace(/\b(?:utilized|used|employed)\b/g,'use')
    .replace(/\b(?:revise|update)\b/g,'revise').replace(/\b(?:complete|finish)\b/g,'finish')
    .replace(/\b(?:submitted|sent in)\b/g,'submit')
    .replace(/\b(?:written|wrote)\b/g,'write')
    .replace(/\b(?:did not|didn['’]t|does not|doesn['’]t)\b/g,'not')
}
// A replacement subject or action can hide inside an otherwise unchanged
// sentence. Compare both directions so removing filler alone is allowed.
export function contentRisk(a,b,left,right){
  const old=new Set(words(a).map(stem)),next=new Set(words(b).map(stem))
  const removed=missing(nouns(left),next),added=missing(nouns(right),old)
  if(removed.length&&added.length)return 'participants'
  const canonA=canonical(a),canonB=canonical(b)
  if(canonA!==canonB){
    const aSet=new Set(words(canonA)),bSet=new Set(words(canonB))
    const differs=(doc,src,dest)=>predicates(doc).some(w=>{
      const verb=canonical(w)
      return src.has(verb)&&!dest.has(verb)
    })
    // Multiword actions can be expressed as a noun plus a light verb.
    // In that case compare the verb in the normalized form as well.
    const altered=(doc,src,dest)=>differs(doc,src,dest)||
      ['analyze','decide','review','submit'].some(w=>src.has(w)&&!dest.has(w))
    if(altered(left,aSet,bSet)&&altered(right,bSet,aSet))return 'action'
  }
  // Preserve the order of repeated entities attached to separate numbers.
  if((a.match(/\d+(?:[.,]\d+)?/g)||[]).length>=2){
    const order=t=>words(t).map(stem).filter(w=>old.has(w)&&next.has(w)&&!ignore.has(w)&&!/^(?:a|the|an|at|of|by|and|in|on|for|with|to)$/.test(w))
    const x=order(a),y=order(b)
    if(x.join('|')!==y.join('|')&&x.sort().join('|')===y.sort().join('|'))return 'bindings'
  }
  return null
}
