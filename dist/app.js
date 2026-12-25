import {traits,preferences,describe,modelVoice,suggestions} from './voice.js'
import {wordLimit,characterLimit,limitText} from './limits.js'
import {audit} from './audit.js'
import {labels} from './meaning.js'
import icons from './vendor/icons.js'
function icon(id){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+icons[id]+'</svg>'}
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i))

import {profile,count,generate,modelStatus,modelConfig} from './editor.js'
import {diffWordsWithSpace} from './vendor/diff.js'
const $=id=>document.getElementById(id)
const draft=$('draft'),result=$('result'),modal=$('modal'),body=$('body')
const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const get=(key,init)=>{try{return JSON.parse(localStorage.getItem('wing:'+key))??init}catch{return init}}
const set=(key,value)=>{try{localStorage.setItem('wing:'+key,JSON.stringify(value));return true}catch{return false}}
let timer,tone='Natural',sample='',entries=get('history',[]),options=get('options',{terms:[],remember:true,light:false,model:true})
const storedVoice=get('voice',{})
let overrides=preferences(storedVoice.style),style={...overrides},paused=storedVoice.paused===true
let rememberVoice=!!describe(style),lastRun
function voiceState(){
  $('voice').setAttribute('aria-pressed',String(!paused&&!!describe(style)))
  $('voice').title=paused?'My voice is paused':describe(style)||'Set writing preferences'
}
voiceState()
let revision=null,groups=[],controller=null,available='unavailable',lastClear
modelStatus().then(state=>available=state)
import * as qwen from './qwen.js'
let dedicated=get('qwen',false),setup=null
import * as remote from './api.js'
let api=null,probe=null
const providerTabs=online=>'<div class="modelTabs" role="group" aria-label="Model source">'+
  '<button id="localTab" aria-pressed="'+!online+'">On device · Qwen</button>'+
  '<button id="apiTab" aria-pressed="'+online+'">API</button></div>'
function bindTabs(){
  $('localTab').onclick=()=>{if(!setup){stopTest();modelDialog()}}
  $('apiTab').onclick=()=>{if(!setup)apiDialog()}
}
function stopTest(){
  probe?.abort()
  probe=null
  if($('apiKey'))$('apiKey').value=''
}
function disconnect(){
  api=null
  stopTest()
  modelLabel()
  modal.close()
  toast('API key cleared. On-device editing is active.')
}
function apiDialog(){
  stopTest()
  const list=Object.entries(remote.providers).map(([value,{name}])=>'<option value="'+value+'">'+name+'</option>').join('')
  dialog('AI model',providerTabs(true)+'<div class="apiSettings">'+
    (api?'<div class="currentApi"><div><strong>'+safe(remote.providers[api.provider].short)+' API selected</strong><div>'+safe(api.model)+' · '+safe(api.host)+'</div></div><button class="small" id="disconnectApi">Disconnect</button></div>':'')+
    '<p>'+(api?'Enter a new key to replace this connection.':'Use your own key for this tab. You’ll review the destination before sending text.')+'</p>'+
    '<label for="provider">Provider</label><select id="provider">'+list+'</select>'+
    '<div id="customField" hidden><label for="baseUrl">API base URL</label><input type="url" id="baseUrl" maxlength="400" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://provider.example/v1">'+
    '<div class="meta">Requires HTTPS, Bearer authentication, Chat Completions and browser access (CORS). Only use an endpoint you trust.</div></div>'+
    '<label for="modelId">Model ID</label><input id="modelId" autocapitalize="off" autocomplete="off" maxlength="180" spellcheck="false" placeholder="Enter the provider’s model ID">'+
    '<label for="apiKey">API key</label><input type="password" autocomplete="off" autocapitalize="off" spellcheck="false" id="apiKey" maxlength="2048" placeholder="Paste your provider’s key">'+
    '<div class="apiDestination" id="destination"></div>'+
    '<div class="meta">Use a restricted key on a trusted device. Your browser sends it directly to the provider. Disconnect or reload to clear it. Provider charges may apply.</div>'+
    '<div id="probeNote" role="status"></div>'+
    '<div class="row"><button class="small" id="testApi">Test connection</button><button class="primary" id="applyApi">Use API</button></div>'+
    '<div class="meta">Testing sends one short message without your draft. Change Focused or Full coverage in Rewrite settings.</div></div>')
  bindTabs()
  const provider=$('provider'),base=$('baseUrl'),model=$('modelId'),key=$('apiKey'),note=$('probeNote'),test=$('testApi'),apply=$('applyApi')
  if(api){
    provider.value=api.provider
    if(api.provider==='custom')base.value=api.url
    $('disconnectApi').onclick=disconnect
  }
  function invalidate(){
    probe?.abort();probe=null
    test.textContent='Test connection';apply.disabled=false
    note.textContent='';note.classList.remove('success')
  }
  function destination(){
    try{$('destination').textContent='Destination · '+remote.endpoint(provider.value,base.value)}
    catch{$('destination').textContent='Enter a trusted HTTPS endpoint before adding a key.'}
  }
  function select(){
    invalidate()
    model.value=remote.providers[provider.value].model
    key.value=''
    $('customField').hidden=provider.value!=='custom'
    destination()
  }
  select()
  if(api)model.value=api.model
  provider.onchange=select
  base.oninput=()=>{invalidate();key.value='';destination()}
  key.oninput=model.oninput=invalidate
  function read(){
    try{return remote.connection(provider.value,base.value,model.value,key.value)}
    catch(e){note.textContent=e.message}
  }
  test.onclick=async()=>{
    if(probe){invalidate();return}
    const config=read()
    if(!config)return
    const check=probe=new AbortController()
    test.textContent='Cancel test'
    apply.disabled=true
    note.classList.remove('success')
    note.textContent='Checking '+config.host+'…'
    try{
      await remote.testConnection(config,check.signal)
      if(!check.signal.aborted){
        note.classList.add('success')
        note.textContent='Connection successful. The model returned a response.'
      }
    }catch(e){if(!check.signal.aborted)note.textContent=e.message}
    finally{if(probe===check){probe=null;test.textContent='Test connection';apply.disabled=false}}
  }
  apply.onclick=()=>{
    const config=read()
    if(!config)return
    api=config
    key.value=''
    modelLabel()
    modal.close()
    toast(remote.providers[api.provider].short+' API selected for this tab.')
  }
}
modal.addEventListener('close',stopTest)
window.addEventListener('pagehide',()=>{
  if(api)controller?.abort()
  if($('apiKey')||$('sendDraft'))modal.close()
  stopTest();api=null;modelLabel()
})

function authorizeDraft(config,plan,coverage){
  const sentences=plan.batches.flat()
  const service=remote.providers[config.provider].short
  dialog('Send this draft?', '<div class="sendPreview"><strong>'+safe(service)+' · '+safe(config.model)+'</strong>'+
    '<div class="apiDestination">'+safe(config.url)+'</div></div>'+
    '<p>'+(coverage==='focused'?'Focused':'Full')+' review will send '+quantity(sentences.length,'sentence')+' in up to '+quantity(plan.batches.length,'request')+'. The provider may charge you and may retain the text.</p>'+
    '<details class="why"><summary>Review text to send</summary><ol>'+
    sentences.map(({current})=>'<li>'+safe(current)+'</li>').join('')+'</ol></details>'+
    '<p class="meta">Requests include your editing preferences and any protected wording in those sentences. Your writing sample stays here. Canceling cannot recall a sent request.</p>'+
    '<div class="row"><button class="small" id="rulesOnce">Use local rules</button><button id="sendDraft" class="primary">Send to '+safe(service)+'</button></div>')
  return new Promise(resolve=>{
    let action='cancel'
    modal.addEventListener('close',()=>resolve(action),{once:true})
    $('sendDraft').onclick=()=>{action='send';modal.close()}
    $('rulesOnce').onclick=()=>{action='local';modal.close()}
  })
}

