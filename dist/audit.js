import {protectedText} from './editor.js'
import {changedSignals} from './meaning.js'

// Compare the current pane to the source, even after a user edits or undoes
// a change. Report differences, never a confidence or authorship score.
function details(s,terms){
  const literals=protectedText(s,terms).parts
  return literals.concat(s.match(/(?:[$€£+\-−<>≤≥≈]\s*)?\d+(?:[.,:/–\-]\d+)*%?|\b(?:zero|one(?! another)|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion)\b/gi)||[])
}
function missing(a,b){
  const remaining=new Map()
  for(const item of b)remaining.set(item,(remaining.get(item)||0)+1)
  const differences=new Set()
  for(const item of a){
    if(remaining.get(item))remaining.set(item,remaining.get(item)-1)
    else differences.add(item)
  }
  return Array.from(differences)
}
export function audit(before,current,terms=[]){
  const original=details(before,terms),revision=details(current,terms)
  const lost=missing(original,revision),added=missing(revision,original)
  const flags=changedSignals(before,current)
  if(lost.length||added.length||original.some((v,i)=>revision[i]!==v))flags.unshift('details')
  return {flags,lost,added}
}
