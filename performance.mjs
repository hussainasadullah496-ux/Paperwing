// Standalone Node CPU benchmark. All fixtures generated, no UI delays or model weights.
import {performance} from 'node:perf_hooks'
import {createHash} from 'node:crypto'
import {analyze,rewrite,review} from './dist/revision.js'
import {count} from './dist/editor.js'
const opts={tone:'Natural',strength:'Deep',terms:['Campus-R1']}
const mixed=[
 'The team conducted an analysis of the data from trial N.',
 'In order to compare the results, we utilized dataset N.',
 'Our team did not observe any problems in experiment N.',
 'The test lasted N minutes and covered the entire route.',
 'The results were collected by our team in trial N.',
 'Because the connection failed, we repeated the experiment N times.',
 'It is worth noting that N participants completed the survey.',
 'Network traffic may increase by N percent during the exams.'
]
const fixtures={
 unique:Array.from({length:176},(_,i)=>mixed[i%8].replace(/\bN\b/,String(i+1))).join(' '),
 repeated:'We do not utilize other tools for this specific purpose. '.repeat(200),
 short:mixed.map((t,i)=>t.replace(/\bN\b/,String(i+1))).join(' ')
}
function measure(draft){
 const t0=performance.now(),plan=analyze(draft,opts),t1=performance.now()
 const candidates=rewrite(plan),t2=performance.now()
 const {after}=review(plan,candidates),t3=performance.now()
 return [t1-t0,t2-t1,t3-t2,t3-t0,createHash('sha256').update(after).digest('hex').slice(0,12)]
}
measure(fixtures.short)
for(const [key,text] of Object.entries(fixtures)){
 const runs=Array.from({length:9},()=>measure(text))
 const med=i=>Number(runs.map(x=>x[i]).sort((a,b)=>a-b)[4].toFixed(2))
 console.log(key,count(text),'words', {analyze:med(0),rewrite:med(1),review:med(2),totalMs:med(3),digest:runs[0][4]})
}