function modelLabel(){
  const service=api?remote.providers[api.provider].short:''
  $('privacy').innerHTML=api?icon('info')+'API review · '+safe(api.host)+' · Confirmation required':icon('lock-keyhole')+'Your text stays on this device'
  $('privacy').classList.toggle('external',!!api)
  $('qwen').querySelector('span').textContent=api?service+' API':dedicated?'Qwen 1.5B':'AI model'
  $('qwen').classList.toggle('enabled',!!api||dedicated)
  $('qwen').title=api?'Manage API or switch to Qwen':dedicated?'Manage Qwen 2.5 on this device':'Choose Qwen or an API provider'
}
modelLabel()
function selectModel(enabled){
  if(enabled)api=null
  dedicated=enabled
  set('qwen',enabled&&!qwen.transient())
  modelLabel()
}
const coveragePicker='<h3>Model coverage</h3><div class="coverage" role="group" aria-label="Model coverage">'+
  '<button data-coverage="focused"><strong>Focused</strong><span>Up to 3 priority passages</span></button>'+
  '<button data-coverage="full"><strong>Full</strong><span>Every eligible passage</span></button></div>'+
  '<p class="meta">Local rules check the entire draft. Focused gives priority to dense sentences, repetition and wordy phrases. Full can take hours with local models or use more paid API requests.</p>'
function setupCoverage(save){
  const buttons=body.querySelectorAll('[data-coverage]')
  function select(value){
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.coverage===value))
  }
  select(options.coverage||'full')
  for(const b of buttons)b.onclick=()=>{
    select(b.dataset.coverage)
    if(save){
      options.coverage=b.dataset.coverage
      set('options',options)
    }
  }
}
async function modelDialog(message=''){
  dialog('AI model',providerTabs(false)+'<p id="checking">Checking this browser…</p>')
  bindTabs()
  const check=$('checking')
  const saved=qwen.ready()?!qwen.transient():!!(await qwen.cached())
  if(!modal.open||!check.isConnected)return
  const loaded=dedicated&&(qwen.ready()||qwen.transient()||saved)
  if(!loaded&&dedicated)selectModel(false)
  const active=loaded&&!api
  const status=loaded&&api?'Ready to resume on this device':active?(qwen.transient()?'Active for this tab only. The browser couldn’t save the model.':'Active on this device'):saved?'Saved on this device':'Optional download · 1.12 GB'
  dialog('AI model',providerTabs(false)+
    (api?'<div class="currentApi"><span>'+safe(remote.providers[api.provider].short)+' API is selected</span><button class="small" id="localOnly">'+(loaded?'Use Qwen':'Disconnect API')+'</button></div>':'')+
    '<div class="modelCard">'+icon('sparkles')+'<div><strong>Qwen2.5 1.5B Instruct</strong><div class="meta">'+status+'</div></div></div>'+
    '<p>Qwen revises short passages on this device. Paperwing checks each sentence against your original.</p>'+coveragePicker+
    '<p class="meta">Use Finish now to review completed suggestions and let local rules finish the rest. Matching requests can reuse results for five minutes. A desktop with several GB of free memory is best.</p>'+
    (!loaded&&!saved?'<p class="meta">Download from <a href="'+qwen.modelURL+'" rel="noreferrer" target="_blank">Hugging Face</a> or import the same GGUF file. Paperwing verifies the file before loading it.</p>':'')+
    '<div id="setupNote" role="status"></div><progress id="meter" max="1" hidden aria-label="Model setup"></progress>'+
    '<div class="row" id="choices">'+(saved?'<button class="small" id="removeModel">Remove file</button>':'')+
    (loaded&&api?'':active?'<button class="small" id="disableModel">Turn off Qwen</button><button class="primary" id="doneModel">Done</button>':
    (saved?'':'<button class="small" id="chooseModel">Import GGUF</button><input hidden type="file" accept=".gguf" id="modelFile">')+
    '<button class="primary" id="enableModel">'+(saved?'Enable Qwen':'Download &amp; enable')+'</button>')+
    '</div><div class="row" id="cancelRow" hidden><button class="small" id="cancelSetup">Cancel setup</button></div>')
  bindTabs()
  $('localOnly')?.addEventListener('click',disconnect)
  setupCoverage(true)
  $('setupNote').textContent=message
  $('doneModel')?.addEventListener('click',()=>modal.close())
  $('disableModel')?.addEventListener('click',()=>{
    qwen.unload();selectModel(false);modelDialog('Qwen is off. Your previous editing settings apply.')
  })
  $('removeModel')?.addEventListener('click',async()=>{
    selectModel(false)
    $('choices').hidden=true
    try{await qwen.remove();if(modal.open&&$('choices'))modelDialog('Model file removed.')}
    catch{if(modal.open&&$('choices'))modelDialog('Could not clear the file. Check your browser storage settings.')}
  })
  $('enableModel')?.addEventListener('click',()=>start(saved?'cache':'download'))
  $('chooseModel')?.addEventListener('click',()=>$('modelFile').click())
  $('modelFile')?.addEventListener('change',e=>{if(e.target.files[0])start(e.target.files[0])})
  async function start(source){
    if(setup)return
    $('apiTab').disabled=$('localTab').disabled=true
    if($('localOnly'))$('localOnly').disabled=true
    const ctrl=setup=new AbortController()
    const meter=$('meter'),note=$('setupNote')
    $('choices').hidden=true
    $('cancelRow').hidden=false
    $('cancelSetup').onclick=()=>ctrl.abort()
    const progress=(stage,ratio)=>{
      note.textContent=stage+(ratio==null?'…':' · '+(ratio*100).toFixed(1)+'%')
      meter.hidden=false
      if(ratio==null)meter.removeAttribute('value')
      else meter.value=ratio
    }
    let msg=''
    try{
      progress('Opening model')
      await qwen.prepare(source,ctrl.signal,progress)
      ctrl.signal.throwIfAborted()
      selectModel(true)
      msg='Ready. Choose a tone and click Humanize.'
    }catch(e){
      if(e.message==='integrity'&&saved)await qwen.remove().catch(()=>{})
      msg=ctrl.signal.aborted?'Setup canceled.':e.message==='integrity'?'File verification failed. Use the exact Q4_K_M file linked above.':
          ['runtime','timeout'].includes(e.message)?'Qwen could not start. Try closing other tabs or using a desktop with more free memory.':
          'Could not load the file. Use the Hugging Face link to download it, then choose Import GGUF.'
    }finally{
      setup=null
      if(modal.open&&note.isConnected)modelDialog(msg)
    }
  }
}
modal.addEventListener('close',()=>setup?.abort())


const depths={Light:'Tidy grammar and word choice while keeping sentence structure.',Balanced:'Smooth transitions, combine short sentences and match spelling across paragraphs.',Deep:'Also vary repeated openings and restructure longer sentences. Review nuanced claims carefully.'}
options.strength=options.light?'Light':Object.hasOwn(depths,options.strength)?options.strength:'Balanced'
const setDepthLabel=()=>{$('strength').querySelector('span').textContent=options.strength}
setDepthLabel()
const kept=new Set()
function updateLock(){
  const phrase=draft.value.slice(draft.selectionStart,draft.selectionEnd).trim()
  const selected=!!phrase&&document.activeElement===draft
  $('keep').hidden=!selected&&!kept.size
  $('strength').hidden=selected
  $('keep').querySelector('span').textContent=selected?(kept.has(phrase)?'Unlock':'Keep wording'):kept.size
  $('keep').title=selected?'Protect this wording for the current draft':'View protected wording'
  $('keep').setAttribute('aria-label',selected?$('keep').querySelector('span').textContent:'Review protected wording')
}
draft.addEventListener('select',updateLock)
draft.addEventListener('selectionchange',updateLock)
$('keep').onmousedown=e=>e.preventDefault()
$('keep').onclick=()=>{
  const phrase=draft.value.slice(draft.selectionStart,draft.selectionEnd).trim()
  if(phrase){
    if(phrase.length>4000)return toast('Select a shorter section of up to 4,000 characters.')
    if(kept.has(phrase))kept.delete(phrase)
    else {
      if(kept.size>=20)return toast('You can protect up to 20 passages in one draft.')
      kept.add(phrase)
      toast('Matching text will stay as written in this draft.')
    }
    draft.setSelectionRange(draft.selectionEnd,draft.selectionEnd)
    updateLock()
  }else if(kept.size){
    dialog('Protected wording','<p>These passages stay as written in this draft. Select a passage to unlock it.</p>'+Array.from(kept,(v,i)=>'<button class="menu-item locked" data-id="'+i+'">'+safe(v)+'</button>').join(''))
    body.querySelectorAll('.locked').forEach(b=>b.onclick=()=>{kept.delete(Array.from(kept)[+b.dataset.id]);modal.close();updateLock()})
  }
}
const reasons={voice:'Matched your writing preferences',transition:'Smoothed a transition between ideas',rhythm:'Varied repeated sentence openings',consistency:'Matched spelling across the draft or voice sample',recast:'Reorganized the sentence for flow',grammar:'Corrected grammar or spacing',context:'Simplified the phrasing for this tone',parallel:'Combined repeated sentence openings',structure:'Restructured a sentence',intent:'Kept the research aim explicit',active:'Put the person or team performing the action first',split:'Split a long sentence',filler:'Shortened a stock phrase',tone:'Adjusted formality',wording:'Revised word choice',minimal:'Made a light wording edit',model:'Rephrased with the selected model'}

