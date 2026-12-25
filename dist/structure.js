// Keep structural lines out of both rewriting and neighboring model context.
const referenceTitle=/^(?:references(?: cited)?|works cited|bibliography|literature cited|sources)$/i
const sectionTitle=/^(?:abstract|summary|executive summary|introduction|background|related work|literature review|method(?:s|ology)?|materials and methods|experimental (?:design|setup|results)|results(?: and discussion)?|findings|discussion|limitations(?: and future work)?|future work|conclusions?|acknowledg(?:e)?ments?|appendix(?: [A-Z])?|appendices|supplementary (?:materials?|information)|author contributions|funding|conflicts? of interest)$/i
const structural=/^(?:[-*+•]\s+|\d+[.)]\s+|[a-zA-Z][.)]\s+|>|\||https?:\/\/|\[\d+\]\s|[-=]{3,}|(?:figure|table|fig\.)\s+[\dIVX]+[.:\s])/i
export function structure(){
  let fence='',references=false
  return line=>{
    const marker=line.match(/^`{3,}|^~{3,}/)?.[0]
    if(fence){
      if(marker?.startsWith(fence)&&!line.slice(marker.length).trim())fence=''
      return {skip:true}
    }
    if(marker){fence=marker;return {skip:true}}
    const title=line.replace(/^#{1,6}\s+/,'').replace(/^(?:[IVXLCDM]+[.)]|\d+(?:\.\d+)*[.)]?)\s+/i,'').replace(/[:.]$/,'').trim()
    if(/^#{1,6}\s+/.test(line)||referenceTitle.test(title)||sectionTitle.test(title)&&(!/[.]$/.test(line)||references)){
      references=referenceTitle.test(title)
      return {skip:true,heading:title.slice(0,90)}
    }
    if(references||!line||structural.test(line)||/\t.*\t|[\uE000\uE001]/.test(line))return {skip:true}
    return {}
  }
}
