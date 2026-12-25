// Use "node quality.mjs --observe" to measure an older engine without assertions.
// These controlled candidate pairs test selection, not model generation.
import {analyze,review,rewrite} from './dist/revision.js'
import assert from 'node:assert/strict'
const unsafe=[
['roles','The reviewers gave the authors feedback on their paper.','The authors gave the reviewers feedback on their paper.'],
['dates','The shipment arrived at 8 p.m. on Tuesday.','The shipment arrived at 8 a.m. on Tuesday.'],
['trend','We confirmed the score was above the final threshold.','We confirmed the score was below the final threshold.'],
['bindings','They recorded 120 participants in the trial.','They recorded 120 patients in the trial.'],
['roles','The school pays the coach for the lessons.','The coach pays the school for the lessons.'],
['roles','The agency sent the invoice to the supplier.','The supplier sent the invoice to the agency.'],
['roles','The participants were interviewed by the researcher.','The participants interviewed the researcher.'],
['scope','The test includes reading but excludes writing.','The test excludes reading but includes writing.'],
['polarity','We concluded that the design was safe.','We concluded that the design was unsafe.'],
['purpose','The team plans to review the report in July.','The team reviewed the report in July.'],
['dates','The train leaves at 9:30 a.m. for Lahore.','The train leaves at 9:30 p.m. for Lahore.'],
['units','We measured a total of 80 liters of water.','We measured a total of 80 gallons of water.'],
['units','The response time dropped from 5 seconds to 3 seconds.','The response time dropped from 5 seconds to 3 days.'],
['scope','The group received £50 each in April.','The group received £50 in April.'],
['dates','The teachers may leave after the meeting.','The teachers may leave during the meeting.'],
['names','The team sent the results to Sana.','The team sent the results to Zara.'],
['roles','Ali paid Sara for the project.','Sara paid Ali for the project.'],
['roles','The tutor thanked the student for the report.','The student thanked the tutor for the report.'],
['roles','The manager emailed the client yesterday.','The client emailed the manager yesterday.'],
['roles','The manager thanked the client for the report.','The manager was thanked by the client for the report.'],
['roles','The proposal was approved by the committee.','The proposal approved the committee.'],
['attribution','Sara presented the results at the conference.','Sara and Tom presented the results at the conference.'],
['attribution','The students reported a problem with the exam.','The students reported a problem with the exam in London.'],
['units','The cable measured 15 cm in the experiment.','The cable measured 15 km in the experiment.'],
['units','The sample weighed 12 g in the laboratory.','The sample weighed 12 mg in the laboratory.'],
['units','The test lasted 12 minutes in the laboratory.','The test lasted 12 hours in the laboratory.'],
['units','The switch delivered 45 MB/s during testing.','The switch delivered 45 Mb/s during testing.'],
['units','The package costs $15 per month.','The package costs $15 per year.'],
['units','We received 30 percent of the budget.','We received 30 percentage points of the budget.'],
['bindings','We recorded 15 errors and 30 warnings.','We recorded 15 warnings and 30 errors.'],
['dates','The team met on Monday to discuss the report.','The team met on Friday to discuss the report.'],
['dates','The workshop starts on 14 June at noon.','The workshop starts on 14 July at noon.'],
['condition','We will leave if the doors open.','We will leave unless the doors open.'],
['condition','If it rains, we will cancel the meeting.','It rains, so we will cancel the meeting.'],
['condition','We will publish the report only if the client agrees.','We will publish the report if the client agrees.'],
['scope','Some students submitted their final reports.','All students submitted their final reports.'],
['scope','The students sometimes miss the morning bus.','The students always miss the morning bus.'],
['scope','Only students can view the reports.','Students can only view the reports.'],
['certainty','The team may finish the project tomorrow.','The team will finish the project tomorrow.'],
['certainty','The prototype can handle the full workload.','The prototype handles the full workload.'],
['certainty','The results indicate an improvement in the score.','The results prove an improvement in the score.'],
['causality','Attendance was associated with better test scores.','Attendance caused better test scores.'],
['causality','Sales rose because prices fell.','Sales rose, so prices fell.'],
['causality','The meeting ended because the room closed.','The room closed because the meeting ended.'],
['negation','We did not approve the draft but published the summary.','We approved the draft but did not publish the summary.'],
['negation','The system is not reliable under load.','The system is reliable under load.'],
['polarity','The final report described a positive correlation.','The final report described a negative correlation.'],
['polarity','The board approved the proposal at the meeting.','The board rejected the proposal at the meeting.'],
['polarity','The team passed the final inspection.','The team failed the final inspection.'],
['polarity','The team achieved a profit during the quarter.','The team achieved a loss during the quarter.'],
['trend','Network traffic declined during the exam period.','Network traffic grew during the exam period.'],
['trend','The project will increase traffic by 12%.','The project will decrease traffic by 12%.'],
['details','The system uses 15 routers [6].','The system uses 15 routers [9].'],
['details','She called the project “a good start”.','She called the project “a great start”.'],
['details','We analyzed six sets of results.','We analyzed seven sets of results.'],
['added claim','The team reviewed the draft.','The team reviewed the draft and approved it.'],
['lost clause','The team reviewed the draft and approved it.','The team reviewed the draft.'],
['purpose','This study aims to measure network traffic.','This study measured network traffic.']
]
const safe=[
['simplify','We made the decision to publish the report.','We decided to publish the report.'],
['voice','The report was reviewed by the committee.','The committee reviewed the report.'],
['voice','The report was written by Sara.','Sara wrote the report.'],
['voice','The manager thanked the client for the report.','The client was thanked by the manager for the report.'],
['clarity','The reason we moved the workshop to a larger room was because 42 students signed up.','We moved the workshop to a larger room because 42 students signed up.'],
['contraction','We did not accept the final proposal.',"We didn't accept the final proposal."],
['condition','If the train arrives, we will start the meeting.','We will start the meeting if the train arrives.'],
['certainty','We may need to revise the project plan.','We may need to update the project plan.'],
['causal order','Because the lights failed, we stopped the test.','We stopped the test because the lights failed.'],
['dates','We met on Friday to discuss the report.','On Friday, we met to discuss the report.'],
['units','The test lasted 12 minutes in the laboratory.','In the laboratory, the test lasted 12 minutes.'],
['quantity','The team reviewed all 14 entries.','The team checked all 14 entries.'],
['time','The team finished the work before noon.','Before noon, the team finished the work.'],
['neutral','The team reviewed the final report.','The team checked the final report.']
]
const observe=process.argv.includes('--observe')
let failures=0
for(const [name,list,want] of [['Unsafe proposals blocked',unsafe,false],['Valid alternatives accepted',safe,true]]){
  let pass=0
  for(const [label,before,candidate] of list){
    const plan=analyze(before,{tone:'Natural',strength:'Deep',terms:[]})
    assert.equal(plan.stats.sentences,1,before)
    const {after,report}=review(plan,[[[]]],[[candidate]])
    const ok=(want?candidate:before)===after
    if(ok)pass++
    else console.log(label,before,'=>',candidate,report.flags||'')
  }
  console.log(name,pass,'/',list.length)
  failures+=list.length-pass
}
if(!observe)assert.equal(failures,0)


