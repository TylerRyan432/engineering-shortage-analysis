// Deterministic workflow shortcuts, not hiring predictions or automated tasks.
import {actionQueue} from "./workspace_workflow.js";
import {intakeReview,localToday} from "./workspace_calc.js";
import {sameScope,scopeOf} from "./workspace_ops.js";

export function duePriorities(projects,today=localToday()){
  return actionQueue(projects.filter(p=>p.status==="Active"),{today}).filter(a=>["Open","Waiting"].includes(a.state)&&["Overdue","Due today"].includes(a.bucket));
}
export function suggestedStep(p){
  if(p.status!=="Active")return {tab:"portfolio",label:"Review project status",reason:"This project is not active. Review status before planning further search activity."};
  const gaps=intakeReview(p).filter(x=>!x.done);
  if(gaps.length)return {tab:"intake",label:"Review intake",reason:gaps.length+" intake item(s) need confirmation. Next: "+gaps[0].question};
  if(!p.cohorts.length)return {tab:"funnel",label:"Record recruiting activity",reason:"Intake review items are documented; no recruiting cohorts have been recorded yet. Add observed outcomes when available."};
  if(!(p.ops?.weekly||[]).some(w=>sameScope(w.scope,scopeOf(p))))return {tab:"weekly",label:"Prepare a progress update",reason:"No weekly update is saved for the current exact scope. Prepare one from recorded outcomes if appropriate."};
  return {tab:"meeting",label:"Prepare for the next client meeting",reason:"A same-scope weekly update exists. Review recorded actions, decisions and progress before the next discussion."};
}
