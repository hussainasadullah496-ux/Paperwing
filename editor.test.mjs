import assert from 'node:assert/strict'
import {edit,count,profile,acceptable} from './dist/editor.js'
import {diffWordsWithSpace} from './dist/vendor/diff.js'
const original='It is important to note that our team conducted an analysis of 120 study plans.'
assert.equal(edit(original),'Our team analyzed 120 study plans.')
assert.equal(edit('The data were collected by us in 2024.'),'We collected the data in 2024.')
assert.equal(edit('By leveraging advanced technologies, organizations can enhance productivity.'),'Organizations can improve productivity by using advanced technologies.')
assert.equal(edit('We do not utilize email.'),"We don't use email.")
assert.equal(edit('We do not utilize email.',{sample:'My words are all written out.'}),'We do not use email.')
assert.equal(edit('We do not utilize email.',{tone:'Professional'}),'We do not use email.')
assert.equal(edit('The purpose of this study is to identify new trends.',{tone:'Academic'}),'This study aims to identify new trends.')
assert.equal(edit('We utilize Packet Tracer on Campus-R1 [12].',{terms:['utilize','Packet Tracer']}),'We utilize Packet Tracer on Campus-R1 [12].')
const quotes='“I do not utilize it.” https://example.com/important [2]\n\n“More” (Asad, 2026)'
assert.equal(edit(quotes),quotes)
assert.equal(acceptable('ICMP dropped 0 packets [1].','ICMP dropped 1 packet [1].',[]),false)
assert.equal(acceptable('The result was not good.','The result was good.',[]),false)
assert.equal(acceptable('Use the new draft.','Use the latest draft.',['new draft']),false)
assert.equal(profile('We made this. It works.').mean,2.5)
const large='We do not utilize other tools for this specific purpose. '.repeat(200)
assert.equal(count(large),2000)
assert.equal(edit(large),"We don't use other tools for this specific purpose. ".repeat(200))
assert.equal(diffWordsWithSpace('we try','we tried').length,3)
console.log('Passed all editor tests')

import {analyze,review,rewrite} from './dist/revision.js'
import {readDraft} from './dist/files.js'
function run(input,opts={},proposed){
  const plan=analyze(input,{tone:'Natural',...opts})
  return review(plan,rewrite(plan),proposed)
}
const academicText='The goal of this study is to examine how students learn. The results were analyzed by the researchers in 2024.\n\nThe results may not apply to the entire campus [3].'
assert.equal(run(academicText).after,'This study aims to examine how students learn. The researchers analyzed the results in 2024.\n\nThe results may not apply to the entire campus [3].')
assert.equal(run('Artificial intelligence has emerged as a transformative force, revolutionizing industries and reshaping the way we live and work.').after,'Artificial intelligence is now revolutionizing industries and changing how we live and work.')
assert.equal(run('The documents were examined by Mark.').after,'Mark examined the documents.')
assert.equal(run('It is important to note that the results of this study suggest that there is a positive correlation between the two variables.').after,'This study suggests that the two variables are positively correlated.')
assert.equal(run('The goal of this study is to examine how students learn.',{light:true}).after,'The goal of this study is to examine how students learn.')
assert.equal(run('It is essential to ensure that we are utilizing our resources efficiently.').after,"We need to make sure we're using our resources efficiently.")
assert.equal(run(large).after,"We don't use other tools for this specific purpose. ".repeat(200))
assert.equal(run('My cat slept in the sun.').after,'My cat slept in the sun.')
const audit='The network may not reach 50 Mbps [4]. We never saw a drop.'
for(const bad of ['The network may reach 50 Mbps [4]. We never saw a drop.',audit.replace('may','will'),audit.replace('50','60'),audit.replace('[4]','[1]'),audit.replace('Mbps','GHz')]){
  assert.equal(run(audit,{},bad).after,audit)
}
const plan=analyze('We utilize 100 units [8].',{tone:'Natural'})
assert.equal(review(plan,[[[{text:'We use 10 units [8].',kind:'wording'},{text:'We use 100 units [8].',kind:'wording'}]]]).after,'We use 100 units [8].')
assert.equal(run('“Do not utilize” is a quotation.\n\n# Code\n```\nWe utilize this.\n```').after,'“Do not utilize” is a quotation.\n\n# Code\n```\nWe utilize this.\n```')
assert.equal(await readDraft(new File(['Line one\r\nLine two'],'draft.txt')),'Line one\nLine two')
await assert.rejects(readDraft(new File(['word '.repeat(10001)],'too-big.md')),/10,000/)
await assert.rejects(readDraft(new File([''],'empty.txt')),/empty/)
console.log('Passed review, rewrite, preservation and input tests')

for(const tone of ['Natural','Casual','Academic','Professional']){
  for(const strength of ['Light','Balanced','Deep']){
    const opts={tone,strength}
    for(const source of ['I know where you are and what you need.','The report explains who they are, not where they live.','Are you sure?']){
      assert.equal(run(source,opts).after,source)
    }
    const aim='The objective of this study is to determine whether the policy works.'
    const check=run(aim,opts,'This study determines whether the policy works.')
    assert.match(check.after,/(?:objective|aims to|seeks to)/)
    const combined=run('The app helps parents plan meals. The app helps parents share shopping lists. The app helps parents save recipes.',opts)
    if(strength==='Light')assert.equal(combined.report.changed,0)
    else assert.equal(combined.after,'The app helps parents plan meals, share shopping lists, and save recipes.')
    const protectedPhrase='We utilized our findings.'
    assert.equal(run(protectedPhrase,{...opts,terms:[protectedPhrase]}).after,protectedPhrase)
    const adjacent=run('The system has the potential to reduce costs. We utilized two datasets.',opts,'The system reduces costs. We used two datasets.')
    assert.equal(adjacent.after,'The system has the potential to reduce costs. We used two datasets.')
    assert.equal(adjacent.report.edits.length,1)
    assert.equal(adjacent.report.edits[0].from,46)
  }
}
const plural=run('This paper aims to investigate the relationship between study habits and grades.').after
assert.match(plural,/study habits relate to grades/)
assert.match(run('This paper aims to investigate the relationship between temperature and pressure.').after,/temperature relates to pressure/)
assert.equal(run('These findings is a important part of the the study.').after,'These findings are an important part of the study.')
assert.equal(run('Because the connection failed, we repeated the experiment.',{strength:'Deep'}).after,'We repeated the experiment because the connection failed.')
assert.equal(run('The device measures pressure. The device measures temperature.').after,'The device measures pressure and temperature.')
for(const source of ['The monitor records 25 items. The monitor records 30 items.','The device measures pressure. The device does not measure temperature.','The team tracks expenses today. The team tracks revenue tomorrow.']){
  assert.equal(run(source,{tone:'Professional'}).after,source)
}
const directionInput='The costs may increase by 30%.'
assert.equal(run(directionInput,{},'The costs may decrease by 30%.').after,directionInput)
const spanInput='  We utilized samples.  We utilized data.  \n\nWe utilized equipment.'
const spanOutput=run(spanInput)
assert.equal(spanOutput.after,'  We used samples.  We used data.  \n\nWe used equipment.')
assert.deepEqual(spanOutput.report.edits.map(e=>spanInput.slice(e.from,e.to)),['We utilized samples.','We utilized data.','We utilized equipment.'])
console.log('Passed Phase 3.2 tone, strength, context, grammar and rejection tests')
