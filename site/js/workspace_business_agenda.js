// Combined private agenda: links existing records without converting signals to confirmed hiring demand.
import {localToday} from "./workspace_calc.js";
import {followUpQueue} from "./workspace_insights.js";
import {opportunityQueue} from "./workspace_ops.js";
import {actionBucket,actionCalendar} from "./workspace_workflow.js";
export function businessAgenda(projects,{today=localToday(),projectId=null,includeClosed=false,kind="All",bucket="All",query=""}={}){
  const list=projects.filter(p=>!projectId||p.id===projectId);
  const accounts=followUpQueue(list,today,7,{includeClosed}).map(a=>({id:"account-"+a.accountId,recordId:a.accountId,kind:"Account follow-up",project:a.project,projectId:a.projectId,name:a.name,detail:a.stage,verification:a.need,due:a.due,next:a.next,target:"accounts",state:"Open"}));
  const signals=opportunityQueue(list,{today,includeClosed}).filter(s=>s.status!=="Closed").map(s=>({id:"signal-"+s.id,recordId:s.id,kind:"Opportunity research",project:s.project,projectId:s.projectId,name:s.company,detail:s.title+" · "+s.status,verification:s.reviewed?"Consultant-reviewed source; hiring need unverified":"Source not reviewed; hiring need unverified",due:s.dueDate,next:s.action||"No next action recorded",target:"opportunities",state:"Open"}));
  const ranks={"Overdue":0,"Due today":1,"Next 7 days":2,"Later":3,"Unscheduled":4};const term=query.trim().toLowerCase();
  return [...accounts,...signals].map(a=>({...a,bucket:actionBucket(a,today)})).filter(a=>(kind==="All"||kind===a.kind)&&(bucket==="All"||bucket===a.bucket)&&(!term||[a.name,a.project,a.detail].some(v=>v.toLowerCase().includes(term))))
    .sort((a,b)=>ranks[a.bucket]-ranks[b.bucket]||(a.due||"9999").localeCompare(b.due||"9999")||a.name.localeCompare(b.name));
}
export const agendaCalendar=rows=>actionCalendar(rows);
