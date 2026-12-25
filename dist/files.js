import {wordLimit,characterLimit,limitText} from './limits.js'
import {count} from './editor.js'
const limit=10*1024*1024
const validate=text=>{
  if(text.length>characterLimit||count(text)>wordLimit)throw Error('Use up to '+limitText+' per file.')
  if(/[\u0000-\u0008\u000e-\u001f]/.test(text))throw Error('This file contains unreadable text. Try saving it as UTF-8 text.')
  return text
}
async function word(bytes){
  const {unzipSync}=await import('./vendor/zip.js')
  let xml
  try{
    const file=unzipSync(bytes,{filter:entry=>entry.name==='word/document.xml'&&entry.originalSize<=limit})
    xml=new TextDecoder().decode(file['word/document.xml'])
  }catch{}
  if(!xml||/<!DOCTYPE/i.test(xml))throw Error('Could not read the Word document. Use an unprotected .docx file.')
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  if(doc.querySelector('parsererror'))throw Error('This Word document is damaged. Try exporting it again.')
  return Array.from(doc.getElementsByTagNameNS('*','p'),p=>
    Array.from(p.getElementsByTagName('*'),node=>{
      if(node.localName==='t')return node.textContent
      if(node.localName==='tab')return '\t'
      if(node.localName==='br'||node.localName==='cr')return '\n'
      return ''
    }).join('')
  ).join('\n')
}
async function pdf(bytes,onPage){
  const lib=await import('./vendor/pdf.min.mjs')
  lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href
  const task=lib.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,stopAtErrors:true})
  try{
    const doc=await task.promise
    if(doc.numPages>80)throw Error('Choose a PDF of up to 80 pages and 10,000 words.')
    const pages=[]
    for(let i=1;i<=doc.numPages;i++){
      onPage('Reading page '+i+' of '+doc.numPages+'…')
      const page=await doc.getPage(i), content=await page.getTextContent()
      let lastY=null,lastX=0,line='',lines=[]
      function flush(gap=false){
        if(line.trim())lines.push(line.trim())
        if(gap)lines.push('')
        line=''; lastX=0
      }
      for(const item of content.items){
        if(typeof item.str!=='string')continue
        const y=item.transform[5],x=item.transform[4],height=Math.max(7,item.height||10)
        if(lastY!==null&&Math.abs(y-lastY)>height*.55)flush(Math.abs(y-lastY)>height*1.7)
        if(lastX&&x-lastX>height*.16&&!line.endsWith(' '))line+=' '
        line+=item.str;lastX=x+item.width;lastY=y
        if(item.hasEOL)flush()
      }
      flush()
      const text=lines.join('\n').replace(/([a-z])-\n(?=[a-z])/g,'$1').replace(/([^\n])\n(?=[^\n•])/g,'$1 ').trim()
      if(text)pages.push(text)
      page.cleanup()
      validate(pages.join('\n\n'))
    }
    if(!pages.length)throw Error('No selectable text found. Use a text-based PDF or paste text from OCR.')
    return pages.join('\n\n')
  }finally{await task.destroy()}
}
export async function readDraft(file,onPage=()=>{}){
  if(file.size>limit)throw Error('Choose a file smaller than 10 MB.')
  if(!file.size)throw Error('This file is empty.')
  const ext=file.name.split('.').pop().toLowerCase()
  const data=new Uint8Array(await file.arrayBuffer())
  let text=''
  if(ext==='docx')text=await word(data)
  else if(ext==='pdf')text=await pdf(data,onPage)
  else if(['txt','md'].includes(ext)){
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(data)}
    catch{throw Error('Save your document as UTF-8 text and try again.')}
  }else throw Error('Choose a TXT, MD, DOCX or text-based PDF file.')
  text=validate(text.replace(/\r\n?/g,'\n').trim())
  if(!count(text))throw Error('This file contains no readable words.')
  return text
}