function toast(text){
  clearTimeout(timer)
  $('toast').textContent=text
  $('toast').classList.add('show')
  timer=setTimeout(()=>$('toast').classList.remove('show'),3450)
}
function words(n){return n.toLocaleString('en-US')+(n===1?' word':' words')}
function themeIcon(){
  const dark=document.documentElement.classList.contains('dark')
  $('theme').innerHTML=icon(dark?'sun':'moon')
  $('theme').setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode')
}
themeIcon()
$('theme').onclick=()=>{
  const dark=document.documentElement.classList.toggle('dark')
  try{localStorage.paperTheme=dark?'dark':'light'}catch{}
  themeIcon()
}
$('home').onclick=()=>draft.focus()
function choose(t){
  tone=t
  document.querySelectorAll('[data-tone]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tone===tone)))
}
document.querySelectorAll('[data-tone]').forEach(b=>b.onclick=()=>choose(b.dataset.tone))
function outputState(){
  const valid=!!result.value.trim()
  $('outcount').textContent=words(count(result.value))
  $('stats').hidden=$('compare').hidden=!valid
  $('copy').disabled=$('download').disabled=!valid
  result.readOnly=!revision
}
function showChanges(on){
  result.hidden=on
  $('changes').hidden=!on
  $('compare').textContent=on?'Edit text':'Show edits'
  $('compare').setAttribute('aria-pressed',String(on))
}
function inputState(){
  for(const text of kept)if(!draft.value.includes(text))kept.delete(text)
  updateLock()
  const n=count(draft.value)
  $('start').hidden=!!draft.value
  $('count').textContent=n.toLocaleString('en-US')+' / '+wordLimit.toLocaleString('en-US')+' words'
  $('count').classList.toggle('warning',n>wordLimit)
  $('clear').disabled=!draft.value
  if(revision&&draft.value!==revision.before){
    revision=null;result.value='';groups=[];showChanges(false);outputState()
  }
}
draft.oninput=inputState
inputState()
function remember(){
  if(!options.remember||!revision||!result.value.trim())return
  revision.after=result.value
  entries=[revision,...entries.filter(e=>e.time!==revision.time)].slice(0,15)
  if(!set('history',entries))toast('Storage full. History is only available until you close this tab.')
}
result.oninput=()=>{if(revision)revision.manual=true;groups=[];outputState();remember()}
$('sample').onclick=()=>{
  draft.value="In order to understand how students manage deadlines, we conducted an analysis of 120 study plans. We checked the dates. We reviewed the submission logs.\n\nIn addition to this, we utilized a second dataset to compare the submission logs from the spring and autumn terms.\n\nThe data set suggests that students who reviewed their study plans on a weekly basis may have missed fewer deadlines. However, the results do not establish a causal link."
  inputState()
}
$('clear').onclick=()=>{
  if(!draft.value)return
  lastClear={text:draft.value,revision,kept:[...kept]}
  draft.value='';inputState();draft.focus()
  toast('Cleared. Press Ctrl or ⌘ + Z to restore.')
}
draft.onkeydown=e=>{
  if(reading||controller)return
  if(!(e.ctrlKey||e.metaKey))return
  if(e.key==='Enter'){e.preventDefault();$('go').click()}
  if(e.key.toLowerCase()==='z'&&!draft.value&&lastClear){
    e.preventDefault();draft.value=lastClear.text
    for(const phrase of lastClear.kept||[])kept.add(phrase)
    if(lastClear.revision)restore(lastClear.revision)
    lastClear=null;inputState()
  }
}
$('paste').onclick=async()=>{
  try{
    const content=await navigator.clipboard.readText()
    if(!content.trim())throw Error()
    if(reading||controller||draft.value)return
    draft.value=content;inputState();draft.focus()
  }catch{draft.focus();toast('Paste directly in the text box using Ctrl or ⌘ + V.')}
}
let reading=false
const left=document.querySelector('.left')
const upload=$('upload')
$('file').onchange=e=>{
  const file=e.target.files?.[0]
  e.target.value=''
  if(file)loadFile(file)
}
upload.onclick=()=>$('file').click()
left.ondragover=e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  if(!controller&&!reading&&!draft.value)left.classList.add('dragging')
}
left.ondragleave=e=>{if(!left.contains(e.relatedTarget))left.classList.remove('dragging')}
left.ondrop=e=>{
  left.classList.remove('dragging')
  if(!e.dataTransfer.files.length)return
  e.preventDefault()
  if(e.dataTransfer.files.length!==1)return toast('Drop one file at a time.')
  loadFile(e.dataTransfer.files[0])
}
async function loadFile(file){
  if(reading||controller)return
  if(draft.value)return toast('Clear the current draft before loading a file.')
  reading=true
  draft.readOnly=true
  const buttons=[upload,$('paste'),$('sample'),$('go'),document.querySelector('.history')]
  buttons.forEach(b=>b.disabled=true)
  const label=document.createElement('span')
  label.setAttribute('role','status')
  label.textContent='Reading your file…'
  $('start').classList.add('reading')
  $('start').append(label)
  for(const b of [upload,$('paste'),$('sample')])b.hidden=true
  try{
    const {readDraft}=await import('./files.js')
    const text=await readDraft(file,msg=>label.textContent=msg)
    draft.value=text;inputState();draft.scrollTop=0
    toast('Imported '+words(count(text))+'. Check the text, then select Humanize.')
  }catch(e){
    const message=/^(This |Choose |No selectable|Save your|Could not read|Use )/.test(e.message)?e.message:'Could not open the file. Use a readable, unprotected document.'
    toast(message)
  }finally{
    label.remove()
    $('start').classList.remove('reading')
    for(const b of [upload,$('paste'),$('sample')])b.hidden=false
    buttons.forEach(b=>b.disabled=false)
    reading=false;draft.readOnly=false;inputState()
  }
}


