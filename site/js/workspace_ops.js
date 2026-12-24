// Sprint 5: bounded private project observations, descriptive analytics and client-safe output models.
import {area,occ} from "./data.js";
import {model,basisLine} from "./model.js";
import {budgetPlan} from "./strategy.js";
import {FUNNEL,WORK,EMPLOYMENT,isoDate,localToday,optionalNumber,fmtMoney,rate,calibrationKey,funnelStats} from "./workspace_calc.js";
import {reportSettings,eligibleCohort} from "./workspace_insights.js";
export const OPS_LIMITS={weekly:52,offers:150,criteria:10,candidates:12,signals:120};
export const OFFER_STATES=["Pending","Accepted","Declined","Withdrawn"];
export const OFFER_UNITS=["Annual base","Hourly pay"];
export const OFFER_REASONS=["Not recorded / not disclosed","Compensation","Work arrangement","Relocation / commute","Other offer","Role / responsibilities","Interview process / timing","Benefits","Personal decision (no details)","Other"];
export const EVIDENCE_STATES=["Not verified","Confirmed","Partially evidenced","Does not meet"];
export const SIGNAL_TYPES=["Facility expansion","New facility","Capital investment","Contract award","Infrastructure project","Leadership change","Announced hiring initiative","Verified posting to review","Other business event"];
export const SIGNAL_STATUS=["Research","Reviewed source","Follow up","Closed"];
export const WEEK_FIELDS=[["progress","Client-approved progress note"],["feedback","Client-approved feedback themes"],["decisions","Decisions needed from client"],["next","Agreed next steps"]];
const str=(s,n)=>typeof s==="string"?s.trim().slice(0,n):"";
const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v)?v:"";
const enumV=(v,l,d=l[0])=>l.includes(v)?v:d;
const check=(v,m)=>{if(!v)throw new Error(m);};
const arr=(v,max,label)=>{if(v==null)return [];check(Array.isArray(v)&&v.length<=max,"Invalid or oversized "+label+" records.");return v;};
const unique=(v,label)=>{check(new Set(v.map(x=>x.id)).size===v.length,"Duplicate "+label+" identifiers.");return v;};
const date=(v,mandatory=false)=>{const s=isoDate(v);check((!v&&!mandatory)||s,"Invalid record date.");return s;};
const n=(v,min,max,integer=false)=>{const x=optionalNumber(v,{min,max,integer});check(v==null||v===""||x!=null,"Invalid numeric observation.");return x;};
export function scopeOf(p){
  return {occ:p.market.occ,area:p.market.area,industry:p.market.ind||"",level:p.market.lvl||"any",employment:p.intake.employment,work:p.intake.work};
}
function sanitizeScope(raw){
  check(raw&&typeof raw==="object"&&/^[0-9]{2}-[0-9]{4}$/.test(raw.occ)&&typeof raw.area==="string"&&raw.area.length>0&&raw.area.length<=30,"Invalid recorded search scope.");
  check(["any","entry","intermediate","senior","lead"].includes(raw.level)&&EMPLOYMENT.includes(raw.employment)&&WORK.includes(raw.work),"Invalid archived experience or employment scope.");
  return {occ:raw.occ,area:raw.area,industry:str(raw.industry,30),level:raw.level,employment:raw.employment,work:raw.work};
}
export const scopeKey=s=>JSON.stringify([s?.occ,s?.area,s?.industry||"",s?.level,s?.employment,s?.work]);
export const sameScope=(a,b)=>scopeKey(a)===scopeKey(b);
export const scopeLabel=s=>[occ(s.occ)?.name||s.occ,area(s.area)?.short||s.area,s.level,s.employment,s.work].join(" · ");
export const safeEvidenceUrl=value=>{
  const raw=str(value,500);if(!raw)return "";
  try{const u=new URL(raw);return ["https:","http:"].includes(u.protocol)&&!u.username&&!u.password&&!u.search&&!u.hash?u.href:"";}catch{return "";}
};
export function defaultOps(){return {weekly:[],offers:[],criteria:[],candidates:[],signals:[],nextCandidate:1,shortlistScope:null};}
export const emptyWeeklyNotes=()=>Object.fromEntries(WEEK_FIELDS.map(([k])=>[k,""]));
const weeklyNotes=raw=>Object.fromEntries(WEEK_FIELDS.map(([k])=>[k,str(raw?.[k],600)]));
function sanitizeWeekly(r){
  check(id(r?.id),"Invalid weekly snapshot ID.");
  const captured=date(r.captured,true),start=date(r.start,true),end=date(r.end,true);
  check(start<=end&&end<=captured&&captured<=localToday(),"Invalid weekly reporting window.");
  const counts=Object.fromEntries(FUNNEL.map(([k])=>[k,n(r.counts?.[k],0,120000000,true)]));
  let last=null;for(const [k] of FUNNEL){if(counts[k]!=null){check(last==null||counts[k]<=last,"Non-nested weekly snapshot counts.");last=counts[k];}}
  const whole=k=>{const v=n(r[k],0,120,true);check(v!=null,"Missing weekly snapshot coverage count.");return v;};
  const cohorts=whole("cohorts"),open=whole("open"),excluded=whole("excluded"),weekCohorts=whole("weekCohorts"),partial=whole("partial");
  check(open<=cohorts&&weekCohorts+partial<=cohorts&&cohorts+excluded<=120,"Invalid weekly coverage counts.");
  check(cohorts>0||Object.values(counts).every(v=>v==null),"Empty weekly cohort coverage cannot include observations.");
  const weekContacts=n(r.weekContacts,0,120000000,true);check(weekContacts==null||weekCohorts>0&&counts.outreach!=null&&weekContacts<=counts.outreach,"Invalid weekly contact count.");
  return {id:r.id,captured,start,end,scope:sanitizeScope(r.scope),counts,cohorts,open,excluded,weekCohorts,partial,weekContacts,notes:weeklyNotes(r.notes)};
}
export function sanitizeOffer(r){
  check(id(r?.id),"Invalid anonymous offer ID.");
  const day=date(r.date,true);check(day<=localToday(),"Offer observation date cannot be in the future.");
  check(OFFER_STATES.includes(r.status)&&OFFER_UNITS.includes(r.unit)&&OFFER_REASONS.includes(r.reason),"Invalid offer status, unit or reason.");
  const max=r.unit==="Hourly pay"?10000:10000000;
  const offered=n(r.offered,0.01,max),expected=n(r.expected,0.01,max);
  return {id:r.id,date:day,scope:sanitizeScope(r.scope),status:r.status,unit:r.unit,offered,expected,reason:r.status==="Declined"?r.reason:OFFER_REASONS[0]};
}
function sanitizeCriterion(r){
  check(id(r?.id)&&str(r.name,100),"A comparison criterion requires a valid ID and job-related name.");
  check(["Essential","Preferred"].includes(r.priority),"Invalid criterion importance.");
  return {id:r.id,name:str(r.name,100),priority:r.priority};
}
function sanitizeCandidate(r,criteria){
  check(id(r?.id),"Invalid anonymous candidate ID.");
  const number=n(r.number,1,1000000,true);check(number!=null,"Invalid candidate reference.");
  const assessments={};
  for(const c of criteria){
    const a=r.assessments?.[c.id];
    assessments[c.id]={state:enumV(a?.state,EVIDENCE_STATES),evidence:str(a?.evidence,240),share:a?.share===true};
    // A verified / partial / not-met finding requires evidence; reset unsupported assertions.
    if(assessments[c.id].state!=="Not verified"&&!assessments[c.id].evidence){assessments[c.id].state="Not verified";assessments[c.id].share=false;}
  }
  return {id:r.id,number,assessments};
}
export function sanitizeSignal(r){
  check(id(r?.id)&&id(r.accountId)&&str(r.company,150),"A research signal must reference an account.");
  const observed=date(r.observed,true),eventDate=date(r.eventDate),dueDate=date(r.dueDate);
  check(observed<=localToday(),"Research observation cannot be in the future.");
  check(SIGNAL_TYPES.includes(r.type)&&SIGNAL_STATUS.includes(r.status),"Invalid research signal type or stage.");
  const title=str(r.title,150),source=str(r.source,150),note=str(r.note,600),sourceUrl=safeEvidenceUrl(r.sourceUrl);
  check(title&&source,"Enter a title and named authorized source.");
  check(!r.sourceUrl||sourceUrl,"Source URL must be a public HTTP(S) URL without credentials, query, or fragment.");
  const reviewed=r.reviewed===true&&Boolean(note);
  return {id:r.id,accountId:r.accountId,company:str(r.company,150),type:r.type,title,source,sourceUrl,observed,eventDate,dueDate,note,reviewed,
    status:r.status==="Reviewed source"&&!reviewed?"Research":r.status,action:str(r.action,240)};
}
export function sanitizeOps(raw={}){
  raw=raw??{};check(typeof raw==="object"&&!Array.isArray(raw),"Invalid search operations record.");
  const criteria=unique(arr(raw.criteria,OPS_LIMITS.criteria,"criteria").map(sanitizeCriterion),"criterion");
  const candidates=unique(arr(raw.candidates,OPS_LIMITS.candidates,"candidate").map(r=>sanitizeCandidate(r,criteria)),"candidate");
  check(new Set(candidates.map(c=>c.number)).size===candidates.length,"Duplicate anonymous candidate references.");
  const largest=Math.max(0,...candidates.map(c=>c.number));
  const nextCandidate=n(raw.nextCandidate,1,1000001,true)??largest+1;
  check(nextCandidate>largest,"Invalid next anonymous candidate reference.");
  const shortlistScope=raw.shortlistScope==null?null:sanitizeScope(raw.shortlistScope);
  check(!(criteria.length||candidates.length)||shortlistScope,"A candidate comparison requires its recorded search scope.");
  return {weekly:unique(arr(raw.weekly,OPS_LIMITS.weekly,"weekly").map(sanitizeWeekly),"weekly snapshot"),
    offers:unique(arr(raw.offers,OPS_LIMITS.offers,"offer").map(sanitizeOffer),"offer"),criteria,candidates,
    signals:unique(arr(raw.signals,OPS_LIMITS.signals,"signal").map(sanitizeSignal),"research signal"),nextCandidate,shortlistScope};
}
const ageLabel=(dateStr,now=localToday())=>dateStr&&dateStr<now?"Past desired date; reconfirm":dateStr?"Entered":"Not set";
const bandText=b=>b?b[0]===b[1]?fmtMoney(b[0]):fmtMoney(b[0])+" – "+fmtMoney(b[1]):"Not entered";
export async function feasibility(p){
  const m=await model(p.market),i=p.intake,b=budgetPlan(m.row,m.factor,{lo:p.market.lo,hi:p.market.hi,target:i.target,level:p.market.lvl});
  const flags=[],add=(factor,state,evidence,action)=>flags.push({factor,state,evidence,action});
  const contract=["W-2 contract","Contract-to-hire"].includes(i.employment);
  if(m.fallback)add("Wage evidence","Review","No local published row; national fallback only.","Verify local wage evidence and avoid local pay claims.");
  else add("Wage evidence","Documented",basisLine(m),"Confirm the selected occupation and modeled basis.");
  if(contract)add("Compensation","Review","Annual occupational wages are not hourly contract pay or bill rates.","Review W-2 hourly assumptions in Contract economics.");
  else if(!b.band||b.reference==null)add("Compensation","Unknown","Salary range or assumed wage reference unavailable.","Confirm approved base range and actual hiring target.");
  else if(m.fallback)add("Compensation","Unknown","Local reference unavailable; no local gap assessed.","Use national comparison only as context.");
  else if(b.band[1]<b.reference)add("Compensation","Review","Ceiling is "+fmtMoney(b.reference-b.band[1])+" below the selected modeled reference.","Consider an approved budget exception or adjust the scope.");
  else add("Compensation","Documented","Entered range reaches the selected reference ("+fmtMoney(b.reference)+").","Confirm target and total rewards; this does not establish competitiveness for a specific candidate.");
  if(i.target!=null&&b.band&&(i.target<b.band[0]||i.target>b.band[1]))add("Expected salary target","Review","Entered target lies outside the proposed range.","Reconcile expected target with approved boundaries.");
  add("Work arrangement",i.work==="Unspecified"?"Unknown":i.work==="Remote"?"Review":"Documented",i.work,i.work==="Remote"?"Confirm eligible states, time zones and pay policy.":"Confirm on-site days, commute radius and exceptions.");
  add("Hiring geography",p.market.area==="99"&&i.work!=="Remote"?"Review":"Documented",area(p.market.area)?.name||"Unknown","Confirm the actual hiring geography; employment is not available talent.");
  add("Experience & requirements",i.mustHave?.trim()&&i.preferred?.trim()?"Documented":"Unknown",i.mustHave?.trim()?"Essential requirements entered (not reproduced).":"No essential requirements documented.","Separate job-related essentials from trainable preferences and evidence.");
  add("Relocation",i.relocation==="Unspecified"?"Unknown":i.relocation==="Not available"?"Review":"Documented",i.relocation,"Confirm assistance and travel/commute expectations.");
  add("Process",i.process?.trim()?"Documented":"Unknown",i.process?.trim()?"Interview process entered (not reproduced).":"No interview process recorded.","Agree stages, decision-maker availability and feedback target.");
  add("Engagement",i.employment==="Unspecified"?"Unknown":"Documented",i.employment,"Confirm approved engagement type.");
  add("Headcount & start",!i.openings||!i.targetStart?"Unknown":i.targetStart<localToday()?"Review":"Documented",(i.openings??"Unknown")+" opening(s); "+ageLabel(i.targetStart),"Confirm headcount and achievable desired start; no fill-time estimate is produced.");
  return {title:m.title,location:area(p.market.area)?.name||"United States",flags,range:bandText(b.band),reference:b.reference,median:m.median,fallback:m.fallback,source:basisLine(m)};
}
export function feasibilityText(f){
  return ["Search feasibility discussion",f.title+" · "+f.location,"Proposed annual base/comparator: "+f.range,
    ...f.flags.map(x=>x.factor+" | "+x.state+" | "+x.evidence+" | "+x.action),f.source,
    "Decision flags are documented conditions, not a validated feasibility score, fill probability or hiring guarantee."].join("\n");
}
export async function tradeoff(p,draft){
  const alternate={...p.market,area:draft.area,lvl:draft.level,lo:draft.lo??undefined,hi:draft.hi??undefined};
  if(draft.lo!=null&&draft.hi!=null&&draft.lo>draft.hi)throw new Error("Proposed salary lower bound cannot exceed upper bound.");
  const contract=["W-2 contract","Contract-to-hire"].includes(p.intake.employment);
  const summarize=async market=>{
    const m=await model(market),b=budgetPlan(m.row,m.factor,{lo:market.lo,hi:market.hi,level:market.lvl});
    const usable=!m.fallback&&!contract&&b.reference!=null&&b.band;
    return {area:area(market.area)?.name||market.area,benchmark:m.a.short,level:m.lvl.label,range:bandText(b.band),median:m.median,reference:b.reference,
      gap:usable?Math.max(0,b.reference-b.band[1]):null,employment:m.fallback?null:m.row.emp,fallback:m.fallback,basis:basisLine(m)};
  };
  const [base,alt]=await Promise.all([summarize(p.market),summarize(alternate)]);
  return {base,alt,contract,change:base.gap!=null&&alt.gap!=null?alt.gap-base.gap:null};
}
const shift=(d,n)=>{const x=new Date(d+"T00:00:00Z");x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
export const defaultWeek=(today=localToday())=>({start:shift(today,-6),end:today});
export function captureWeekly(p,{id:identifier,start,end,notes={},today=localToday()}){
  check(id(identifier),"Missing weekly snapshot identifier.");
  check(isoDate(start)&&isoDate(end)&&start<=end&&end<=today,"Enter a valid past/current reporting window.");
  const scope=scopeOf(p),included=p.cohorts.filter(c=>sameScope(c.snapshot,scope)&&c.dedup===true&&funnelStats(c.counts,{closed:c.closed}).errors.length===0);
  const counts=Object.fromEntries(FUNNEL.map(([k])=>[k,included.length&&included.every(c=>c.counts[k]!=null)?included.reduce((v,c)=>v+c.counts[k],0):null]));
  const whole=included.filter(c=>c.start>=start&&c.end<=end),partial=included.filter(c=>c.start<=end&&start<=c.end&&!(c.start>=start&&c.end<=end));
  return {id:identifier,captured:today,start,end,scope,counts,cohorts:included.length,open:included.filter(c=>!c.closed).length,excluded:p.cohorts.length-included.length,
    weekCohorts:whole.length,partial:partial.length,weekContacts:whole.length?whole.reduce((v,c)=>v+c.counts.outreach,0):null,notes:weeklyNotes(notes)};
}
export function priorWeekly(s,all){return all.filter(x=>x.id!==s.id&&x.captured<s.captured&&sameScope(x.scope,s.scope)).sort((a,b)=>b.captured.localeCompare(a.captured))[0]||null;}
export function weeklyRows(s,prior){
  return FUNNEL.map(([k,label])=>[label,s.counts[k],prior&&prior.counts[k]!=null&&s.counts[k]!=null?s.counts[k]-prior.counts[k]:null]);
}
export function weeklyBrief(p,s,prior){
  const a=reportSettings(p.clientReport),label=occ(s.scope.occ)?.name||s.scope.occ,loc=area(s.scope.area)?.name||s.scope.area;
  const display=x=>x==null?"Not recorded":x.toLocaleString("en-US");
  const rows=[["Reporting window",s.start+" to "+s.end],["Snapshot captured",s.captured],["Comparable recorded cohorts",String(s.cohorts)],["Open cohorts",String(s.open)],
    ["Excluded other-scope or unconfirmed cohorts",String(s.excluded)],["First contacts in wholly contained cohorts",display(s.weekContacts)+" (across "+s.weekCohorts+" cohorts)"],["Overlapping cohorts not allocated to this window",String(s.partial)],
    ...weeklyRows(s,prior).map(([k,v,d])=>[k,display(v)+(prior?" | net change "+(d==null?"unavailable":(d>0?"+":"")+d):"")])];
  const decisions=WEEK_FIELDS.flatMap(([key,l])=>s.notes[key]?[l+": "+s.notes[key]]:[]);
  return {brand:a.brand,preparedFor:a.preparedFor,preparedBy:a.preparedBy,reportTitle:"Weekly search update",sectionTitle:"Progress and recorded activity",tableTitle:"Recorded outcomes",decisionTitle:"Client-approved notes and next actions",title:label,location:loc,asOf:s.captured,
    headline:"Search progress as recorded",assessment:"Cumulative unique-prospect outcomes from deduplication-confirmed cohorts for this scope, captured "+s.captured+". The reporting window identifies whole first-contact cohorts, not the dates of later stage events.",rows,decisions,basis:"Consultant-entered recruiting observations; "+(prior?"net changes compared with saved snapshot "+prior.captured+" (can include corrections and cohort edits).":"no earlier comparable saved snapshot.")+" Scope: "+scopeLabel(s.scope)+".",
    notes:["Open cohort unknown counts are shown as not recorded, not zero. Only whole contact windows are allocated to the reporting period.","Counts are recorded outcomes, not a verified real-time candidate pipeline, time-to-fill estimate or prediction.","Client-approved notes are explicitly entered; review before sharing."]};
}
const stageActions=["Review outreach targeting, channel, and employer positioning.","Review contact-to-screen criteria and response follow-up.","Revisit essential vs preferred technical requirements.","Recalibrate agreed submission and interview criteria.","Review interview feedback, selection criteria and decision turnaround.","Ask about stated compensation, work arrangement and competing offers.","Ask about start-date logistics and voluntarily disclosed changes."];
export function bottlenecks(p,projects,current){
  const key=calibrationKey(current);
  const own=key?p.cohorts.filter(c=>eligibleCohort(c)&&calibrationKey(c.snapshot)===key):[];
  const peers=key?projects.filter(x=>x.id!==p.id).flatMap(x=>x.cohorts.filter(c=>eligibleCohort(c)&&calibrationKey(c.snapshot)===key).map(c=>({...c,projectId:x.id}))):[];
  const all=[...own.map(c=>({...c,projectId:p.id})),...peers];
  const overlaps=all.some((a,i)=>all.slice(i+1).some(b=>a.projectId!==b.projectId&&a.start<=b.end&&b.start<=a.end));
  const sum=(list,k)=>list.reduce((v,c)=>v+c.counts[k],0);
  const transitions=FUNNEL.slice(1).map(([k,l],index)=>{
    const prev=FUNNEL[index],dn=sum(own,prev[0]),nn=sum(own,k),pd=sum(peers,prev[0]),pn=sum(peers,k),r=rate(nn,dn),pr=rate(pn,pd);
    const comparable=dn>=30&&pd>=30&&own.length>=2&&peers.length>=2;
    return {stage:prev[1]+" → "+l,n:nn,d:dn,r,pn,pd,pr,delta:comparable?r-pr:null,lost:dn-nn,state:!comparable?"Limited comparison":r-pr<=-0.10?"Review lower observed rate":"No flagged difference",action:stageActions[index]};
  });
  return {key,own:own.length,peers:peers.length,overlaps,transitions,excluded:p.cohorts.length-own.length};
}
function median(values){const a=values.filter(Number.isFinite).sort((x,y)=>x-y);if(!a.length)return null;const i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;}
export function offerIntelligence(p,unit){
  const selected=p.ops.offers.filter(x=>sameScope(x.scope,scopeOf(p))&&x.unit===unit);
  const accepted=selected.filter(x=>x.status==="Accepted"),declined=selected.filter(x=>x.status==="Declined"),decided=accepted.length+declined.length;
  const reasons=OFFER_REASONS.map(reason=>[reason,declined.filter(x=>x.reason===reason).length]).filter(x=>x[1]>0);
  return {selected,accepted:accepted.length,declined:declined.length,pending:selected.filter(x=>x.status==="Pending").length,withdrawn:selected.filter(x=>x.status==="Withdrawn").length,
    acceptance:rate(accepted.length,decided),decided,reasons,acceptedMedian:median(accepted.map(x=>x.offered)),declinedMedian:median(declined.map(x=>x.offered)),acceptedN:accepted.filter(x=>x.offered!=null).length,declinedN:declined.filter(x=>x.offered!=null).length,
    pairedMedianGap:median(selected.filter(x=>x.offered!=null&&x.expected!=null).map(x=>x.offered-x.expected)),pairedN:selected.filter(x=>x.offered!=null&&x.expected!=null).length};
}
export const candidateRef=c=>"Candidate "+String(c.number).padStart(2,"0");
export function shortlistRows(p,shareEvidence=false){
  return p.ops.criteria.map(c=>[c.priority+" · "+c.name,...p.ops.candidates.map(can=>{
    const a=can.assessments[c.id]||{state:"Not verified"};
    return a.state+(shareEvidence&&a.share&&a.evidence?" — "+a.evidence:"");
  })]);
}
export function shortlistBrief(p,shareEvidence=false){
  const r=reportSettings(p.clientReport),scope=p.ops.shortlistScope||scopeOf(p);
  const rows=p.ops.candidates.flatMap(c=>p.ops.criteria.map(crit=>{
    const a=c.assessments[crit.id]||{state:"Not verified"};
    return [candidateRef(c)+" · "+crit.priority+" · "+crit.name,a.state+(shareEvidence&&a.share&&a.evidence?" — "+a.evidence:"")];
  }));
  return {brand:r.brand,preparedFor:r.preparedFor,preparedBy:r.preparedBy,reportTitle:"Anonymous candidate comparison",sectionTitle:"Comparison approach",tableTitle:"Job-related evidence",decisionTitle:"Discussion",title:occ(scope.occ)?.name||scope.occ,location:area(scope.area)?.name||scope.area,asOf:localToday(),
    headline:"Structured, non-ranked comparison",assessment:"Anonymous references and consultant-entered evidence for approved job-related criteria. No automated ranking or hiring recommendation.",rows,decisions:["Confirm unverified requirements and evaluate evidence consistently for each prospect."],basis:"Consultant-entered qualification observations, not independently verified or derived from wage data. Recorded scope: "+scopeLabel(scope)+".",
    notes:["Candidate references are project-local anonymous numbers; never include names, contact details, sensitive information or identifiers in criteria or evidence.","Evidence notes are omitted unless explicitly selected and marked shareable. Review before sharing.","Do not use protected personal characteristics, inferred traits or unsupported scores for selection."]};
}
export function opportunityQueue(projects,{scope=null,status="All",type="All",today=localToday(),query="",includeClosed=false}={}){
  const term=String(query).toLowerCase().trim();
  return projects.filter(p=>includeClosed||p.status!=="Closed").filter(p=>!scope||p.id===scope).flatMap(p=>p.ops.signals.map(s=>({...s,projectId:p.id,project:p.label,linked:p.accounts.some(a=>a.id===s.accountId),due:s.dueDate?(s.dueDate<today?"Overdue":s.dueDate===today?"Due today":"Scheduled"):"Unscheduled"})))
    .filter(s=>(status==="All"||s.status===status)&&(type==="All"||s.type===type)&&(!term||(s.company+" "+s.title+" "+s.source).toLowerCase().includes(term)))
    .sort((a,b)=>(a.status==="Closed")-(b.status==="Closed")||(a.dueDate||"9999").localeCompare(b.dueDate||"9999")||b.observed.localeCompare(a.observed));
}
