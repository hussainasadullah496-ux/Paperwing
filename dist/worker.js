import {analyze,review,rewrite} from './revision.js'

let plan,variants,processing=0
self.onmessage=({data})=>{
  const started=performance.now()
  try{
    if(data.phase===0){
      plan=analyze(data.text,data.options)
      processing=performance.now()-started
      self.postMessage({...plan.stats,guide:plan.flow.guide,
        segments:data.options.dedicated||data.options.model?plan.rows.map(row=>row.skip?[]:row.units.map(u=>u.s)):undefined})
    }else if(data.phase===1){
      variants=rewrite(plan)
      processing+=performance.now()-started
      self.postMessage({ready:true})
    }else{
      const revision=review(plan,variants,data.modelText)
      revision.report.processing=processing+performance.now()-started
      self.postMessage(revision)
      plan=variants=null
    }
  }catch{self.postMessage({error:true})}
}