$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(result.value);toast('Copied to clipboard')}
  catch{showChanges(false);result.select();toast('Text selected. Use Ctrl or ⌘ + C to copy.')}
}
$('download').onclick=()=>{
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([result.value],{type:'text/plain;charset=utf-8'}))
  a.href=url;a.download='Paperwing-'+revision.tone+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function restore(item){
  if(item.before!==draft.value)kept.clear()
  revision={...item};choose(item.tone)
  draft.value=item.before;result.value=item.after;groups=[]
  showChanges(false);inputState();outputState();result.scrollTop=draft.scrollTop=0
}
function busy(on){
  draft.readOnly=result.readOnly=on
  for(const b of document.querySelectorAll('.tools button,.actions .history,#strength,#keep,#clear,#paste,#sample,#upload,#compare,#stats,#download,#copy'))b.disabled=on
  $('go').innerHTML=on?'Cancel':icon('wand-sparkles')+'Humanize'
  $('right').classList.toggle('reviewing',on)
  $('progress').hidden=!on
  $('stats').hidden=$('compare').hidden=on
  result.hidden=on
  if(!on){inputState();outputState()}
}
const stages=[...$('progress').querySelectorAll('.stage')]
function displayPhase(active,description){
  stages.forEach((el,i)=>{
    el.className='stage'+(i<active?' done':i===active?' active':'')
    el.querySelector('.indicator').innerHTML=i<active?icon('check'):''
    if(i>=active)el.querySelector('.progressInfo').textContent=i===active?description:''
  })
  $('outcount').textContent='Step '+(active+1)+' of 3'
}
function step(worker,message,signal){
  return new Promise((resolve,reject)=>{
    const finish=(fn,data)=>{
      clearTimeout(timeout)
      signal.removeEventListener('abort',cancel)
      worker.onmessage=worker.onerror=null
      fn(data)
    }
    const cancel=()=>finish(reject,signal.reason)
    const timeout=setTimeout(()=>finish(reject,Error('This passage took too long. Try a shorter excerpt.')),90000)
    signal.addEventListener('abort',cancel,{once:true})
    worker.onmessage=({data})=>data.error?finish(reject,Error('Unable to review this draft.')):finish(resolve,data)
    worker.onerror=()=>finish(reject,Error('Unable to start the editor. Reload the page and try again.'))
    if(signal.aborted)cancel()
    else worker.postMessage(message)
  })
}
// Allow each visible step to be read, even for short drafts. Real work can
// take longer. The next step always waits for the previous result.
function readableFrame(from,signal){
  const remaining=Math.max(0,650-(performance.now()-from))
  return new Promise((resolve,reject)=>{
    const abort=()=>{clearTimeout(id);reject(signal.reason)}
    const id=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},remaining)
    if(signal.aborted)abort()
    else signal.addEventListener('abort',abort,{once:true})
  })
}
async function optionalModel(before,params,stats,signal,config,plan){
  if(params.dedicated||params.remote){
    const run=new AbortController(),start=performance.now()
    const cancel=()=>run.abort()
    const button=$('finishLocal')
    button.hidden=false
    button.onclick=()=>run.abort('finish')
    signal.addEventListener('abort',cancel,{once:true})
    const clock=setInterval(()=>{
      const elapsed=Math.floor((performance.now()-start)/1000)
      $('outcount').textContent='Step 2 of 3 · '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0')
    },1000)
    try{
      if(params.remote)return await remote.propose(config,plan,stats.segments,params,run.signal,stage=>{
        stages[1].querySelector('.progressInfo').textContent=stage
      })
      return await qwen.propose(stats.segments,{...params,guide:stats.guide},run.signal,(stage,ratio)=>{
        stages[1].querySelector('.progressInfo').textContent=stage+(ratio==null?'…':' · '+Math.round(ratio*100)+'%')
      })
    }catch(e){
      signal.throwIfAborted()
      if(run.signal.aborted)return {output:null,skipped:true,attempted:0}
      throw e
    }finally{
      button.hidden=true
      button.onclick=null
      clearInterval(clock)
      signal.removeEventListener('abort',cancel)
    }
  }
  if(!params.model)return null
  available=await modelStatus()
  if(available!=='available'||signal.aborted)return null
  const local=new AbortController()
  const cancel=()=>local.abort()
  signal.addEventListener('abort',cancel,{once:true})
  const stop=setTimeout(()=>local.abort('timeout'),60000)
  try{
    stages[1].querySelector('.progressInfo').textContent='Reviewing the phrasing with the on-device model…'
    const diagnosis={documentTopics:stats.guide.summary,longSentences:stats.long,repeatedOpenings:stats.repeated,passiveConstructions:stats.passive}
    const output=await generate(stats.segments,{...params,diagnosis,guide:stats.guide},local.signal)
    stats.limited=local.signal.reason==='timeout'
    return output
  }catch{return null}
  finally{clearTimeout(stop);signal.removeEventListener('abort',cancel)}
}
const quantity=(n,singular,plural=singular+'s')=>n.toLocaleString('en-US')+' '+(n===1?singular:plural)
$('go').onclick=async()=>{
  if(controller){controller.abort();return}
  if(setup)return toast('Finishing model setup. Try again shortly.')
  const before=draft.value
  const n=count(before)
  if(!n||n>wordLimit||before.length>characterLimit){
    draft.focus()
    return toast(!n?'Enter an English draft, upload a file or try the sample.':'Use up to '+limitText+' per draft.')
  }
  const terms=[...new Set([...options.terms,...Array.from(kept).flatMap(t=>t.split('\n').map(p=>p.trim()).filter(Boolean))])]
  const styleHint=paused?'':describe(style)
  const config=api
  const params={...options,tone,style:styleHint?style:null,styleHint,sample:'',terms,dedicated:dedicated&&!config,remote:!!config,model:!!config||options.model}
  controller=new AbortController()
  const signal=controller.signal
  window.dispatchEvent(new Event('soar'))
  $('toast').classList.remove('show')
  $('toast').textContent=''
  showChanges(false);busy(true)
  if(innerWidth<=780)$('right').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  let worker
  try{
    const started=performance.now()
    let from=started
    displayPhase(0,'Reading the draft for structure and recurring terms…')
    worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
    const stats=await step(worker,{phase:0,text:before,options:params},signal)
    await readableFrame(from,signal)
    stages[0].querySelector('.progressInfo').textContent=words(n)+' · '+quantity(stats.paragraphs,'paragraph')+' · '+quantity(stats.sentences,'sentence')
    let plan
    if(config){
      plan=remote.prepare(stats.segments,stats.guide,params.coverage)
      if(plan.batches.length){
        const action=await authorizeDraft(config,plan,params.coverage)
        if(action==='cancel'||api!==config)controller.abort()
        signal.throwIfAborted()
        if(action==='local'){params.remote=false;params.model=false}
      }
    }
    from=performance.now()
    displayPhase(1,'Comparing sentence alternatives for '+(styleHint?'your voice':tone.toLowerCase()+' writing')+'…')
    const [,response]=await Promise.all([step(worker,{phase:1},signal),optionalModel(before,params,stats,signal,config,plan)])
    const modelText=params.dedicated||params.remote?response.output:response
    await readableFrame(from,signal)
    stages[1].querySelector('.progressInfo').textContent=params.strength+' edit'+' · '+tone+(styleHint?' with My voice':'')
    from=performance.now()
    displayPhase(2,'Checking meaning, terminology and paragraph flow…')
    const {after,report}=await step(worker,{phase:2,modelText},signal)
    await readableFrame(from,signal)
    signal.throwIfAborted()
    report.elapsed=performance.now()-started
    report.coverage=(params.remote||params.dedicated||params.model&&available==='available')?(params.coverage||'full'):null
    report.limited=stats.limited
    report.locks=terms.filter(t=>before.includes(t))
    let method=report.modelEdits?'On-device model and local review':'Local document analysis and editing rules'
    report.fallback=!!(!params.remote&&!params.dedicated&&params.model&&available==='available'&&!report.modelEdits)
    if(params.remote){
      const label=remote.providers[config.provider].short+' API'
      if(report.modelEdits)method=label+' and local review'
      report.api=label+' · '+quantity(response.requests,'request')+' attempted. '+quantity(response.matched,'sentence')+' matched. '+quantity(report.modelEdits,'model edit')+' accepted.'
      if(response.issue)report.api+=' '+response.issue
      if(response.skipped)report.api+=' You finished early.'
      if(!plan.batches.length)report.api+=' No eligible passages. No text was sent.'
      if(plan.eligible>plan.scheduled)report.api+=' Focused selected '+plan.scheduled+' of '+plan.eligible+' passages.'
      report.api+=' Local rules covered the entire draft.'
    }
    if(params.dedicated){
      if(report.modelEdits)method='Qwen2.5 1.5B Instruct and local review'
      const {attempted,issue}=response
      report.qwen=quantity(attempted,'sentence')+' processed by Qwen. '+quantity(report.modelEdits,'model edit')+' accepted.'
      if(response.batches)report.qwen+=' Reviewed in '+quantity(response.batches,'passage')+'.'
      if(response.eligible>response.scheduled)report.qwen+=' Focused selected '+response.scheduled+' of '+response.eligible+' eligible passages.'
      if(response.unmatched)report.qwen+=' Used local rules for '+quantity(response.unmatched,'sentence')+' that could not be matched.'
      if(response.reused)report.qwen+=' Reused '+quantity(response.reused,'passage response')+' from matching context in this tab.'
      if(response.skipped)report.qwen+=' You finished early. Local rules handled the remaining text.'
      else if(issue){
        report.qwen+=issue==='missing'?' The model file is missing. Open AI model to download it again.':' Qwen stopped. Remaining sentences used local editing rules.'
        selectModel(false)
      }else if(!response.total)report.qwen+=' Very short or oversized sentences and structured text use local rules.'
    }
    restore({before,after,tone:params.tone,time:Date.now(),method,voice:!!styleHint,report})
    lastRun={time:revision.time,text:after,hint:styleHint}
    remember()
    toast(params.remote&&response.issue?response.issue+' See Writing insights.':params.remote&&!response.requests?'No eligible passages. Used local rules only.':params.remote&&response.skipped?'API review stopped. See Writing insights.':params.remote&&!report.modelEdits?'No API edits selected. See Writing insights.':params.dedicated&&response.skipped?'Finished early. Review completed edits in Writing insights.':params.dedicated&&response.issue?'Qwen unavailable. Review the local edits in Writing insights.':params.dedicated&&!report.modelEdits?'No Qwen edits selected. See Writing insights.':after===before?'Review complete. The wording stayed the same. See Writing insights.':'Revision checked. Select Show edits to review the changes.')
  }catch(e){
    if(!signal.aborted)controller.abort()
    toast(e.name==='AbortError'?'Review canceled. Your text is unchanged.':e.message||'Could not finish the review. Try a shorter passage.')
  }finally{
    worker?.terminate()
    controller=null;busy(false)
  }
}


