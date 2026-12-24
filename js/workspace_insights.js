// Descriptive planning and explicitly allowlisted client content. No private record objects leave this module.
import { D, area, occ } from "./data.js";
import { model, basisLine } from "./model.js";
import { budgetPlan } from "./strategy.js";
import { payAt } from "./math.js";
import { FUNNEL, calibrationKey, funnelStats, intakeReview, fmtMoney, fmtRate, rate, isoDate, localToday, optionalNumber } from "./workspace_calc.js";

export const REPORT_DEFAULT={brand:"Engineering Market Intelligence",preparedFor:"",preparedBy:"",includeTarget:false};
export const PLAN_DEFAULT={goal:"started",count:null,weeks:4};
export const GOALS=[["submitted","Client submissions"],["interviews","Interviews"],["offers","Offers"],["accepted","Acceptances"],["started","Starts"]];
export function reportSettings(raw={}) {
  const str=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
  return {brand:str(raw?.brand,80)||REPORT_DEFAULT.brand,preparedFor:str(raw?.preparedFor,100),preparedBy:str(raw?.preparedBy,100),includeTarget:raw?.includeTarget===true};
}
export function planSettings(raw={}){
  return {goal:GOALS.some(([k])=>k===raw?.goal)?raw.goal:"started",
    count:optionalNumber(raw?.count,{min:1,max:10000,integer:true}),
    weeks:optionalNumber(raw?.weeks,{min:1,max:52,integer:true})??4};
}
export const eligibleCohort=c=>c.closed===true&&c.dedup===true&&funnelStats(c.counts,{closed:true}).errors.length===0;
export function pooledStats(cohorts){
  const counts=Object.fromEntries(FUNNEL.map(([k])=>[k,cohorts.reduce((sum,c)=>sum+c.counts[k],0)]));
  return {cohorts:cohorts.length,counts,response:rate(counts.replies,counts.outreach),submitted:rate(counts.submitted,counts.outreach),
    interviews:rate(counts.interviews,counts.outreach),offers:rate(counts.offers,counts.outreach),accepted:rate(counts.accepted,counts.outreach),
    started:rate(counts.started,counts.outreach),acceptance:rate(counts.accepted,counts.offers)};
}
export function insightHistory(project,projects,context){
  const key=calibrationKey(context);
  const own=key?project.cohorts.filter(c=>eligibleCohort(c)&&calibrationKey(c.snapshot)===key):[];
  const peers=key?projects.filter(p=>p.id!==project.id).flatMap(p=>p.cohorts.filter(c=>eligibleCohort(c)&&calibrationKey(c.snapshot)===key).map(c=>({...c,projectId:p.id}))):[];
  const all=[...own.map(c=>({...c,projectId:project.id})),...peers];
  const overlaps=all.some((a,i)=>all.slice(i+1).some(b=>a.projectId!==b.projectId&&a.start<=b.end&&b.start<=a.end));
  const months=new Map();
  for(const c of own){const month=c.start.slice(0,7);if(!months.has(month))months.set(month,[]);months.get(month).push(c);}
  const trend=[...months.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([month,rows])=>({month,...pooledStats(rows)}));
  return {key,own:pooledStats(own),peers:pooledStats(peers),combined:pooledStats(all),trend,overlaps,excluded:project.cohorts.length-own.length};
}
export function activityPlan(stats,raw){
  const p=planSettings(raw),n=stats?.counts?.outreach??0,success=stats?.counts?.[p.goal]??0;
  const observed=rate(success,n);
  const qualified=stats?.cohorts>=2&&n>=30&&success>=3&&observed>0;
  if(!qualified||p.count==null)return {p,n,success,observed,qualified,rows:[],reason:!qualified?"Require at least two eligible cohorts, 30 unique contacted prospects and three observed goal outcomes.": "Enter a desired number of future outcomes."};
  const goalIndex=FUNNEL.findIndex(([k])=>k===p.goal);
  const rows=FUNNEL.slice(0,goalIndex+1).map(([k,label])=>{
    // Ratio of goal outcomes to each upstream stage, rounded upward independently.
    const stageCount=stats.counts[k], conversion=rate(success,stageCount);
    const total=conversion>0?Math.ceil(p.count*stageCount/success):null;
    return {key:k,label,stageCount,conversion,total,weekly:total==null?null:Math.ceil(total/p.weeks)};
  });
  return {p,n,success,observed,qualified,rows,reason:""};
}
function plusDays(date,days){const d=new Date(date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function followUpQueue(projects,today=localToday(),days=7,{includeClosed=false}={}){
  if(!isoDate(today))throw new Error("Invalid follow-up date");
  const end=plusDays(today,days),rank={Overdue:0,Today:1,Upcoming:2,Later:3,Unscheduled:4};
  const rows=[];
  for(const p of projects){
    if(!includeClosed&&p.status==="Closed")continue;
    for(const a of p.accounts){
      if(a.status==="Not pursuing")continue;
      const due=isoDate(a.dueDate);
      const bucket=!due?"Unscheduled":due<today?"Overdue":due===today?"Today":due<=end?"Upcoming":"Later";
      rows.push({projectId:p.id,project:p.label,accountId:a.id,name:a.name,stage:a.status,priority:a.priority,due,bucket,next:a.nextAction||"No next action recorded",need:a.need});
    }
  }
  const priority={High:0,Normal:1,Low:2};
  return rows.sort((a,b)=>rank[a.bucket]-rank[b.bucket]||(a.due||"9999").localeCompare(b.due||"9999")||priority[a.priority]-priority[b.priority]||a.name.localeCompare(b.name));
}
export function calendarFile(rows){
  // Neutral all-day calendar events; avoid employer/client labels, notes and contact details.
  const stamp=new Date().toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Engineering Market Intelligence//Follow-up//EN","CALSCALE:GREGORIAN"];
  for(const r of rows.filter(r=>isoDate(r.due))){
    const uid=String(r.projectId+"-"+r.accountId).replace(/[^a-zA-Z0-9_-]/g,"").slice(0,120);
    // Fold long UID lines at 70 ASCII chars, per iCalendar line folding.
    const id="UID:"+uid+"@engineering-market.local";
    lines.push("BEGIN:VEVENT",id.match(/.{1,70}/g).join("\r\n "), "DTSTAMP:"+stamp,"DTSTART;VALUE=DATE:"+r.due.replace(/-/g,""),
      "DTEND;VALUE=DATE:"+plusDays(r.due,1).replace(/-/g,""),"SUMMARY:Engineering account follow-up","DESCRIPTION:Open your private consultant workspace to review the due action.","END:VEVENT");
  }
  return lines.concat("END:VCALENDAR","").join("\r\n");
}
const bandText=b=>b?(b[0]===b[1]?fmtMoney(b[0]):fmtMoney(b[0])+" – "+fmtMoney(b[1])):"Not entered";
export async function clientAssessment(project){
  const m=await model({...project.market}), i=project.intake, settings=reportSettings(project.clientReport);
  // Salary reference is not an offer prediction; no internal rates or nonpublic notes are included.
  const b=budgetPlan(m.row,m.factor,{lo:project.market.lo,hi:project.market.hi,target:i.target,level:project.market.lvl});
  const annualContract=i.employment==="W-2 contract"||i.employment==="Contract-to-hire";
  const input=b.band?b.band[1]:null, reference=b.reference;
  let headline="Confirm the compensation range",assessment="The client has not provided a proposed annual base range.";
  if(m.fallback){headline="Local wage evidence unavailable";assessment="National pay is shown for context only. Validate the hiring market before recommending a local pay range.";}
  else if(annualContract){headline="Validate hourly contract economics";assessment="Annual occupational wages are only a comparator. Confirm hourly W-2 compensation and client bill-rate assumptions separately.";}
  else if(b.band&&reference==null){headline="Benchmark reference unavailable";assessment="Published percentile points are insufficient for this selected scope.";}
  else if(b.band){
    if(input<reference){headline="Review the salary ceiling";assessment="The proposed ceiling is "+fmtMoney(reference-input)+" below the selected assumed wage reference. Consider pay flexibility or scope adjustments.";}
    else if(b.band[0]>reference){headline="Proposed range is above the reference";assessment="The entire entered range exceeds the selected assumed wage reference. Validate specialist requirements and other components.";}
    else {headline="Range reaches the reference";assessment="The proposed range includes or reaches the selected assumed wage reference. Confirm the actual hiring target and non-pay requirements.";
      if(b.band[0]<reference&&b.band[0]!==input)assessment="The top of the proposed range reaches the selected assumed wage reference, but the lower end is "+fmtMoney(reference-b.band[0])+" below it. Confirm the actual hiring target and non-pay requirements.";}
  }
  // Only when the consultant opted to share the target may the text reveal where it sits.
  if(settings.includeTarget&&i.target!=null&&reference!=null&&!m.fallback&&!annualContract&&i.target<reference){
    if(b.band&&input>=reference)headline="Expected hiring salary is below the reference";
    assessment+=" The expected hiring salary is "+fmtMoney(reference-i.target)+" below that reference.";
  }
  // Client-facing wording. Consultant coaching from the intake checklist never reaches the brief,
  // and nothing here may hint at a target that was not explicitly included.
  const decisions=intakeReview(project).filter(x=>!x.done).map(x=>{
    if(x.label==="Target outside proposed range")return settings.includeTarget?"Reconcile the expected hiring salary with the proposed range.":null;
    if(x.label==="Realistic hiring target")return "Confirm the salary you expect to approve for this hire.";
    return x.question;
  }).filter(Boolean);
  if(b.band&&reference!=null&&!m.fallback&&!annualContract&&input<reference)decisions.unshift("Discuss an approved salary exception or adjust required scope; do not promise a fill at either budget.");
  if(m.fallback)decisions.unshift("Verify local wage evidence rather than interpreting the national reference as local pay.");
  if(i.work==="On-site"||i.work==="Hybrid")decisions.push("Confirm on-site radius, relocation support and flexibility for adjacent backgrounds.");
  if(i.work==="Remote")decisions.push("Confirm eligible states, work hours and geographic pay policy.");
  const half=[payAt(25,m.row,m.factor),payAt(75,m.row,m.factor)],marketHalf=half.every(Number.isFinite)?half:null;
  const rows=[["Proposed annual base / comparator",bandText(b.band)],["Modeled or published market median",fmtMoney(m.median)],["Market middle half (25th to 75th percentile)",bandText(marketHalf)],["Selected assumed wage reference",fmtMoney(reference)],
    ["Reported occupation employment",m.row.emp==null?"Unavailable":m.row.emp.toLocaleString("en-US")],["Market evidence",m.fallback?"National fallback (NOT local)":m.a.short],
    ["Experience scope",m.lvl.label],["Engagement / work arrangement",i.employment+" / "+i.work],["Open positions",i.openings==null?"Not entered":String(i.openings)],["Desired start",i.targetStart||"Not entered"]];
  if(settings.includeTarget)rows.splice(1,0,["Expected annual target (explicitly included)",fmtMoney(i.target)]);
  return {brand:settings.brand,preparedFor:settings.preparedFor,preparedBy:settings.preparedBy,title:m.title,location:area(project.market.area)?.name||"United States",asOf:localToday(),
    headline,assessment,rows,decisions:decisions.slice(0,12),basis:basisLine(m),notes:["Selected experience reference is a percentile-based rule of thumb, not measured pay by years of experience.",
      "Employment counts are not available or qualified candidates. No hiring timeline or acceptance probability is predicted.",
      "OEWS excludes many bonus, equity and benefit components; annual wage data are not contract bill rates.",
      "Inputs and assumptions must be confirmed by the client. This is a discussion brief, not a quotation or guarantee."],
    source:"BLS OEWS May "+D.meta.year+" · "+(m.ag.basis==="published"?"Published wage basis":m.ag.desc)+" · https://www.bls.gov/oes/tables.htm"};
}
export function assessmentText(a){
  return [a.brand,(a.reportTitle||"Search market brief").toUpperCase(),a.title+" | "+a.location,a.asOf,a.preparedFor?"Prepared for: "+a.preparedFor:"",a.preparedBy?"Prepared by: "+a.preparedBy:"","",a.headline,a.assessment,"",
    ...a.rows.map(([k,v])=>k+": "+v),"",(a.decisionTitle||"Decisions to confirm").toUpperCase(),...a.decisions.map(x=>"• "+x),"",a.basis,...(a.source?["Source: "+a.source]:[]),...a.notes].join("\n");
}
