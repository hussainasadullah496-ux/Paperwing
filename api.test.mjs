import test from 'node:test'
import assert from 'node:assert/strict'
import {connection,endpoint,prepare,propose,providers,testConnection} from './dist/api.js'
import {analyze,rewrite,review} from './dist/revision.js'
const key='private-placeholder-1234'
const mock=(t,respond)=>t.mock.method(globalThis,'fetch',respond)
const reply=answer=>Response.json({choices:[{message:{content:answer},finish_reason:'stop'}]})
const opts={tone:'Professional',terms:['Campus-R1','unrelated private term'],strength:'Deep',styleHint:'Prefer short sentences.',model:true}
const signal=()=>new AbortController().signal
const config=()=>connection('openai','','gpt-4.1-mini',key)
const edit=async(rows,params=opts,abort=signal())=>propose(config(),prepare(rows,{},'full'),rows,params,abort,()=>{})
const line='The research team collected 42 results.'
test('fixed destinations ignore any previous custom address and omit API keys from serialization',async t=>{
  const f=mock(t,async()=>reply('OK'))
  for(const provider of Object.keys(providers)){
    const c=connection(provider,'https://custom.example/v2',providers[provider].model||'some/model:version',key)
    assert.ok(!JSON.stringify(c).includes(key))
    assert.equal(await testConnection(c,signal()),'OK')
  }
  assert.deepEqual(f.mock.calls.map(c=>c.arguments[0]),[
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    'https://api.openai.com/v1/chat/completions',
    'https://openrouter.ai/api/v1/chat/completions',
    'https://custom.example/v2/chat/completions'])
  for(const {arguments:[url,r]} of f.mock.calls){
    assert.equal(r.headers.Authorization,'Bearer '+key)
    assert.equal(r.credentials,'omit');assert.equal(r.cache,'no-store');assert.equal(r.redirect,'error')
    assert.ok(!url.includes(key)&&!r.body.includes(key)&&!r.body.includes(line))
    assert.equal(JSON.parse(r.body).messages[1].content,'Connection check.')
  }
})
test('custom endpoint uses HTTPS without query, embedded credentials or redirects',()=>{
  assert.equal(endpoint('custom','https://example.com/v1/chat/completions/'),'https://example.com/v1/chat/completions')
  for(const url of ['http://example.com','data:text/html,hello','https://user@host/v1','https://host/path?key=test','https://host/#x','/api','https://a\\b'])assert.throws(()=>endpoint('custom',url))
  assert.throws(()=>connection('custom','https://example.org/v1','','abc'))
  assert.throws(()=>connection('openai','','gpt-4.1-mini','a\nb'))
  assert.throws(()=>connection('gemini','','model',''))
})
test('only approved slots, relevant locks and derived style instructions leave the editor',async t=>{
  const rows=[['We checked the Campus-R1 connection first.'],[],['We measured the download time again.']]
  mock(t,async(url,r)=>{
    const [system,user]=JSON.parse(r.body).messages
    assert.match(system.content,/Prefer short sentences/)
    assert.doesNotMatch(r.body,/unrelated private term|secret sample|XXX/)
    const data=JSON.parse(user.content)
    assert.deepEqual(data.map(x=>x.locked),[['Campus-R1'],[]])
    return reply(JSON.stringify(data))
  })
  const result=await edit(rows,{...opts,sample:'secret sample',history:'XXX'})
  assert.deepEqual(result.output,rows)
  assert.equal(result.matched,2)
  assert.equal(result.requests,1)
})
test('batch mapping passes valid alternatives through the existing semantic review and blocks changed quantities',async t=>{
  const text='The committee reviewed each of the proposals.\n\n'+line
  const p=analyze(text,opts),rows=p.rows.map(r=>r.units?.map(u=>u.s)||[])
  mock(t,async()=>reply(JSON.stringify([{id:1,text:'The committee reviewed each proposal.'},{id:2,text:'The research team collected 54 results.'}])))
  const result=await edit(rows)
  const r=review(p,rewrite(p),result.output)
  assert.equal(r.after,'The committee reviewed each proposal.\n\n'+line)
  assert.equal(r.report.modelEdits,1)
})
test('misaligned or incomplete responses stop further billing attempts and cannot shift sentences',async t=>{
  const rows=Array.from({length:35},(_,i)=>['We tested the new model in run '+i+'.'])
  const f=mock(t,async()=>reply(JSON.stringify([{id:2,text:'We reviewed draft A.'}])))
  const result=await edit(rows)
  assert.equal(f.mock.callCount(),1);assert.match(result.issue,/aligned/)
  assert.equal(result.output.flat().filter(Boolean).length,0)
})
test('focused and full coverage batch separately, no submissions for skipped content',async t=>{
  const rows=Array.from({length:45},(_,i)=>['We examined the complete results in trial '+i+'.'])
  assert.equal(prepare(rows,{},'focused').scheduled,3)
  const f=mock(t,async(url,r)=>reply(JSON.parse(r.body).messages[1].content))
  assert.equal((await edit([[],['Too short.']])).requests,0)
  const result=await edit(rows)
  assert.equal(f.mock.callCount(),3);assert.deepEqual(result.output,rows)
})
test('provider errors, echoed secrets and transport failures are never passed through to history',async t=>{
  const vals=[401,403,404,429,500,'network','echo','invalid']
  const f=mock(t,async()=>{
    const item=vals.shift()
    if(item==='network')throw Error(key)
    if(item==='echo')return reply(key)
    if(item==='invalid')return new Response(key)
    return new Response('private '+key,{status:item})
  })
  while(vals.length){
    const r=await edit([[line]])
    assert.equal(r.matched,0);assert.ok(r.issue);assert.ok(!JSON.stringify(r).includes(key))
  }
  assert.equal(f.mock.callCount(),8)
})
test('finishing early retains completed batches and prevents subsequent transmissions',async t=>{
  const ctrl=new AbortController()
  const f=mock(t,async(url,r)=>{
    if(f.mock.callCount()===0)return reply(JSON.parse(r.body).messages[1].content)
    ctrl.abort('finish')
    return reply('no')
  })
  const rows=Array.from({length:42},(_,i)=>['We checked test number '+i+'.'])
  const result=await edit(rows,opts,ctrl.signal)
  assert.equal(result.matched,20);assert.equal(result.skipped,true);assert.equal(f.mock.callCount(),2)
})
test('repeated sentences and skipped structure keep their original positions',async t=>{
  const rows=[[line],[],[line],['We reviewed the original measurements.']]
  mock(t,async(url,r)=>reply(JSON.parse(r.body).messages[1].content))
  assert.deepEqual((await edit(rows)).output,rows)
})
test('a cancelled request never starts and a partial response cannot enter the editor',async t=>{
  const f=mock(t,async()=>Response.json({choices:[{message:{content:'some text'},finish_reason:'length'}]}))
  const aborted=new AbortController()
  aborted.abort()
  const canceled=await edit([[line]],opts,aborted.signal)
  assert.equal(canceled.skipped,true)
  assert.equal(f.mock.callCount(),0)
  const result=await edit([[line]])
  assert.equal(result.matched,0)
  assert.match(result.issue,/complete Chat/)
})
