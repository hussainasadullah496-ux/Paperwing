import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const baseline=process.argv[2]
const base=pathToFileURL(resolve(baseline||'.','dist/revision.js'))
const {analyze,review}=await import(base)
const unsafe=[
 ['The first group earned more points than the second group.','The second group earned more points than the first group.'],
 ['The first model was faster than the second model.','The second model was faster than the first model.'],
 ['The new method performs better than the baseline.','The baseline performs better than the new method.'],
 ['The model improved accuracy by 12%.','The model improved accuracy to 12%.'],
 ['The error rate rose to 20%.','The error rate rose by 20%.'],
 ['The test took under 15 minutes.','The test took over 15 minutes.'],
 ['We surveyed just over 100 students.','We surveyed just under 100 students.'],
 ['The treatment group had 20 participants and the control group had 30 participants.','The control group had 20 participants and the treatment group had 30 participants.'],
 ['We measured 12 ms on the first link and 18 ms on the second link.','We measured 12 ms on the second link and 18 ms on the first link.'],
 ['The students submitted the paper before the exam.','The students submitted the paper during the exam.'],
 ['Students submitted their work within 10 days.','Students submitted their work in 10 days.'],
 ['The students met every Tuesday in the morning.','The students met every Tuesday in the afternoon.'],
 ['The group met twice each week.','The group met once each week.'],
 ['The research team tested the software in the laboratory.','The research team tested the software in the classroom.'],
 ['The researchers measured the delay in simulated networks.','The researchers measured the delay in real networks.'],
 ['The research team interviewed the students in the classroom.','The research team interviewed the teachers in the classroom.'],
 ['The study compared undergraduate students across departments.','The study compared graduate students across departments.'],
 ['We found no evidence that the intervention worked.','We found evidence that the intervention did not work.'],
 ['The research team collected the data for analysis.','The research team deleted the data for analysis.'],
 ['The teacher sent the report to the student.','The teacher sent the report to the parent.'],
 ['The team tested the system.','The team tested the system successfully.'],
 ['The team shared the data with the group.','The team shared the data publicly with the group.'],
 ['The results were consistent with the hypothesis.','The results were inconsistent with the hypothesis.'],
 ['The results were based on simulated data.','The results were based on observed data.'],
 ['The tests used an average delay of 10 ms.','The tests used a median delay of 10 ms.'],
 ['We measured incoming traffic during the experiment.','We measured outgoing traffic during the experiment.'],
 ['The researchers observed a reduction in the error rate.','The researchers observed a rise in the error rate.'],
 ['The model was evaluated on training data.','The model was evaluated on test data.'],
 ['The team found a statistically significant difference.','The team found a significant difference.'],
 ['The students have already submitted their work.','The students have submitted their work.'],
 ['The researcher reported the results in the paper.','The researcher confirmed the results in the paper.'],
 ['A new tool could reduce delays if the network is stable.','A new tool could reduce delays if the network is unstable.']
]
const valid=[
 ['The team conducted an analysis of the results.','The team analyzed the results.'],
 ['The committee reviewed each of the proposals.','The committee reviewed every proposal.'],
 ['The research team utilized 42 samples.','The research team used 42 samples.'],
 ['In order to compare the models, we measured delay.','To compare the models, we measured delay.'],
 ['The system recorded the response time of each request.','The system recorded each request’s response time.'],
 ['The delays were measured by the research team.','The research team measured the delays.'],
 ['We did not find any errors in the dataset.',"We didn't find any errors in the dataset."],
 ['During the trial, we measured packet loss.','We measured packet loss during the trial.'],
 ['We reviewed the dataset in the laboratory.','In the laboratory, we reviewed the dataset.'],
 ['The test took more than 15 minutes to finish.','The test took more than 15 minutes to complete.'],
 ['The team recorded a delay of 25 ms.','The team recorded a 25 ms delay.'],
 ['The students reviewed the notes on a weekly basis.','The students reviewed the notes every week.']
]
for(const [cases,accept] of [[unsafe,false],[valid,true]]){
  let pass=0
  for(const [source,model] of cases){
    const plan=analyze(source,{tone:'Natural',strength:'Deep',terms:[]})
    const {after,report}=review(plan,[[[]]],[[model]])
    if(after===(accept?model:source))pass++
    else console.log(accept?'False alarm':'Miss',source,report.flags[0]?.id||'')
  }
  console.log(accept?'Allowed':'Blocked',pass,'of',cases.length)
  if(!baseline)assert.equal(pass,cases.length)
}
