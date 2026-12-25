import {test} from 'node:test'
import assert from 'node:assert/strict'
import {analyze,review,rewrite} from './dist/revision.js'
import {schedule,align} from './dist/passages.js'
import {contextPrompt,infer} from './dist/context.js'
import {audit} from './dist/audit.js'
import {generate} from './dist/editor.js'

const opts={strength:'Deep',tone:'Natural',dedicated:true,terms:[]}
const rows=[['We conducted an analysis of the results.','The team utilized 42 samples.','The students submitted the final reports.']]
const job=schedule(rows).jobs[0]
const first='We analyzed the results.'
const second='The team used 42 samples.'
const third=rows[0][2]
test('numbered response has an independent sentence for each target',()=>{
  const prompt=contextPrompt(job,opts)
  assert.ok(prompt.includes('1. '+rows[0][0]+'\n2. '+rows[0][1]))
  assert.deepEqual(align(job,'1. '+first+'\n2. '+second+'\n3. '+third),[first,second,third])
  assert.deepEqual(align(job,'1. '+first+'\n3. '+third),[first,null,third])
  assert.deepEqual(align(job,'1. '+first+'\n2. Here is the rewrite.\n3. '+third),[first,null,third])
  for(const malformed of ['1. '+first+'\n1. '+first,'2. '+second+'\n1. '+first,'4. '+third,'1. '+second+'\n2. '+first,'1. '+first+'\nSummary: no edits'])assert.equal(align(job,malformed),null)
})
test('a changed quantity cannot be applied alongside a safe neighbor',()=>{
  const plan=analyze(rows[0].join(' '),opts)
  const candidates=align(job,'1. '+first+'\n2. The team used 48 samples.')
  const {after,report}=review(plan,[[[],[],[]]],[candidates])
  assert.equal(report.modelEdits,1)
  assert.equal(report.passages[0].neural,1)
  assert.equal(after,[first,rows[0][1],third].join(' '))
})
test('focused targets are ranked without changing paragraph order',()=>{
  const lines=['We went to the lake.','The cat slept in the sun.','She went for a walk.','The results were collected by the team.','It is important to note that we utilized a new tool in order to measure delays.']
  const plan=analyze(lines.join('\n'),opts)
  const rows=lines.map(s=>[s])
  const focused=schedule(rows,plan.flow.guide,'focused')
  assert.equal(focused.eligible,5)
  assert.equal(focused.jobs.length,3)
  assert.equal(focused.jobs[0].i,4)
  assert.deepEqual(schedule(rows,plan.flow.guide,'full').jobs.map(j=>j.i),[0,1,2,3,4])
  const output=review(plan,rewrite(plan)).after
  assert.ok(output.startsWith(lines.slice(0,3).join('\n')))
})
test('manual differences include relative quantities and statistical measures',()=>{
  assert.ok(audit('The rate rose by 10%.','The rate rose to 10%.').flags.includes('bindings'))
  assert.ok(audit('The median was 50.','The average was 50.').flags.includes('measurement'))
})
test('numbered model answers preserve newlines and only matching prompts are reused',async()=>{
  let calls=0
  const fake={tokenize:async()=>[1],createCompletion:async()=>{calls++;return '1. '+first+'\n2. '+second}}
  const go=j=>infer(fake,j,opts,()=>{})
  for(const j of [job,job,{...job,guide:'Results'}])assert.deepEqual(align(j,await go(j)),[first,second,null])
  assert.equal(calls,2)
})
test('browser model capacity error retains previous sentences',async()=>{
  let calls=0
  globalThis.LanguageModel={create:async()=>({destroy(){},prompt:async()=>{if(calls++)throw Error('capacity');return first}})}
  try{
    const response=await generate(rows[0].map(s=>[s]),opts,new AbortController().signal)
    assert.deepEqual(response,[[first],[null],[null]])
  }finally{delete globalThis.LanguageModel}
})
test('integer substitution cannot transfer unrelated dates, references or user locks',()=>{
  const values=['15','2024','0','12345','12.5%','[18]','100 ms','Campus-R1']
  const text=values.map(v=>'We utilized '+v+' in the test.').join('\n')
  const p=analyze(text,{...opts,terms:['utilized 2024','Campus-R1']})
  assert.equal(review(p,rewrite(p)).after,text.replace(/utilized (?!2024)/g,'used '))
})
test('action changes stay blocked after normalizing common paraphrases',()=>{
  const check=(source,model)=>review(analyze(source,opts),[[[]]],[[model]]).after
  for(const source of ['The team reviewed the results.','The team conducted an analysis of the results.']){
    assert.equal(check(source,'The team deleted the results.'),source)
  }
  assert.equal(check('We did not find any errors.','We found no errors.'),'We found no errors.')
  assert.equal(check('We did not find any errors.','We found no warnings.'),'We did not find any errors.')
})
