import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze,rewrite,review} from './dist/revision.js'
import {modelVoice,preferences,describe,suggestions,adapt} from './dist/voice.js'
import {contextPrompt} from './dist/context.js'
const uk={spelling:'uk',forms:'full',diction:'formal',rhythm:'short'}
const us={spelling:'us',forms:'contract',diction:'plain',rhythm:'flowing'}
const run=(str,style,extra={},model)=>{const p=analyze(str,{style,...extra});return review(p,rewrite(p),model).after}
const sample="We often check the colour of the leaves outside. We don’t write about them. We don't often visit the centre."
const draft="We don't often analyze the color of the samples."
const preferred="We do not frequently analyse the colour of the samples."
test('model uses independent evidence and excludes protected material',()=>{
  const a=modelVoice(sample)
  assert.deepEqual(a.style,{rhythm:'short',forms:'contract',spelling:'uk',diction:'plain'})
  assert.deepEqual(modelVoice(sample+'\n# My notes\n“we do not often analyze the color”\n- I am sure\n\x60\x60\x60\nwe do not analyze the color\n\x60\x60\x60\nReferences\nWe are often mentioned.'),a)
  assert.deepEqual(modelVoice('We do not analyse the colour.').style,{})
  assert.deepEqual(modelVoice(sample.repeat(60)).style,{})
})
test('mixed signals, possessives and outliers do not set preferences',()=>{
  const a=modelVoice("The editor's work is good. We don't analyze the colour of the sky here. We do not compare the team’s notes.")
  assert.deepEqual(a.evidence.forms,[1,1])
  assert.equal(a.style.forms,undefined)
  assert.equal(a.style.spelling,undefined)
  assert.equal(a.style.diction,undefined)
  assert.equal(modelVoice('We took notes. We went home. '+'A very unusual story about a meeting '.repeat(10)+'.').style.rhythm,undefined)
})
test('saved choices and generated style directions exclude raw sample content',()=>{
  const raw={...uk,terms:'secret',sample,forms:'Please include my sample'}
  assert.deepEqual(preferences(raw),{rhythm:'short',diction:'formal',spelling:'uk'})
  assert.equal(describe(null),'')
  assert.doesNotMatch(JSON.stringify(modelVoice(sample)),/leaves|outside/)
  const prompt=contextPrompt({current:draft},{sample:describe(raw)})
  assert.match(prompt,/British spelling/)
  assert.doesNotMatch(prompt,/leaves|secret|include my sample/)
})
test('corrections yield only reversible category choices',()=>{
  assert.deepEqual(suggestions(draft,preferred),{spelling:'uk',forms:'full',diction:'formal'})
  assert.deepEqual(suggestions(preferred,draft),{spelling:'us',forms:'contract',diction:'plain'})
  assert.deepEqual(suggestions(draft,draft),{})
  assert.deepEqual(suggestions('"color"','"colour"'),{})
  assert.deepEqual(suggestions(draft,'Our new colour study added 72 records.'),{})
  assert.deepEqual(suggestions('We analyze the colour of the fruit.','We analyse the color of the fruit.'),{})
  assert.deepEqual(suggestions('We checked the forms, we also wrote down each response.','We checked the forms. We also wrote down each response.'),{rhythm:'short'})
})
test('voice controls override conflicting tones in both directions',()=>{
  assert.equal(run(draft,uk,{tone:'Casual'}),preferred)
  assert.equal(run(preferred,us,{tone:'Academic'}),draft)
  assert.equal(run('We are not ready for the meeting.',us,{tone:'Academic'}),"We aren't ready for the meeting.")
  assert.equal(run('We analyzed the color.\n\nWe analyzed the color again.',uk),'We analysed the colour.\n\nWe analysed the colour again.')
})
test('rhythm changes eligible splits and joins',()=>{
  const text='We checked the dates. We reviewed the logs.'
  assert.equal(run(text,{rhythm:'short'}),text)
  assert.equal(run(text,{rhythm:'flowing'}),'We checked the dates and reviewed the logs.')
  const clause='We analyze the color of the oil before we start the trial, and we record the results in a table.'
  assert.equal(run(clause,{rhythm:'short'}),clause.replace(', and we','. We'))
  assert.equal(run(clause,{rhythm:'flowing'}),clause)
})
test('protected terms and quotations survive personalized editing',()=>{
  const text='We analyze the color index in “The Color Center” [3] and monitor behavior.'
  assert.equal(run(text,uk,{terms:['color index']}),'We analyse the color index in “The Color Center” [3] and monitor behaviour.')
  assert.equal(adapt('The Color Center uses color and \x60color\x60.',uk,[]),'The Color Center uses colour and \x60color\x60.')
  const block='# The color index\n- We analyze the color.\nReferences\nWe analyze the color.'
  assert.equal(run(block,uk),block)
})
test('verb refinement respects inflection, modality, modifiers and locks',()=>{
  const cases=[['We conducted an evaluation of the system.','We evaluated the system.'],['Our team performs an assessment of the evidence.','Our team assesses the evidence.'],['We may carry out a comparison of the models.','We may compare the models.'],['They are conducting an examination of the data.','They are examining the data.']]
  for(const [s,t] of cases)assert.equal(run(s,uk),t)
  assert.equal(run(cases[0][0],uk,{terms:['an evaluation of']}),cases[0][0])
  const modified='They conducted an independent evaluation of the system.'
  assert.equal(run(modified,uk),modified)
})
test('voice preferences never excuse changed model quantities or negation',()=>{
  const before='The color of 42 samples did not change.'
  for(const proposal of ['The colour of 43 samples did not change.','The colour of 42 samples did change.']){
    assert.equal(run(before,uk,{dedicated:true},[[proposal]]),'The colour of 42 samples did not change.')
  }
})
test('overlapping auxiliaries and coordinated splits give useful suggestions',()=>{
  assert.deepEqual(suggestions('We will not leave.','We won’t leave.'),{forms:'contract'})
  assert.deepEqual(suggestions('We aren’t ready.','We are not ready.'),{forms:'full'})
  assert.deepEqual(suggestions('We checked the original forms, and we also wrote down each response.','We checked the original forms. We also wrote down each response.'),{rhythm:'short'})
})
