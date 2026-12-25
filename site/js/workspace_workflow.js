// Sprint 6: consultant-entered actions, milestone dates and cohort attribution.
// No invented activity, time-to-fill estimates, candidate identifiers or automatic reminders.
import {area,occ} from "./data.js";
import {FUNNEL,isoDate,localToday,calibrationKey,rate,fmtMoney} from "./workspace_calc.js";
import {eligibleCohort,pooledStats,reportSettings} from "./workspace_insights.js";
import {sameScope,scopeOf} from "./workspace_ops.js";

export const ACTION_LIMIT=120;
export const ACTION_TYPES=["Task","Client decision","Milestone"];
export const ACTION_STATES=["Open","Waiting","Completed","Cancelled"];
export const ACTION_OWNERS=["Consultant","Client","Shared","Not assigned"];
export const CHANNELS=["Unattributed","Direct outreach","Referral","Inbound applicant","Professional network","Internal database","Job board","Other single channel","Mixed channels"];
const str=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const validId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v);
const require=(ok,message)=>{if(!ok)throw new Error(message);};
const list=(raw,max,label)=>{if(raw==null)return [];require(Array.isArray(raw)&&raw.length<=max,"Invalid or oversized "+label+".");return raw;};
const date=(v,required=false)=>{const d=isoDate(v);require((!v&&!required)||d,"Invalid action date.");return d;};
export const defaultWorkflow=()=>({actions:[],channels:[]});
export function sanitizeAction(raw,today=localToday()){
  require(raw&&validId(raw.id)&&str(raw.title,130),"Action requires a valid title and identifier.");
  require(ACTION_TYPES.includes(raw.type)&&ACTION_STATES.includes(raw.state)&&ACTION_OWNERS.includes(raw.owner),"Invalid action type, status or owner.");
  const created=date(raw.created,true),due=date(raw.due),complete=date(raw.complete);
  require(created<=today,"Action creation date cannot be in the future.");
  require(raw.state==="Completed"?Boolean(complete)&&complete<=today:!complete,"Completed actions require an actual completion date on or before today; other statuses cannot have one.");
  return {id:raw.id,type:raw.type,title:str(raw.title,130),owner:raw.owner,state:raw.state,created,due,complete,
    note:str(raw.note,500),approved:str(raw.approved,350)};
}
export function sanitizeWorkflow(raw,cohorts=[]){
  if(raw==null)return defaultWorkflow();
  require(typeof raw==="object"&&!Array.isArray(raw),"Invalid workflow backup.");
  const actions=list(raw.actions,ACTION_LIMIT,"action register").map(x=>sanitizeAction(x));
  require(new Set(actions.map(x=>x.id)).size===actions.length,"Duplicate action IDs.");
  const channels=list(raw.channels,120,"channel attribution").map(x=>{
    require(x&&validId(x.cohortId)&&CHANNELS.includes(x.channel),"Invalid cohort attribution.");
    return {cohortId:x.cohortId,channel:x.channel};
  });
  require(new Set(channels.map(x=>x.cohortId)).size===channels.length,"Duplicate cohort attribution.");
  const ids=new Set(cohorts.map(x=>x.id));
  return {actions,channels:channels.filter(x=>ids.has(x.cohortId)&&x.channel!=="Unattributed")};
}
export function dayDiff(from,to){
  if(!isoDate(from)||!isoDate(to))return null;
  return Math.round((Date.parse(to+"T00:00:00Z")-Date.parse(from+"T00:00:00Z"))/86400000);
}
export function shiftDate(day,n){
  if(!isoDate(day))throw new Error("Invalid calendar date.");
  const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);
}
export function actionBucket(a,today=localToday()){
  if(a.state==="Cancelled")return "Cancelled";
  if(a.state==="Completed")return "Completed";
  return !a.due?"Unscheduled":a.due<today?"Overdue":a.due===today?"Due today":dayDiff(today,a.due)<=7?"Next 7 days":"Later";
}
export function actionQueue(projects,{today=localToday(),includeClosed=false,projectId=null,type="All",bucket="All"}={}){
  const rank={"Overdue":0,"Due today":1,"Next 7 days":2,"Later":3,"Unscheduled":4,"Completed":5,"Cancelled":6};
  return projects.filter(p=>(includeClosed||p.status!=="Closed")&&(!projectId||p.id===projectId)).flatMap(p=>(p.workflow?.actions||[]).map(a=>({...a,projectId:p.id,project:p.label,bucket:actionBucket(a,today)})))
    .filter(a=>(type==="All"||a.type===type)&&(bucket==="All"||a.bucket===bucket))
    .sort((a,b)=>rank[a.bucket]-rank[b.bucket]||(a.due||"9999").localeCompare(b.due||"9999")||a.title.localeCompare(b.title));
}
export function actionCalendar(rows){
  const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Engineering Market Intelligence//Private action reminders//EN","CALSCALE:GREGORIAN"];
  for(const a of rows.filter(a=>isoDate(a.due)&&["Open","Waiting"].includes(a.state))){
    // Use only opaque record identifiers, never internal labels, notes or employers.
    const uid="UID:"+a.projectId.slice(0,55)+"-"+a.id.slice(0,55)+"@emi-action.local";
    lines.push("BEGIN:VEVENT",uid.match(/.{1,70}/g).join("\r\n "),"DTSTAMP:"+stamp,"DTSTART;VALUE=DATE:"+a.due.replace(/-/g,""),
      "DTEND;VALUE=DATE:"+shiftDate(a.due,1).replace(/-/g,""),"SUMMARY:Engineering search reminder","DESCRIPTION:Open your private consultant workspace to review the due item.","END:VEVENT");
  }
  return lines.concat("END:VCALENDAR","").join("\r\n");
}
export function milestoneReview(p,today=localToday()){
  const list=(p.workflow?.actions||[]).filter(a=>a.type==="Milestone");
  const rows=list.map(a=>{
    const delta=a.state==="Completed"&&a.due?dayDiff(a.due,a.complete):null;
    return {...a,bucket:actionBucket(a,today),delta,lateDays:actionBucket(a,today)==="Overdue"?dayDiff(a.due,today):null};
  });
  const measured=rows.filter(r=>r.delta!=null);return {rows,completed:rows.filter(r=>r.state==="Completed").length,measured:measured.length,onTime:measured.filter(r=>r.delta<=0).length,
    overdue:rows.filter(r=>r.bucket==="Overdue").length};
}
export function portfolioRows(projects,{today=localToday(),status="Active",query=""}={}){
  const q=query.trim().toLowerCase();
  return projects.filter(p=>status==="All"||p.status===status).map(p=>{
    const role=occ(p.market.occ)?.name||p.market.occ,location=area(p.market.area)?.short||p.market.area;
    const active=(p.workflow?.actions||[]).filter(a=>["Open","Waiting"].includes(a.state));
    const due=active.filter(a=>a.due).sort((a,b)=>a.due.localeCompare(b.due));
    const weekly=(p.ops?.weekly||[]).filter(w=>sameScope(w.scope,scopeOf(p))).slice().sort((a,b)=>b.captured.localeCompare(a.captured))[0];
    return {id:p.id,label:p.label,status:p.status,role,location,updated:p.updated,open:active.length,overdue:active.filter(a=>a.due&&a.due<today).length,
      waiting:active.filter(a=>a.type==="Client decision").length,nextDue:due[0]?.due||"",weekly:weekly?.captured||"",cohorts:p.cohorts.length};
  }).filter(r=>!q||[r.label,r.role,r.location].some(x=>x.toLowerCase().includes(q)))
    .sort((a,b)=>b.overdue-a.overdue||(a.nextDue||"9999").localeCompare(b.nextDue||"9999")||b.updated.localeCompare(a.updated)||a.label.localeCompare(b.label));
}
export function channelResults(p,current){
  const key=calibrationKey(current),assignment=new Map((p.workflow?.channels||[]).map(x=>[x.cohortId,x.channel]));
  const eligible=key?p.cohorts.filter(c=>eligibleCohort(c)&&calibrationKey(c.snapshot)===key):[];
  const groups=CHANNELS.filter(c=>!["Unattributed","Mixed channels"].includes(c)).map(channel=>{
    const rows=eligible.filter(c=>assignment.get(c.id)===channel),stats=pooledStats(rows);
    return {channel,...stats,small:stats.counts.outreach<30||rows.length<2};
  }).filter(g=>g.cohorts);
  const excludedAttribution=eligible.filter(c=>!assignment.has(c.id)||["Unattributed","Mixed channels"].includes(assignment.get(c.id))).length;
  return {key,groups,eligible:eligible.length,excludedContext:p.cohorts.length-eligible.length,excludedAttribution};
}
export function meetingBrief(p,{kind="Progress review",includeRange=false,includeAgreed=false,today=localToday()}={}){
  const s=reportSettings(p.clientReport);
  const role=occ(p.market.occ)?.name||p.market.occ,location=area(p.market.area)?.name||p.market.area;
  const rows=[["Meeting purpose",kind],["Engagement",p.intake.employment],["Work arrangement",p.intake.work],["Headcount",p.intake.openings==null?"Not recorded":String(p.intake.openings)],["Desired start",p.intake.targetStart||"Not recorded"]];
  if(includeRange){
    const vals=[p.market.lo,p.market.hi].filter(x=>Number.isFinite(x)&&x>0).sort((a,b)=>a-b);
    rows.push(["Proposed annual base / comparator",vals.length?fmtMoney(vals[0])+(vals.length===2&&vals[1]!==vals[0]?" – "+fmtMoney(vals[1]):""):"Not recorded"]);
  }
  const decisions=["Confirm role requirements and decision authority.", "Confirm next review date and the owners of agreed actions."];
  if(p.intake.employment==="Unspecified")decisions.unshift("Confirm engagement type.");
  if(p.intake.work==="Unspecified")decisions.unshift("Confirm work arrangement and hiring geography.");
  if(!p.intake.targetStart)decisions.push("Agree a desired start date; it is not a forecast.");
  if(kind==="Kickoff")decisions.push("Separate essential from trainable skills and agree interview steps.");
  if(kind==="Decision meeting")decisions.push("Confirm which search constraint or change requires approval.");
  if(includeAgreed) for(const a of (p.workflow?.actions||[]).filter(a=>a.approved&&a.state!=="Cancelled").slice(0,40)){
    // Only separately approved wording leaves the private register; title and note never do.
    rows.push([a.type+" · "+a.state,a.approved+" | "+a.owner+(a.due?" | Due "+a.due:"")+(a.complete?" | Completed "+a.complete:"")]);
  }
  return {...s,reportTitle:"Search meeting brief",sectionTitle:"Meeting objective",tableTitle:"Discussion and agreed items",decisionTitle:"Agenda",title:role,location,asOf:today,
    headline:kind,assessment:"A discussion draft based on explicitly entered project assumptions. Confirm all commitments with the hiring team.",rows,decisions,
    basis:"Consultant-entered intake and, only when selected, separately approved register wording. No internal notes, compensation target, margin or candidate data.",
    notes:["Dates are entered commitments, not modeled hiring timelines.","Confirm approved wording, recipients and budget before distributing."]};
}
