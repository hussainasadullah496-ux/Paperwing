import test from 'node:test'
import assert from 'node:assert/strict'
import {readDraft} from './dist/files.js'
import {analyze,rewrite,review} from './dist/revision.js'
import {passages,unpack} from './dist/passages.js'
import {contextPrompt,jobsFor} from './dist/context.js'
import {generate,count} from './dist/editor.js'
const opts={terms:[],tone:'Natural',strength:'Deep'}
function run(source,settings={},suggestion){
  const plan=analyze(source,{...opts,...settings})
  const rows=plan.rows.map(r=>r.units?.map(u=>u.s)||[])
  return {plan,rows,jobs:passages(rows,plan.flow.guide),...review(plan,rewrite(plan),suggestion)}
}
test('The previous paragraph influences the next opening, including after a blank line',()=>{
  const second='We analyzed the results to estimate the delay.'
  const previous='We analyzed the data. The first sample came from a university.'
  assert.equal(run(second).after,second)
  const joined=previous+'\n\n'+second
  assert.equal(run(joined).after,previous+'\n\nTo estimate the delay, we analyzed the results.')
  assert.equal(run(joined).report.repeated,1)
  assert.equal(run(joined,{strength:'Light'}).after,joined)
  assert.equal(run(previous+'\n# New section\n'+second).after.split('\n').at(-1),second)
})
test('Paragraph transitions refer to a real preceding passage',()=>{
  const line='In addition to this, we reviewed the notes.'
  assert.equal(run(line).after,line)
  assert.equal(run('We gathered responses.\n\n'+line).after,'We gathered responses.\n\nAlso, we reviewed the notes.')
  assert.equal(run('We gathered responses.\n\n'+line,{tone:'Academic'}).after,'We gathered responses.\n\nIn addition, we reviewed the notes.')
  const t='We gathered responses.\n\nWe reviewed the notes.'
  assert.equal(run(t,{},[['We gathered responses.'],[],['As a result, we reviewed the notes.']]).report.flags[0].id,'relation')
})
test('Parallel actions join once and keep precise edit offsets',()=>{
  const s='  We checked the dates.  We reviewed the submission logs.  \n\nWe collected the reports.'
  const r=run(s)
  assert.equal(r.after,'  We checked the dates and reviewed the submission logs.  \n\nWe collected the reports.')
  assert.equal(r.report.edits[0].from,2)
  assert.equal(r.report.edits[0].to,s.indexOf('logs.')+5)
  assert.equal(r.report.passages[0].edits[0],'rhythm')
  assert.equal(r.report.passages[1].line,2)
  assert.equal(run(s,{sample:'I read. I write. I edit.'}).after,s)
  for(const text of ['We tested the device. We measured the delay twice.','We reviewed the samples. We checked the samples.','We tested the device. We recorded 12 readings.','We reviewed the notes. We checked the dates yesterday.','We tested the device. We checked the settings only if necessary.']){
    assert.equal(run(text).after,text)
  }
})
test('Spelling follows recurring usage and voice while preserving protected phrases',()=>{
  const raw='We observed student behaviour.\n\nWe recorded student behavior.'
  assert.equal(run(raw).after,raw.replace('behavior','behaviour'))
  assert.equal(run(raw,{sample:'We compared behavior.'}).after,raw.replace('behaviour','behavior'))
  assert.equal(run(raw,{terms:['student behavior']}).after,raw)
  assert.equal(run(raw,{strength:'Light'}).after,raw)
  const quote='Our dataset covers 120 students.\n\nThe data set includes “data set” [7].'
  assert.match(run(quote).after,/The dataset includes “data set” \[7\]/)
  const verb='We prepared a dataset.\nThe data set the standard.'
  assert.equal(run(verb).after,verb)
})
test('Headings, reference sections, tables, lists and fenced code stay out of rewrite jobs',()=>{
  const skip=['- We utilized the data.','1. We utilized the data.','| We utilized the data. |','~~~','# This is code','We utilized the data.','~~~','VIII. References','Smith, J. (2021). We utilized the data.']
  const raw=['Methods','We utilized the results.',...skip,'Appendix A','We utilized the samples.'].join('\n')
  const r=run(raw)
  assert.equal(r.after,raw.replace('utilized the results','used the results').replace('utilized the samples','used the samples'))
  assert.equal(r.jobs.length,2)
  assert.equal(r.jobs[0].next,'')
  assert.equal(r.jobs[1].prev,'')
  assert.equal(r.jobs[1].guide,'Appendix A')
})
test('Document definitions and terms inform distant prompts without copying unrelated paragraphs',()=>{
  const raw='We used machine learning (ML) to estimate network traffic.\n\nThe students submitted reports.\n\n# Findings\nML may help estimate network traffic.'
  const r=run(raw)
  const prompt=contextPrompt(r.jobs.at(-1),opts)
  for(const t of ['Findings','ML = machine learning','network traffic'])assert.ok(prompt.includes(t))
  assert.ok(!prompt.includes('submitted reports'))
  assert.equal(run(raw,{},[[],[],[],[],[],['ML may help estimate road traffic.']]).report.flags[0].id,'terminology')
})
test('A malformed or reordered output cannot shift adjacent text',()=>{
  const first='We examined the traffic records.',second='The team compared the results.'
  const {jobs}=run(first+' '+second)
  assert.equal(jobs.length,1)
  assert.deepEqual(unpack(jobs[0],first+' '+second),[first,second])
  for(const raw of [second+' '+first,first,first+' '+first,first+' '+second+' There is more.','Here is the revision. '+second])assert.equal(unpack(jobs[0],raw),null)
  assert.equal(unpack(run(first).jobs[0],first+' '+second),null)
  const r=run(first+' Yes. '+second)
  assert.equal(r.jobs.length,2)
})
test('Requests stay within paragraphs and four-sentence windows',()=>{
  const text=Array.from({length:5},(_,i)=>'The committee examined report '+(i+1)+'.').join(' ')
  const {rows,jobs}=run(text+'\n\n'+text)
  assert.deepEqual(jobs.map(j=>j.slots.length),[4,1,4,1])
  assert.equal(jobsFor(rows).length,10)
  assert.equal(jobs[0].next,rows[0][4])
  assert.equal(jobs[2].prev,rows[0][4])
})
test('Browser model handles more than 23 paragraphs without passing references as targets',async()=>{
  const raw=Array.from({length:30},(_,i)=>'We utilized sample '+(i+1)+' for comparison.').join('\n\n')+'\nReferences\nWe utilized an example.'
  const {plan,rows}=run(raw)
  let calls=0
  globalThis.LanguageModel={create:async()=>({prompt:async json=>{calls++;return JSON.parse(json).draft.replace('utilized','used')},destroy(){}})}
  try{
    const response=await generate(rows,{...opts,guide:plan.flow.guide},new AbortController().signal)
    assert.equal(calls,30)
    assert.equal(response[58][0],'We used sample 30 for comparison.')
    assert.equal(response.at(-1).length,0)
  }finally{delete globalThis.LanguageModel}
})
test('Full-length upload keeps 1,000 numbered paragraphs and all blank lines',async()=>{
  const raw=Array.from({length:1000},(_,i)=>'We utilized the same method to compare '+(i+1)+' student records.').join('\n\n')
  assert.equal(count(raw),10000)
  assert.equal(await readDraft(new File([raw],'draft.txt')),raw)
  const r=run(raw)
  assert.equal(r.report.paragraphs,1000)
  assert.equal(r.after,raw.replaceAll('utilized','used'))
  await assert.rejects(readDraft(new File([raw+' End.'],'draft.md')),/10,000/)
})