function renderDiff(){
  const box=$('changes')
  box.replaceChildren()
  const note=document.createElement('div');note.className='explain'
  if(!groups.length){
    const addDiff=(before,after)=>{
      if(before===after){if(before)groups.push({plain:before});return}
      const diff=diffWordsWithSpace(before,after,{timeout:200,maxEditLength:1600})
      if(!diff)groups.push({original:before,edited:after})
      else for(const chunk of diff){
        if(!chunk.added&&!chunk.removed){groups.push({plain:chunk.value});continue}
        if(!groups.length||groups.at(-1).plain||groups.at(-1).linked)groups.push({original:'',edited:''})
        groups.at(-1)[chunk.added?'edited':'original']+=chunk.value
      }
    }
    const edits=revision.report?.edits
    if(!revision.manual&&edits?.length&&edits.every(e=>Number.isInteger(e.size))){
      let cursor=0,out=0
      for(const e of edits){
        const space=revision.before.slice(cursor,e.from)
        if(space)groups.push({plain:space})
        out+=space.length
        const original=revision.before.slice(e.from,e.to),edited=result.value.slice(out,out+e.size)
        if(e.linked)groups.push({original,edited,linked:true})
        else addDiff(original,edited)
        cursor=e.to;out+=e.size
      }
      if(cursor<revision.before.length)groups.push({plain:revision.before.slice(cursor)})
    }else addDiff(revision.before,result.value)
  }
  // Avoid splitting a single phrase into multiple edit controls at shared spaces.
  for(let i=groups.length-2;i>0;i--){
    if(!groups[i-1].linked&&!groups[i+1].linked&&groups[i].plain&&/^[ \t]+$/.test(groups[i].plain)&&!groups[i-1].plain&&!groups[i+1].plain){
      const [a,space,b]=groups.slice(i-1,i+2)
      groups.splice(i-1,3,{original:a.original+space.plain+b.original,edited:a.edited+space.plain+b.edited})
    }
  }
  note.textContent=groups.some(g=>!g.plain)?'Select a highlighted edit to undo or restore it.':'The two drafts match.'
  box.append(note)
  let offset=0
  for(const group of groups){
    const at=offset
    offset+=(group.plain??group.original).length
    if(group.plain){box.append(group.plain);continue}
    const button=document.createElement('button')
    const update=()=>{
      button.classList.toggle('reverted',!!group.reverted)
      const reason=group.reason??(revision.manual?null:revision.report?.edits?.find(c=>c.from<=at&&c.to>=at))
      group.reason=reason
      button.title=(group.reverted?'Restore edit':'Undo edit')+(reason?' · '+reasons[reason.kind]:'')
      button.setAttribute('aria-label',button.title+' '+(group.edited||group.original))
      button.innerHTML=group.reverted?safe(group.original||'+'):(group.original?'<del>'+safe(group.original)+'</del>':'')+(group.original&&group.edited?' ':'')+(group.edited?'<ins>'+safe(group.edited)+'</ins>':'')
    }
    update()
    button.onclick=()=>{
      group.reverted=!group.reverted;revision.manual=true;update()
      result.value=groups.map(g=>g.plain??(g.reverted?g.original:g.edited)).join('')
      outputState();remember()
    }
    box.append(button)
  }
}
$('compare').onclick=()=>{
  if(!result.hidden)renderDiff()
  showChanges(!result.hidden)
}
function dialog(name,content){
  $('modalTitle').textContent=name
  modal.setAttribute('aria-labelledby','modalTitle')
  body.innerHTML=content
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
  body.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>open(el.dataset.open))
}
$('close').onclick=()=>modal.close()
modal.onclick=e=>{
  const b=modal.getBoundingClientRect()
  if(e.target===modal&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))modal.close()
}
function documentPanel(report){
  if(!report?.passages?.length)return ''
  const tracked=[...(report.topics||[]),...(report.definitions||[])]
  const flow=report.edits.filter(e=>['transition','rhythm','parallel','consistency','split'].includes(e.kind))
  const summary=quantity(report.paragraphs,'paragraph')+' checked · '+quantity(report.changed,'paragraph')+' revised'
  const terms=tracked.length?'<p class="meta">Terms in the original</p><div class="vocab">'+tracked.map(t=>'<span>'+safe(t)+'</span>').join('')+'</div>':''
  return '<section class="flowReview"><h3>Document flow</h3><p>'+(revision.manual?'Initial rewrite · ':'')+summary+'</p>'+terms+
    (flow.length?'<p>'+quantity(flow.length,'edit')+' for sentence rhythm, transitions or consistent spelling.</p>':'')+
    '<button class="small" data-open="paragraphs">Review paragraphs</button></section>'
}
function paragraphDialog(){
  const report=revision.report
  const original=revision.before.split('\n'),current=result.value.split('\n')
  const aligned=original.length===current.length
  dialog('Paragraph review','<p>Compare each paragraph with the current draft. Edit reasons describe the initial rewrite.</p>'+
    '<div class="row"><button class="small" data-open="stats">Writing insights</button><label class="filter"><input type="checkbox" id="diffOnly"> Changed only</label></div>'+
    '<div id="passageList"></div><button class="small" id="morePassages">Show more</button>')
  if(!aligned){
    $('diffOnly').parentElement.hidden=true
    $('passageList').textContent='The line breaks changed after review. Use Show edits in the editor to compare both drafts.'
    $('morePassages').hidden=true
    return
  }
  let rows,cursor
  function show(){
    for(const p of rows.slice(cursor,cursor+20)){
      const a=original[p.line].trim(),b=current[p.line].trim()
      const item=document.createElement('details')
      item.className='passage'
      const kinds=[...new Set(p.edits.map(k=>reasons[k]).filter(Boolean))]
      if(p.neural)kinds.unshift(quantity(p.neural,'model edit')+' accepted')
      const title='Paragraph '+p.paragraph+(p.heading?' · '+p.heading:'')
      item.innerHTML='<summary><strong>'+safe(title)+'</strong> <span class="meta">'+(a===b?'Unchanged':count(a)+' → '+count(b)+' words')+'</span><span class="excerpt">'+safe(b.slice(0,95))+(b.length>95?'…':'')+'</span></summary>'+
        (a!==b?'<b>Original</b><p>'+safe(a)+'</p>':'')+'<b>Current</b><p>'+safe(b)+'</p>'+
        (kinds.length?'<p class="meta">'+safe(kinds.join(' · '))+'</p>':'')
      $('passageList').append(item)
    }
    cursor+=20
    $('morePassages').hidden=cursor>=rows.length
    if(!rows.length)$('passageList').textContent='No changed paragraphs.'
  }
  function reset(){
    $('passageList').replaceChildren()
    rows=report.passages.filter(p=>!$('diffOnly').checked||original[p.line].trim()!==current[p.line].trim())
    cursor=0
    show()
  }
  $('diffOnly').onchange=reset
  $('morePassages').onclick=show
  reset()
}

