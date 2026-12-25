// Run with node benchmark.mjs [optional-output-file.json].
// Fixed Phase 3.1 examples. The two literary controls come from
// Lewis Carroll, Alice's Adventures in Wonderland, II (Project Gutenberg 11)
// and Jane Austen, Pride and Prejudice, I (Project Gutenberg 1342).
// All other passages are synthetic fixtures. No production drafts are used.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {analyze,review,rewrite} from './dist/revision.js'
import {count} from './dist/editor.js'
const cases=[
['academic','The results were collected by our team in 2024. We did not find a significant difference [3].',['2024','[3]']],
['academic','The findings suggest that traffic may rise by 12.5% during exams (Khan, 2025).',['suggest','may','12.5%','(Khan, 2025)']],
['academic','This paper aims to investigate the relationship between study habits and academic performance among undergraduate students.'],
['academic','In order to measure delay, we utilized Campus-R1 and 6 hosts. No packets were dropped.',['Campus-R1','6','No packets']],
['academic','The objective of this study is to determine whether students can predict network congestion.'],
['academic','It is worth noting that the proposed method could reduce latency from 25 ms to 18 ms [7].',['could','25 ms','18 ms','[7]']],
['work','Please do not hesitate to contact me if you require assistance.'],
['work','I am writing to inform you that the meeting has been postponed until Friday.',['Friday']],
['work','We need to make a decision about the budget prior to the end of the week.'],
['work','If the client does not approve the design, we will not publish it.'],
['work','The organization is committed to fostering an environment of collaboration and innovation across all departments.'],
['work','Please ensure the invoice reaches Ali by 5 p.m. on 22 June.',['Ali','5 p.m.','22 June']],
['general','The rapid advancement of technology has fundamentally altered how individuals interact with one another.'],
['general','In today’s digital world, a large number of people utilize mobile applications on a daily basis.'],
['general','Education plays a vital role in shaping the future of individuals and societies.'],
['general','The app helps parents plan meals. The app helps parents share shopping lists. The app helps parents save recipes.'],
['general','By tracking monthly expenses, people can identify spending patterns and make informed decisions.'],
['general','The bus arrived late because the road was closed, and we missed the opening minutes of the show even though we left home early.'],
['stress','We may not see a reduction. The estimate is approximately 30% [2].',['may not','30%','[2]']],
['stress','I know where you are and what you need.'],
['stress','The system has the potential to reduce costs. We utilized two datasets.'],
['stress','Please do not change “utilize” or https://example.org/study.',['“utilize”','https://example.org/study']],
['stress','The company has leverage over the supplier. Its shares fell by 3%.',['leverage','3%']],
['stress','Our goal is to assist in the development of tools that facilitate communication.'],
['control','“Curiouser and curiouser!” cried Alice'],
['control','It is a truth universally acknowledged, that a single man in possession of a good fortune must be in want of a wife.'],
['control','I missed the bus. My sister drove me home.'],
['control','The rain stopped at noon. We went outside.'],
['control','She wrote “Leave it alone.” Then she left.'],
['control','We measured the delay twice. Both readings were 6 ms.']
]
const rows=[]
for(const strength of ['Light','Balanced','Deep']){
  for(const tone of ['Natural','Professional','Casual','Academic']){
    let revised=0,controls=0,details=0,totalWords=0
    for(const [idx,[group,input,anchors=[]]] of cases.entries()){
      const plan=analyze(input,{tone,strength,terms:['Campus-R1']})
      const {after:output,report}=review(plan,rewrite(plan))
      const changed=input!==output
      const missing=anchors.filter(a=>!output.includes(a))
      rows.push({id:idx+1,group,tone,strength,input,output,changed,wordsBefore:count(input),wordsAfter:count(output),anchors,missing,report})
      assert.deepEqual(missing,[],strength+' '+tone+' case '+(idx+1))
      details+=anchors.length
      if(group==='control'){
        assert.equal(output,input)
        controls++
      }else{
        revised+=Number(changed)
        totalWords+=count(output)
      }
    }
    console.log(strength,tone,{revised,totalWords,controls,details})
  }
}
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify(rows,null,2))
