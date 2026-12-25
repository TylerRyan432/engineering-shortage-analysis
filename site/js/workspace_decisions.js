// Sprint 7: reproducible, explicit decision scenarios; no predictions or live data claims.
import {D,area,occ} from "./data.js";
import {model,basisLine} from "./model.js";
import {LEVELS,payAt,percentileOf,miles} from "./math.js";
import {referencePercentile} from "./strategy.js";
import {fmtMoney,localToday,isoDate,optionalNumber,EMPLOYMENT,WORK} from "./workspace_calc.js";
import {reportSettings,clientAssessment} from "./workspace_insights.js";
import {scopeOf,sameScope,scopeLabel,priorWeekly,weeklyBrief,shortlistBrief} from "./workspace_ops.js";
import {meetingBrief} from "./workspace_workflow.js";
export const MAX_MARKETS=5,MAX_BENCHMARKS=24,MAX_PACKS=8;
const demand=(v,m)=>{if(!v)throw new Error(m);};
const str=(v,max)=>typeof v==="string"?v.trim().slice(0,max):"";
const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v);
const arr=(v,n,label)=>{if(v==null)return [];demand(Array.isArray(v)&&v.length<=n,"Invalid or oversized "+label+".");return v;};
const unique=(v,label)=>{demand(new Set(v.map(x=>x.id)).size===v.length,"Duplicate "+label+" IDs.");return v;};
const positive=(x,max=10000000)=>optionalNumber(x,{min:0.01,max});
const date=(d)=>{demand(isoDate(d)&&d<=localToday(),"Invalid saved capture date.");return d;};
const contract=p=>["W-2 contract","Contract-to-hire"].includes(p.intake.employment);
const salaryCeiling=p=>{const a=[p.market.lo,p.market.hi].filter(x=>positive(x)!=null);return a.length?Math.max(...a):null;};
const baseBrief=(p,reportTitle,headline,assessment,rows,decisions,basis,notes)=>({
  ...reportSettings(p.clientReport),reportTitle,sectionTitle:"Decision context",tableTitle:"Comparison",decisionTitle:"Discussion",title:occ(p.market.occ)?.name||p.market.occ,location:area(p.market.area)?.name||p.market.area,asOf:localToday(),headline,assessment,rows,decisions,basis,notes
});
export const defaultDecisionData=()=>({markets:[],benchmarks:[],vacancy:null,packs:[]});
export const defaultVacancy=()=>({openings:null,base:null,alternate:null,days:null,costPerDay:null,months:12,burden:null,oneTime:null});
export const VACANCY_FIELDS=[
  ["openings","Openings affected",1,10000,true],
  ["base","Current annual base per opening ($)",0.01,10000000,false],
  ["alternate","Alternate annual base per opening ($)",0.01,10000000,false],
  ["days","Hypothetical working days avoided",0,3650,true],
  ["costPerDay","Estimated net vacancy cost per opening / working day ($)",0,10000000,false],
  ["months","Comparison horizon (months)",1,60,true],
  ["burden","Incremental employer cost above base (%)",0,200,false],
  ["oneTime","Additional one-time cost per opening ($)",0,10000000,false]
];
export function sanitizeVacancy(raw){
  if(raw==null)return null;
  demand(typeof raw==="object"&&!Array.isArray(raw),"Invalid vacancy assumptions.");
  const out={};
  for(const [k,label,min,max,integer] of VACANCY_FIELDS){
    const n=optionalNumber(raw[k],{min,max,integer});
    demand(n!=null,"Enter "+label+" (zero only where allowed).");out[k]=n;
  }
  demand(out.alternate>=out.base,"Alternate base must be at least current base for this incremental-cost scenario.");
  return out;
}
export function saveVacancy(p,raw){
  return sanitizeSavedVacancy({scope:scopeOf(p),captured:localToday(),values:raw});
}
function sanitizeSavedVacancy(raw){
  if(raw==null)return null;
  const s=raw.scope;
  demand(s&&/^[0-9]{2}-[0-9]{4}$/.test(s.occ)&&typeof s.area==="string"&&s.area.length<=30&&s.area.length>0&&Object.hasOwn(LEVELS,s.level)&&EMPLOYMENT.includes(s.employment)&&WORK.includes(s.work),"Invalid vacancy scenario scope.");
  const values=sanitizeVacancy(raw.values);demand(values,"Missing vacancy scenario assumptions.");return {scope:{occ:s.occ,area:s.area,industry:str(s.industry,30),level:s.level,employment:s.employment,work:s.work},captured:date(raw.captured),values};
}
export function vacancyMath(raw){
  const v=sanitizeVacancy(raw);demand(v,"Enter all scenario assumptions.");
  const daily=v.costPerDay*v.openings,avoidable=daily*v.days,baseIncrease=(v.alternate-v.base)*v.openings,
    recurring=baseIncrease*(1+v.burden/100)*(v.months/12),oneTime=v.oneTime*v.openings,incremental=recurring+oneTime;
  return {v,daily,avoidable,baseIncrease,recurring,oneTime,incremental,net:avoidable-incremental,breakeven:daily>0?incremental/daily:null};
}
export function vacancyBrief(p,raw){
  const r=vacancyMath(raw),v=r.v;
  demand(p.intake.employment==="Direct hire","Confirm direct-hire engagement for this annual salary scenario; use contract economics for hourly engagements.");
  return baseBrief(p,"Vacancy cost scenario","Illustrative cost trade-off","Compare explicit hypothetical vacancy costs and additional compensation over the selected horizon. A salary increase is not assumed to shorten a search.",
    [["Affected openings",String(v.openings)],["Current / alternate annual base",fmtMoney(v.base)+" / "+fmtMoney(v.alternate)],["Hypothetical days avoided",String(v.days)+" working days"],["Entered net cost per opening / day",fmtMoney(v.costPerDay)],["Horizon",v.months+" months"],["Additional employer cost assumption",v.burden+"% of base increase"],["Additional one-time cost per opening",fmtMoney(v.oneTime)],["Scenario vacancy cost avoided",fmtMoney(r.avoidable)],["Additional compensation and one-time costs",fmtMoney(r.incremental)],["Illustrative net difference",(r.net<0?"−":"+")+fmtMoney(Math.abs(r.net))],["Break-even working days",r.breakeven==null?"Unavailable (zero daily cost)":r.breakeven.toFixed(1)]],
    ["Confirm the incremental net cost of a vacancy with the client and finance team.","Treat days avoided as a hypothetical input, not a forecast or a consequence of higher pay."],
    "Consultant-entered scenario only. Vacancy costs = openings × net cost per working day × hypothetical days avoided. Incremental cost = openings × (annual base increase × (1 + employer burden %) × months / 12 + one-time cost).",
    ["The model does not include unentered taxes, incentives, business risks or financial effects. Not a guarantee of savings, hiring speed or ROI.","Use net cost estimates to avoid counting the same cost twice. Review before sharing."]);
}
export async function sensitivity(p,ceiling,step){
  ceiling=positive(ceiling);step=positive(step);
  demand(ceiling!=null&&step!=null&&ceiling+2*step<=10000000,"Enter a positive ceiling and increment within supported salary bounds.");
  const m=await model(p.market),blocked=m.fallback||contract(p),levels=["entry","intermediate","senior","lead"].map(key=>({key,label:LEVELS[key].short,pct:referencePercentile(key),reference:payAt(referencePercentile(key),m.row,m.factor)}));
  const rows=[ceiling-step,ceiling,ceiling+step,ceiling+2*step].filter(x=>x>0).map(pay=>({pay,phrase:blocked?"Not assessed":percentileOf(pay,m.row,m.factor).phrase,
    gaps:levels.map(l=>!blocked&&l.reference!=null?Math.max(0,l.reference-pay):null)}));
  return {rows,levels,blocked,fallback:m.fallback,contract:contract(p),basis:basisLine(m),sourceArea:m.a.name,year:D.meta.year};
}
export function sensitivityBrief(p,r){
  return baseBrief(p,"Salary sensitivity analysis","Salary ceiling versus modeled references","Compare explicitly tested annual ceilings with the installed occupational distribution. Experience references are percentile assumptions, not measured pay by years of experience.",
    [...r.levels.map(l=>[l.label+" assumed reference",fmtMoney(l.reference)+" · modeled percentile "+l.pct+(r.fallback?" · national fallback":"")]),...r.rows.map(x=>[fmtMoney(x.pay)+" ceiling",x.phrase+" | "+r.levels.map((l,i)=>l.label+" shortfall "+fmtMoney(x.gaps[i])).join(" · ")])],
    ["Confirm the salary budget and actual essential requirements; use this comparison to discuss alternatives, not to predict responses."],
    r.basis,["Shortfall is the positive difference between the assumed reference and tested ceiling, not an estimate of required pay for a particular candidate.","National fallback and contract engagements suppress local annual ceiling positioning and shortfalls.", "Occupational pay percentiles describe published or modeled wage distributions, not candidate availability."]);
}
export async function marketShortlist(p,areas){
  const ids=[...new Set([p.market.area,...areas])];demand(ids.length<=MAX_MARKETS+1&&ids.every(x=>D.areaById.has(x)),"Select supported comparison markets.");
  const home=area(p.market.area),ceiling=salaryCeiling(p),records=await Promise.all(ids.map(async key=>{
    const a=area(key),m=await model({...p.market,area:key});
    const reference=payAt(referencePercentile(p.market.lvl),m.row,m.factor);
    const gap=!m.fallback&&!contract(p)&&reference!=null&&ceiling!=null?Math.max(0,reference-ceiling):null;
    const dist=home?.lat!=null&&a?.lat!=null&&home?.lon!=null&&a?.lon!=null?miles(home.lat,home.lon,a.lat,a.lon):null;
    return {id:key,location:a.name,sourceArea:m.a.name,fallback:m.fallback,median:m.median,reference,gap,emp:m.fallback?null:m.row.emp,dist,rpp:a.rpp??null,basis:basisLine(m)};
  }));
  return {records,ceiling,contract:contract(p),rppYear:D.meta.rpp_year??null};
}
const distText=x=>x==null?"—":Math.round(x).toLocaleString("en-US")+" mi";
export function marketShortlistBrief(p,r){
  return baseBrief(p,"Sourcing market shortlist","Selected hiring-market comparisons","Compare selected areas for the same occupation and wage assumptions. No availability, willingness to relocate or actual commute is inferred.",
    [["Proposed annual ceiling / comparator",fmtMoney(r.ceiling)],...r.records.map(x=>[x.location,(x.fallback?"National fallback only; ":"")+"median "+fmtMoney(x.median)+" | assumed reference "+fmtMoney(x.reference)+" | ceiling shortfall "+fmtMoney(x.gap)+" | reported employment "+(x.emp==null?"—":x.emp.toLocaleString("en-US"))+" | center distance "+distText(x.dist)+" | BEA price index "+(x.rpp??"—")+(r.rppYear?" ("+r.rppYear+")":"")])],
    ["Confirm geographic eligibility, commute and relocation policy before sourcing.","Review the selected markets individually; reported employment is not an attainable talent pool."],
    r.records.map(x=>x.location+": "+x.basis).join(" | "),
    ["Distances are approximate center-to-center straight-line distances, not travel times. RPP is the bundled all-items price index, not personal cost of living.","National fallback suppresses local employment and gap. Hourly contract roles suppress annual ceiling gaps."]);
}
const benchmarkKey=s=>JSON.stringify([s.occ,s.area,s.ind,s.lvl,s.basis,s.manualGrowth]);
export async function makeBenchmark(p,identifier){
  const m=await model(p.market);
  return sanitizeBenchmark({id:identifier,captured:localToday(),occ:p.market.occ,area:p.market.area,ind:p.market.ind||"",lvl:p.market.lvl,basis:m.ag.basis,manualGrowth:m.ag.basis==="manual"?m.ag.growth:null,
    year:D.meta.year,sourceArea:m.a.id,fallback:m.fallback,publishedMedian:m.row.p50,median:m.median,reference:payAt(referencePercentile(p.market.lvl),m.row,m.factor),
    factor:m.factor,growth:m.ag.growth,months:m.ag.months,evidence:basisLine(m)});
}
export function sanitizeBenchmark(r){
  demand(r&&id(r.id)&&/^[0-9]{2}-[0-9]{4}$/.test(r.occ)&&typeof r.area==="string"&&r.area.length>0&&r.area.length<=30,"Invalid benchmark capture.");
  const captured=date(r.captured),year=optionalNumber(r.year,{min:1900,max:2100,integer:true}),factor=positive(r.factor,100),
    publishedMedian=positive(r.publishedMedian),median=positive(r.median),reference=r.reference==null?null:positive(r.reference),growth=optionalNumber(r.growth,{min:-10,max:20}),months=optionalNumber(r.months,{min:0,max:1200});
  demand(year!=null&&factor!=null&&publishedMedian!=null&&median!=null&&(r.reference==null||reference!=null)&&growth!=null&&months!=null&&str(r.evidence,1000),"Invalid benchmark capture values.");
  demand(["eci","published","manual"].includes(r.basis)&&Object.hasOwn(LEVELS,r.lvl)&&typeof r.fallback==="boolean","Invalid benchmark capture basis.");
  demand(Math.abs(median-publishedMedian*factor)<=Math.max(.01,median*.0000001),"Inconsistent modeled benchmark.");
  const manualGrowth=r.basis==="manual"?optionalNumber(r.manualGrowth,{min:-10,max:20}):null;
  demand(r.basis!=="manual"||manualGrowth!=null&&manualGrowth===growth,"Invalid manual benchmark aging.");
  demand(typeof r.sourceArea==="string"&&r.sourceArea.length<=30&&r.sourceArea.length>0&&(r.fallback?r.sourceArea==="99":r.sourceArea===r.area),"Invalid source geography.");
  return {id:r.id,captured,occ:r.occ,area:r.area,ind:str(r.ind,30),lvl:r.lvl,basis:r.basis,manualGrowth,year,sourceArea:r.sourceArea,fallback:r.fallback,publishedMedian,median,reference,factor,growth,months,evidence:str(r.evidence,1000)};
}
export function compareBenchmark(current,saved){
  const compatible=benchmarkKey(current)===benchmarkKey(saved)&&!current.fallback&&!saved.fallback&&current.sourceArea===saved.sourceArea;
  return {compatible,releaseDifference:compatible?current.year!==saved.year:null,rawChange:compatible?current.publishedMedian-saved.publishedMedian:null,
    modelChange:compatible?current.median-saved.median:null,refChange:compatible&&current.reference!=null&&saved.reference!=null?current.reference-saved.reference:null};
}
export const PACK_SECTIONS=[["market","Market executive assessment (includes proposed pay range)"],["sensitivity","Salary ceiling comparison (includes tested pay assumptions)"],["meeting","Meeting agenda (no private register notes or salary target)"],["weekly","Latest saved same-scope weekly update (includes approved notes)"],["shortlist","Anonymous shortlist finding statuses (no evidence notes)"],["sourcing","Selected sourcing markets (includes proposed ceiling)"],["vacancy","Saved hypothetical vacancy cost scenario"]];
export async function decisionPack(p,chosen,{includeAgreed=false,sensitivityInputs=null}={}){
  const selected=PACK_SECTIONS.filter(([key])=>chosen.includes(key));
  demand(selected.length>0,"Select at least one client report section.");
  const parts=[];
  for(const [key,label] of selected){
    let report;
    if(key==="market")report=await clientAssessment({...p,clientReport:{...p.clientReport,includeTarget:false}});
    if(key==="sensitivity"){demand(sensitivityInputs,"Enter an explicit salary ceiling and comparison increment first.");report=sensitivityBrief(p,await sensitivity(p,sensitivityInputs.ceiling,sensitivityInputs.step));}
    if(key==="meeting")report=meetingBrief(p,{includeAgreed});
    if(key==="weekly"){
      const s=p.ops.weekly.slice().reverse().filter(s=>sameScope(s.scope,scopeOf(p))).sort((a,b)=>b.captured.localeCompare(a.captured))[0];demand(s,"No saved weekly snapshot in this search scope.");report=weeklyBrief(p,s,priorWeekly(s,p.ops.weekly));
    }
    if(key==="shortlist"){
      demand(p.ops.criteria.length&&p.ops.candidates.length&&sameScope(p.ops.shortlistScope,scopeOf(p)),"No anonymous shortlist for the current scope.");report=shortlistBrief(p,false);
    }
    if(key==="sourcing"){demand(p.decision.markets.some(a=>a!==p.market.area),"Save at least one alternate sourcing market first.");report=marketShortlistBrief(p,await marketShortlist(p,p.decision.markets));}
    if(key==="vacancy"){demand(p.decision.vacancy&&sameScope(p.decision.vacancy.scope,scopeOf(p)),"Save a complete vacancy scenario for the current scope first.");report=vacancyBrief(p,p.decision.vacancy.values);}
    parts.push({label,report});
  }
  const rows=[],decisions=[],notes=[];
  for(const {label,report:r} of parts){
    rows.push([label,r.headline+" — "+r.assessment],...r.rows.map(([k,v])=>[k,String(v??"Not recorded")]),["Source / scope",r.basis]);
    decisions.push(...r.decisions.map(d=>r.reportTitle?r.reportTitle+": "+d:d));
    notes.push(...r.notes);
  }
  return baseBrief(p,"Client search decision pack","Prepared discussion packet","Selected report sections compiled on "+localToday()+". Review the exact content before exporting or saving an approved copy.",
    rows,[...new Set(decisions)],"See the source and scope row within each selected section. The report combines recorded inputs, published estimates and modeled comparisons; it is not a live hiring assessment.",[...new Set(notes)].concat("Private intake text, expected hiring target, internal margins, account records and shortlist evidence notes are not included automatically."));
}
// Saved packs contain only the reviewed, printable model. Plain text is rendered
// through existing escaped HTML/DOM/PDF paths; nothing from a backup auto-shares.
export function sanitizePacket(raw){
  demand(raw&&id(raw.id)&&raw.report&&typeof raw.report==="object","Invalid saved client packet.");
  const captured=date(raw.captured),r=raw.report;
  const string=(v,max)=>{demand(typeof v==="string"&&v.length<=max,"Invalid or oversized packet text.");return v;};
  const rows=arr(r.rows,240,"packet rows").map(row=>{demand(Array.isArray(row)&&row.length===2,"Invalid packet row.");return [string(row[0],850),string(row[1],6000)];});
  const decisions=arr(r.decisions,180,"packet decisions").map(v=>string(v,1600));
  const notes=arr(r.notes,100,"packet notes").map(v=>string(v,1600));
  const report={brand:string(r.brand,80),preparedFor:string(r.preparedFor||"",100),preparedBy:string(r.preparedBy||"",100),reportTitle:"Client search decision pack",sectionTitle:"Decision context",tableTitle:"Comparison",decisionTitle:"Discussion",
    title:string(r.title,160),location:string(r.location,200),asOf:date(r.asOf),headline:string(r.headline,200),assessment:string(r.assessment,2000),rows,decisions,basis:string(r.basis,12000),notes};
  demand(report.asOf===captured,"Saved pack date is inconsistent.");
  demand(new TextEncoder().encode(JSON.stringify(report)).length<=110000,"Client packet exceeds the saved size limit. Select fewer sections.");
  return {id:raw.id,captured,report};
}
export function sanitizeDecisionData(raw){
  if(raw==null)return defaultDecisionData();
  demand(typeof raw==="object"&&!Array.isArray(raw),"Invalid decision-support backup.");
  const markets=arr(raw.markets,MAX_MARKETS,"saved comparison markets");
  demand(markets.every(a=>typeof a==="string"&&D.areaById.has(a))&&new Set(markets).size===markets.length,"Invalid or duplicate comparison markets.");
  return {markets,benchmarks:unique(arr(raw.benchmarks,MAX_BENCHMARKS,"benchmark captures").map(sanitizeBenchmark),"benchmark capture"),
    vacancy:sanitizeSavedVacancy(raw.vacancy),packs:unique(arr(raw.packs,MAX_PACKS,"client decision packs").map(sanitizePacket),"client packet")};
}