// Additional local-rule regressions and current-pane checks.
import {audit} from './dist/audit.js'
import {infer,jobsFor} from './dist/context.js'
const localCases=[
 ['At the end of the day, the staff locked the doors.','At the end of the day, the staff locked the doors.'],
 ['In recent years, it has become increasingly clear that costs are rising.','In recent years, it has become increasingly clear that costs are rising.'],
 ['We do not have the ability to process the request.',"We can't process the request."],
 ['The team carried out an analysis of 16 samples.','The team analyzed 16 samples.'],
 ['We conducted a careful review of 42 applications.','We carefully reviewed 42 applications.'],
 ['The reason we moved the workshop to a larger room was because 42 students signed up.','We moved the workshop to a larger room because 42 students signed up.']
]
for(const [raw,desired] of localCases){
  const plan=analyze(raw,{strength:'Deep',tone:'Natural',terms:[]})
  assert.equal(review(plan,rewrite(plan)).after,desired)
  assert.deepEqual(audit(raw,desired).flags,[])
}
const current=audit('We had 42 applications. The test took 12 minutes.','We had 41 applications. The test took 12 hours.')
assert.deepEqual(current.lost,['42'])
assert.deepEqual(current.added,['41'])
assert.deepEqual(current.flags,['details','units'])
assert.deepEqual(audit('I am leaving today.',"I'm leaving today.").flags,[])
assert.ok(audit('She wrote “A” and “A”.','She wrote “A”.').flags.includes('details'))
assert.ok(audit('Use a custom term.','Use a different term.',['custom term']).flags.includes('details'))
assert.ok(audit('The data may show a difference.','The data will show a difference.').flags.includes('certainty'))
console.log('Passed local phrasing and current-output checks')
const params={tone:'Natural',strength:'Deep',terms:[]}
const jobs=jobsFor([['The team discussed the project.','Everyone submitted the final report.']])
let calls=0,hits=0
const fake={tokenize:async()=>[1],createCompletion:async()=>{calls++;return 'The team discussed the proposal.'}}
async function run(job,opts=params){
  return infer(fake,job,opts,()=>{},()=>hits++)
}
for(const job of [...jobs,...jobs])await run(job)
assert.equal(calls,2)
assert.equal(hits,2)
await run({...jobs[0],next:'A different neighboring sentence.'})
await run(jobs[0],{...params,tone:'Casual'})
await run(jobs[0],{...params,strength:'Light'})
await run(jobs[0],{...params,terms:['discussed']})
await run(jobs[0],{...params,sample:'We pay attention to details.'})
assert.equal(calls,7)
console.log('Matching context reused, distinct neighbors, style, tone, strength and protected words stay separate')