const qualityReport=`<p>We tested whether Paperwing catches changes in meaning while keeping useful revisions. These fixed English examples helped us tune the rules. They cannot predict performance on every draft.</p>
<h3>Writing preferences · Phase 3.7</h3>
<p>With full forms, formal wording and British spelling selected, “We don’t often analyze the color of the samples” becomes “We do not frequently analyse the colour of the samples”. Tests also cover mixed samples, protected text, sentence boundaries and suggestions from manual edits. These checks measure specific choices. They cannot tell whether a draft sounds like you.</p>
<h3>Meaning checks · Phase 3.6</h3>
<table><tr><th>New examples</th><th>3.5</th><th>3.6</th></tr>
<tr><td>Misleading edits blocked</td><td>8 / 32</td><td>32 / 32</td></tr>
<tr><td>Valid edits allowed</td><td>11 / 12</td><td>12 / 12</td></tr></table>
<p>For example, changing “rose by 20%” to “rose to 20%” keeps the same number and changes the claim. The reviewer also checks for substitutions involving groups, actions, timing and measurements.</p>
<h3>Local processing · Phase 3.6</h3>
<p>A 1,782-word draft with recurring sentence patterns took 32 ms in the local editor, down from 63 ms. Short text and a single repeated sentence showed no consistent speedup. These are medians of three sets of nine trials per version, excluding model work and the progress display.</p>
<p>In Chrome, the 10,000-word test below took 2.0 seconds including progress. All 1,000 paragraph numbers and blank lines matched the expected text. The local editing steps took 249 ms.</p>
<h3>Model review · Phase 3.6</h3>
<p>Focused selected three of five eligible passages in a browser test. When we chose Finish now during the second passage, the editor retained both accepted model edits from the first passage and used local rules for the remaining text.</p>
<p class="meta">Full reviews can still take hours on a CPU. Device speed, language, text length and the number of eligible passages affect the time.</p>
<h3>Document review · Phase 3.5</h3>
<p>In Chrome, the local editor revised a 10,000-word draft made of 1,000 numbered paragraphs. It changed “utilized” to “used” in every paragraph and kept all the numbers and blank lines. The review took 2.8 seconds, including the progress display.</p>
<p>We also tested section breaks, repeated openings, spelling preferences, abbreviations, protected wording and suggestions that merge or reorder sentences.</p>
<p class="meta">The long draft used one repeated sentence pattern. More varied writing and optional models can take considerably longer.</p>
<h3>Sentence review</h3>
<table><tr><th>Test</th><th>3.3</th><th>3.4–3.6</th></tr>
<tr><td>Misleading edits blocked</td><td>16 / 58</td><td>58 / 58</td></tr>
<tr><td>Valid edits allowed</td><td>14 / 14</td><td>14 / 14</td></tr></table>
<p>We gave the reviewer one proposed edit at a time. For example, it caught “120 participants” changing to “120 patients.” It allowed “The committee reviewed the report” in place of “The report was reviewed by the committee.”</p>
<p class="meta">These are hand-written comparisons. They measure how the reviewer handles specific examples. No human reviewers rated naturalness.</p>
<h3>Local editing</h3>
<p>Across 30 passages, four tones and three strengths, all 360 runs preserved the details marked for testing. The six control passages stayed unchanged in all 72 runs.</p>
<h3>Earlier processing times · Phase 3.4</h3>
<p>A 1,782-word draft with recurring sentence patterns took 72–82 ms to process locally, down from 182–293 ms. A 2,000-word draft repeating one sentence took 5–7 ms, down from 145–152 ms.</p>
<p class="meta">Ranges show two runs of nine trials each, using the median time per run. They cover the local engine only. Short drafts showed no consistent speedup.</p>
<h3>Qwen in Chrome · Phase 3.5</h3>
<p>In a 14-word test, Qwen processed two sentences together. Paperwing could not match the answer to the source sentences, so it used local edits. The run took 74.6 seconds after setup and an identical repeat took 2.9 seconds. In a different 13-word passage, both model edits passed review in 29.6 seconds.</p>
<p class="meta">These two samples illustrate how Paperwing handles different responses. The timings do not predict how long a new document will take.</p>
<h3>Qwen in Chrome · Phase 3.4</h3>
<p>On one test CPU, a 25-word draft took 136.7 seconds after model setup. An identical repeat took 2.9 seconds. Both used local edits after review. Changing the wording or tone can require fresh model work.</p>
<p class="meta">The browser timings include the visible review steps. Speed varies with your device and draft.</p>`

const references=`<p>What makes prose feel personal? A good starting point is how a writer chooses words for a particular reader.</p>
<div class="row"><button class="small" data-open="quality">View quality tests</button></div>
<h3>Voice depends on context</h3>
<p>A study comparing human writing with GPT-4o and Llama 3 found that some instruction-tuned models used more noun-heavy constructions. Try turning “conducted an analysis of” into “analyzed.” Keep technical terms that your audience needs.</p>
<p><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11874169/" target="_blank" rel="noopener">Do LLMs write like humans? · PNAS</a></p>
<h3>Rhythm carries meaning</h3><p>Use a short sentence to land a point. Give a complicated idea room to develop. Read the paragraph aloud to hear where you naturally pause. The sentence counts in Writing insights help you spot patterns without prescribing a target.</p>
<p><a href="https://owl.purdue.edu/owl/general_writing/academic_writing/sentence_variety/index.html" target="_blank" rel="noopener">Sentence variety · Purdue OWL</a></p>
<h3>Specifics come from you</h3><p>What happened, who was involved, and what did you observe? Replace broad claims with details you can verify. Paperwing never asks you to invent experiences or introduce mistakes.</p>
<h3>Can a detector prove authorship?</h3>
<p>Detector performance varies across models and settings. Researchers also found that several detectors misclassified essays by non-native English writers. A score alone cannot establish who wrote a draft. No rewrite can guarantee a detector result.</p>
<p><a href="https://aclanthology.org/2024.acl-long.674/" target="_blank" rel="noopener">RAID detector benchmark · ACL</a><br><a href="https://doi.org/10.1016/j.patter.2023.100779" target="_blank" rel="noopener">Detector bias in English writing · Patterns</a></p>`
function open(name){
  if(setup||(reading||controller)&&['settings','voice','history','strength','model'].includes(name))return toast('Finish or cancel the current task first.')
  if(name==='model')return api?apiDialog():modelDialog()
  if(name==='strength'){
    dialog('Rewrite strength',Object.entries(depths).map(([label,description])=>'<button class="depth" aria-pressed="'+(label===options.strength)+'" data-depth="'+label+'"><strong>'+label+(options.strength===label?icon('check'):'')+'</strong><span>'+description+'</span></button>').join(''))
    body.querySelectorAll('[data-depth]').forEach(button=>button.onclick=()=>{
      options.strength=button.dataset.depth
      options.light=options.strength==='Light'
      set('options',options);setDepthLabel();modal.close()
    })
  }
  if(name==='quality')dialog('Quality tests',qualityReport)
  if(name==='research')dialog('Behind the edits',references)
  if(name==='menu')dialog('Paperwing','<button class="menu-item" data-open="how">How it works</button><button class="menu-item" data-open="research">Research</button>')
  if(name==='how')dialog('How it works',`<h3>Bring an English draft</h3><p>Type or paste up to 10,000 words (120,000 characters), or upload a TXT, MD, DOCX or text-based PDF up to 10 MB. Review the imported text before starting. Images and formatting are omitted. Choose Natural for everyday prose, Casual for a conversational feel, Professional for a work audience, or Academic for a formal paper.</p>
  <h3>Make it yours</h3><p>Choose My voice for sentence rhythm, contractions, spelling and word choice. Add a writing sample or set each preference yourself. After editing your latest result, open My voice to review any suggestions. Pick the ones you want and choose Use my voice. Your choices apply on the next rewrite. Choose Light, Balanced or Deep beside Original text. Select any passage and choose Keep wording to protect it in this draft. Use the sliders for terms to keep in every draft.</p>
  <h3>Review the rewrite</h3><p>Select Humanize or press Ctrl or ⌘ + Enter. Paperwing reads the entire draft first. Balanced and Deep use repeated terms, paragraph openings and nearby sentences to shape the revision. Light focuses on small corrections. Headings, lists, code blocks and recognized reference sections stay in place. Open Writing insights to review individual paragraphs. If a change fails a check, the editor tries a lighter revision or keeps the original passage. Edit the result directly or use Show edits to undo individual changes. Check every name, number, quotation and claim before copying or downloading your draft.</p>
  <h3>Where does my text go?</h3><p>On-device editing uses local rules and optionally Qwen or a browser model. Choose AI model → API for Google Gemini, OpenAI, OpenRouter or a compatible provider. Enter your own key and model ID. Test connection sends a short test message. Choose Use API, then Humanize to review the destination and selected text before sending. The provider’s pricing and data policy apply. Disconnect or reload to clear the key and return to on-device editing. Focused selects up to three passages for model review. Full includes all eligible passages. Local rules still cover the entire draft. For deeper edits, select Deep under Rewrite strength. Local rules can leave sentences unchanged. History stores up to 15 revisions in this browser unless disabled in settings. Your voice sample stays in the current tab. Models receive only style directions from it. Remember preferences saves the selected and inferred choices locally. Reset clears those preferences.</p>
  <div class="row"><button class="small" data-open="research">Read the research</button><button class="small" data-open="settings">Rewrite settings</button></div>`)
  if(name==='voice')voiceDialog()
  if(name==='settings')settingsDialog()
  if(name==='history')historyDialog()
  if(name==='stats')insights()
  if(name==='paragraphs')paragraphDialog()
}
document.querySelectorAll('[data-open]').forEach(el=>el.onclick=()=>open(el.dataset.open))
function correctedVoice(){
  if(lastRun&&revision?.time===lastRun.time)return suggestions(lastRun.text,result.value)
  return {}
}
function voiceInsight(){
  const description=lastRun&&revision.time===lastRun.time?lastRun.hint:''
  const adjustments=Object.keys(correctedVoice()).length
  return '<section class="voiceInsight"><strong>My voice</strong><p>'+(description||'Personalize the next rewrite from a sample or your own choices.')+'</p><button class="small" data-open="voice">'+(adjustments?'Review '+quantity(adjustments,'style suggestion'):'Adjust preferences')+'</button></section>'
}
function voiceDialog(){
  const feedback=correctedVoice()
  const choices=Object.entries(traits)
  const label=(k,value)=>traits[k][value===traits[k][1]?3:4]
  const corrections=Object.entries(feedback).map(([k,v])=>'<button class="small" data-learn="'+k+'" aria-pressed="false">'+label(k,v)+'</button>').join('')
  dialog('My voice','<div class="voiceEditor">'+
    (corrections?'<section class="learn"><strong>From your edits</strong><p>Pick any suggestions to use next time.</p><div>'+corrections+'</div></section>':'')+
    '<p>Set your preferences or paste 20–1,000 words of your own writing. Manual choices take priority.</p>'+
    '<div class="sampleHead"><label for="voiceText">Writing sample <span>Optional</span></label><button id="removeSample">Clear sample</button></div>'+
    '<textarea id="voiceText" rows="3" maxlength="16000" spellcheck="false" placeholder="Choose a passage that sounds like you."></textarea>'+
    '<div id="voiceStatus" class="meta" aria-live="polite"></div>'+
    '<div class="voiceGrid">'+choices.map(([key,[title,a,b,x,y]])=>'<div><label for="v-'+key+'">'+title+'</label><select id="v-'+key+'"><option value="">Auto</option><option value="'+a+'">'+x+'</option><option value="'+b+'">'+y+'</option></select></div>').join('')+'</div>'+
    '<p class="meta" id="voiceHint"></p>'+
    '<label class="persist"><input type="checkbox" id="saveVoice">Remember preferences on this device</label>'+
    '<div class="meta">Save the current choices for future visits. Your sample stays in this tab.</div>'+
    '<div class="row"><button id="forget" class="small">Reset</button><button id="pauseVoice" class="small">Pause</button><button id="applyVoice" class="primary">Use my voice</button></div></div>')
  const field=$('voiceText'),check=$('saveVoice')
  const control=key=>$('v-'+key)
  const read=()=>preferences(Object.fromEntries(choices.map(([key])=>[key,control(key).value])))
  field.value=sample
  check.checked=rememberVoice
  const suggestionsHere=[...body.querySelectorAll('[data-learn]')]
  let analysis
  function update(){
    const manual=read(),resolved={...analysis.style,...manual}
    const invalid=!!field.value.trim()&&(analysis.words<20||analysis.words>1000)
    const active=!!describe(resolved)
    $('voiceHint').textContent=active?describe(resolved):field.value.trim()&&!invalid?'No clear pattern yet. Try adding more prose or set a preference above.':'Auto follows your sample when there’s a clear pattern. Otherwise, the selected tone guides the edit.'
    $('applyVoice').disabled=invalid||!active
    $('applyVoice').textContent=paused?'Resume my voice':'Use my voice'
    $('pauseVoice').hidden=paused||!describe(style)
    $('forget').hidden=!sample&&!field.value&&!describe(style)&&!active&&!rememberVoice
    $('removeSample').hidden=!field.value
    for(const b of suggestionsHere)b.setAttribute('aria-pressed',String(manual[b.dataset.learn]===feedback[b.dataset.learn]))
  }
  function analyzeSample(){
    analysis=modelVoice(field.value)
    const {words:n,mean,n:sentences,lengths,style:inferred,evidence}=analysis
    const status=$('voiceStatus')
    status.hidden=!field.value
    status.textContent=words(n)+' of prose'+(n<20?' · Add at least '+words(20-n)+' outside quotes, code and lists.':n>1000?' · Trim to 1,000 words.':' · '+quantity(sentences,'sentence')+' · '+mean+' words per sentence')
    if(n>=20&&n<=1000){
      const chart=document.createElement('span')
      chart.className='rhythmChart'
      chart.setAttribute('aria-hidden','true')
      chart.innerHTML=lengths.slice(0,36).map(n=>'<i style="height:'+Math.min(26,3+n)+'px"></i>').join('')
      status.prepend(chart)
      const detail=document.createElement('details')
      detail.innerHTML='<summary>How your sample reads</summary>'+choices.map(([k,[title,,,x,y]])=>'<div>'+title+' · '+(k==='rhythm'?lengths.filter(v=>v<=12).length+' short, '+lengths.filter(v=>v>=19).length+' long':x+' '+evidence[k][0]+', '+y.toLowerCase()+' '+evidence[k][1])+'</div>').join('')+'<div>Rhythm needs three sentences. Other patterns need two examples and at least 75% agreement among recognized forms.</div>'
      status.append(detail)
    }
    for(const [key] of choices)control(key).options[0].textContent=inferred[key]?'Auto · '+label(key,inferred[key]):'Auto · Tone'
    update()
  }
  for(const [key] of choices){
    control(key).value=overrides[key]||''
    control(key).onchange=update
  }
  for(const b of suggestionsHere)b.onclick=()=>{
    const key=b.dataset.learn
    control(key).value=b.getAttribute('aria-pressed')==='true'?'':feedback[key]
    update()
  }
  field.oninput=analyzeSample
  $('removeSample').onclick=()=>{field.value='';analyzeSample();field.focus()}
  function finish(message){
    let ok=true
    if(rememberVoice)ok=set('voice',{style:preferences(style),paused})
    else try{localStorage.removeItem('wing:voice')}catch{ok=false}
    voiceState()
    field.value=''
    modal.close()
    toast(ok?message:'Preferences changed for this tab. Browser storage could not be updated.')
  }
  $('forget').onclick=()=>{
    sample='';overrides={};style={};paused=false;rememberVoice=false
    if(lastRun)lastRun.hint=''
    finish('Voice preferences and sample cleared.')
  }
  $('pauseVoice').onclick=()=>{
    paused=true
    finish('My voice is paused. Your selected tone will guide the next edit.')
  }
  $('applyVoice').onclick=()=>{
    sample=field.value.trim()
    overrides=read()
    style={...analysis.style,...overrides}
    paused=false
    rememberVoice=check.checked
    finish('My voice will guide the next rewrite.')
  }
  analyzeSample()
}
function settingsDialog(){
  dialog('Rewrite settings',`<label for="terms">Keep these words or phrases</label><input id="terms" maxlength="450" placeholder="Packet Tracer, Campus-R1, ICMP">
  <p class="meta">Separate terms with commas. The local editor also protects quoted text, links and bracketed citations.</p>
  <h3>Rewrite strength</h3><div id="depths" role="group" aria-label="Rewrite strength"></div><p id="depthNote" class="meta"></p>
  <label><input type="checkbox" id="remember">Save history on this device</label><p class="meta">Keep the last 15 drafts in this browser. Turning this off leaves existing entries in History until you delete them.</p>
  <div class="settingNote" id="engine"></div>`+coveragePicker+`
  <div class="row"><button class="primary" id="save">Save settings</button></div>`)
  setupCoverage(false)
  $('terms').value=options.terms.join(', ')
  let strength=options.strength
  for(const label of Object.keys(depths)){
    const b=document.createElement('button')
    b.className='small';b.textContent=label
    b.onclick=()=>{
      strength=label
      for(const el of $('depths').children)el.setAttribute('aria-pressed',String(el===b))
      $('depthNote').textContent=depths[label]
    }
    $('depths').append(b)
  }
  for(const b of $('depths').children)if(b.textContent===strength)b.click()
  $('remember').checked=options.remember
  function showEngine(){
    if(api){
      $('engine').innerHTML='<strong>'+safe(remote.providers[api.provider].short)+' API selected</strong><p class="meta">You’ll review the text and request count before sending. Manage or disconnect your key in AI model.</p>'
    }else if(dedicated){
      $('engine').innerHTML='<strong>Qwen2.5 1.5B Instruct is selected</strong><p class="meta">Manage the model from the editor toolbar. Local checks apply to every suggestion.</p>'
    }else if(available==='available'){
      $('engine').innerHTML='<label style="margin:0"><input id="ai" type="checkbox">Use the on-device language model</label><p class="meta">For broader rewrites. Local rules take over if the model is unavailable or fails a detail check.</p>'
      $('ai').checked=options.model
    }else if(['downloadable','downloading'].includes(available)){
      $('engine').innerHTML='<strong>Local writing rules are active</strong><p class="meta">For broader rewrites, your browser can install its on-device model. The download may require several gigabytes.</p><button id="install" class="small">Set up on-device AI</button>'
      $('install').onclick=async()=>{
        const el=$('install')
        el.disabled=true;el.textContent='Preparing model…'
        try{
          const session=await globalThis.LanguageModel.create({...modelConfig,monitor(m){m.addEventListener('downloadprogress',e=>el.textContent='Downloading '+Math.round(e.loaded*100)+'%')}})
          session.destroy();available='available'
          if(el.isConnected)showEngine()
        }catch{el.textContent='Setup failed. Reopen settings to retry.'}
      }
    }else $('engine').innerHTML='<strong>Local writing rules are active</strong><p class="meta">Choose AI model in the toolbar for Qwen or a cloud API.</p>'
  }
  showEngine()
  $('save').onclick=()=>{
    options={coverage:body.querySelector('[data-coverage][aria-pressed=true]').dataset.coverage,terms:$('terms').value.split(',').map(x=>x.trim()).filter(Boolean),strength,light:strength==='Light',remember:$('remember').checked,model:$('ai')?.checked??options.model}
    setDepthLabel();modal.close();toast(set('options',options)?'Settings saved for future rewrites.':'Settings applied to this tab.')
  }
}
function historyDialog(){
  dialog('History',`<p>`+(options.remember?'Your last 15 rewrites are saved in this browser.':'Saving is off. Enable it in Rewrite settings.')+`</p>`+
  (entries.length?`<div class="row"><button id="clearAll" class="small">Clear history</button></div>`:'<h3>No saved rewrites yet</h3><p>Use Humanize to create a revision. You can reopen saved drafts here.</p>')+
  entries.map((item,i)=>`<div class="entry"><button data-entry="`+i+`">`+safe(item.after.slice(0,125))+(item.after.length>125?'…':'')+`</button><div class="meta"><span>`+safe(item.tone)+' · '+new Date(item.time).toLocaleString()+`</span><button class="icon" aria-label="Delete rewrite" data-delete="`+i+`">`+icon('trash-2')+`</button></div></div>`).join(''))
  function save(){set('history',entries);historyDialog()}
  if($('clearAll'))$('clearAll').onclick=e=>{
    if(e.target.textContent==='Clear history'){e.target.textContent='Confirm deletion';return}
    entries=[];save()
  }
  body.querySelectorAll('[data-entry]').forEach(el=>el.onclick=()=>{restore(entries[+el.dataset.entry]);modal.close();$('right').scrollIntoView({block:'nearest'})})
  body.querySelectorAll('[data-delete]').forEach(el=>el.onclick=()=>{entries.splice(+el.dataset.delete,1);save()})
}
function reviewPanel(report){
  const {flags,lost,added}=audit(revision.before,result.value,report.locks||[])
  const terms=report.topics||[]
  const changed=terms.filter(t=>revision.before.toLowerCase().split(t).length!==result.value.toLowerCase().split(t).length)
  if(changed.length)flags.push('terminology')
  const format=values=>values.slice(0,5).map(v=>'“'+safe(v.length>75?v.slice(0,75)+'…':v)+'”').join(', ')
  const heading=flags.length?'Review these differences':'No changes to tracked details detected'
  const flagged=flags.map(key=>labels[key]).join(' · ')
  const proposed=report.flags||[]
  const held=proposed.length?'<details class="why"><summary>'+quantity(proposed.length,'model suggestion')+' blocked</summary><ol>'+
    proposed.slice(0,10).map(({id,from,to})=>'<li><strong>'+safe(labels[id]||labels.form)+'</strong><br>“'+safe(revision.before.slice(from,Math.min(from+105,to)))+(to-from>105?'…':'')+'”</li>').join('')+'</ol></details>':''
  const model=report.coverage?'<div class="modelSummary"><strong>'+ (report.coverage==='focused'?'Focused':'Full')+' model review</strong><p>'+
    (report.api?safe(report.api):report.qwen?safe(report.qwen):quantity(report.modelEdits,'model edit')+' accepted.'+(report.limited?' The browser time limit was reached. Remaining sentences used local rules.':''))+'</p></div>':''
  const duration=report.elapsed?'<p class="meta">Initial review took '+(report.elapsed/1000).toFixed(1)+' s total. The local editor used '+Math.max(1,Math.round(report.processing))+' ms. Total time includes the progress display and any model work.</p>':''
  return model+'<section class="auditBox'+(flags.length?' differs':'')+'"><strong>'+icon(flags.length?'info':'shield-check')+heading+'</strong>'+
    (flags.length?'<p>'+safe(flagged)+'</p>':'')+
    (changed.length?'<p><b>Term frequency changed</b> '+format(changed)+'</p>':'')+
    (lost.length?'<p><b>Original only</b> '+format(lost)+'</p>':'')+
    (added.length?'<p><b>Current only</b> '+format(added)+'</p>':'')+
    '<p class="meta">Compared the current text with your original for numbers, quotations, references, and wording that signals timing, certainty, measurements or cause. Check meaning in context.</p></section>'+held+duration
}

function insights(){
  const a=profile(revision.before),b=profile(result.value)
  const report=revision.report
  const metrics=[['Words','words'],['Sentences','n'],['Words per sentence','mean'],['Longest sentence','longest'],['Contractions','contractions']]
  metrics.push(['Sentences of 25+ words','long'])
  const sentences=result.value.split(/(?<=[.!?])\s+|\n+/g)
  const openings=sentences.map(s=>s.trim().split(/\s+/).slice(0,2).join(' ').toLowerCase())
  const seen=new Set()
  const repeated=openings.find(s=>{
    if(seen.has(s))return !!s
    seen.add(s)
    return false
  })
  const longest=sentences.reduce((a,b)=>count(a)>count(b)?a:b,'')
  let tip=b.long?'Read the sentence starting “'+safe(longest.split(/\s+/).slice(0,6).join(' '))+'…” aloud. If you hear two separate points, try giving each its own sentence.':repeated?'Several sentences start with “'+safe(repeated)+'”. Try opening one with the person taking action or the time it happened.':'Check the main claim. Is there a name, example or observation you can verify that would make it clearer for your reader?'
  let reviewInfo=''
  if(report){
    const items=[]
    if(report.openers)items.push(quantity(report.openers,'stock phrase'))
    if(report.repeated)items.push(quantity(report.repeated,'repeated opening'))
    if(report.passive)items.push(quantity(report.passive,'passive construction'))
    reviewInfo='<h3>Initial review</h3><p>'+(items.length?'The editor spotted '+items.join(', ')+'. ':'')+quantity(report.changed,'passage')+' revised out of '+report.checked+' checked. '+(report.details?quantity(report.details,'protected detail')+' checked. ':'')+(report.retained?quantity(report.retained,'passage')+' left as written after a change failed review. ':'')+'</p>'+(report.qwen&&!report.coverage?'<p>'+safe(report.qwen)+'</p>':'')+(report.fallback?'<p>The on-device model did not return a usable revision. Local editing rules were used.</p>':'')+'<p class="meta">These checks compare the wording of the initial revision. Review the facts and any later manual edits yourself.</p>'
  }
  if(report?.edits?.length){
    const examples=report.edits.slice(0,12).map(e=>'<li><strong>'+safe(reasons[e.kind])+'</strong><br>“'+safe(revision.before.slice(e.from,Math.min(e.to,e.from+95)))+(e.to-e.from>95?'…':'')+'”</li>')
    reviewInfo+='<details class="why"><summary>Why these edits?'+(report.edits.length>12?' (first 12)':'')+'</summary><ol>'+examples.join('')+'</ol></details>'
  }
  dialog('Writing insights','<p>'+safe(revision.tone)+(report?.strength?' · '+safe(report.strength):'')+(revision.voice?' with My voice':'')+' · '+safe(revision.method)+'</p>'+voiceInsight()+reviewPanel(report||{})+documentPanel(report)+'<table><tr><th>Measure</th><th>Original</th><th>Current</th></tr>'+metrics.map(([label,k])=>'<tr><td>'+label+'</td><td>'+a[k]+'</td><td>'+b[k]+'</td></tr>').join('')+'</table>'+reviewInfo+'<h3>One more pass</h3><p>'+tip+'</p><p class="meta">Counts are estimates. Rhythm depends on your audience and purpose.</p><div class="row"><button class="small" data-open="quality">View quality tests</button><button class="small" data-open="research">Read the research</button></div>')
}

