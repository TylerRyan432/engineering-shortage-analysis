// Consultant-entered assumptions and observations only. No hiring-outcome predictions.
import { money } from "./math.js";

export const FUNNEL = [
  ["outreach","Unique prospects contacted"],["replies","Unique prospects who replied"],
  ["screens","Screened"],["submitted","Submitted to client"],["interviews","Interviewed"],
  ["offers","Offered"],["accepted","Accepted"],["started","Started"]
];
export const EMPLOYMENT = ["Unspecified","Direct hire","W-2 contract","Contract-to-hire"];
export const WORK = ["Unspecified","On-site","Hybrid","Remote"];
export const ACCOUNT_STATUS = ["Research","Verified fit","Outreach","Engaged","Opportunity","Not pursuing"];
export const PRIORITY = ["High","Normal","Low"];
export const CURRENCY_CAP = 10000000;
export const emptyCount = () => Object.fromEntries(FUNNEL.map(([k])=>[k,null]));

export function optionalNumber(value, {min=0,max=CURRENCY_CAP,integer=false}={}) {
  if(value===null||value===undefined||value==="")return null;
  if(typeof value!=="number"&&typeof value!=="string")return null;
  if(typeof value==="string"&&!value.trim())return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n))?n:null;
}
export const integerCount=v=>optionalNumber(v,{max:1000000,integer:true});
export const rate=(numerator,denominator)=>Number.isFinite(numerator)&&Number.isFinite(denominator)&&denominator>0&&numerator>=0&&numerator<=denominator?numerator/denominator:null;
export function isoDate(value) {
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return "";
  const d=new Date(value+"T00:00:00Z");
  return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value?value:"";
}
export const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};

export function funnelStats(counts,{closed=false}={}) {
  const errors=[], clean={};
  let last=null,lastLabel="";
  for(const [key,label] of FUNNEL) {
    const raw=counts?.[key],n=integerCount(raw);
    clean[key]=n;
    if(raw!=null&&raw!==""&&n==null)errors.push(label+" must be a whole number from 0 to 1,000,000.");
    if(closed&&n==null)errors.push(label+" is required for a closed cohort (enter 0 if observed zero).");
    if(n!=null){
      if(last!=null&&n>last)errors.push(label+" cannot exceed "+lastLabel.toLowerCase()+" for the same nested cohort.");
      last=n;lastLabel=label;
    }
  }
  if(clean.outreach==null)errors.push("Enter the number of unique prospects contacted.");
  const metrics=[
    ["Response rate",clean.replies,clean.outreach],
    ["Screened / replied",clean.screens,clean.replies],
    ["Submitted / screened",clean.submitted,clean.screens],
    ["Interviewed / submitted",clean.interviews,clean.submitted],
    ["Offered / interviewed",clean.offers,clean.interviews],
    ["Offer acceptance",clean.accepted,clean.offers],
    ["Starts / accepted",clean.started,clean.accepted],
    ["Starts / outreach",clean.started,clean.outreach]
  ].map(([label,n,d])=>({label,n,d,value:errors.length?null:rate(n,d)}));
  return {counts:clean,errors,metrics};
}

export function validateCohortDraft(draft,existing=[],{today=localToday(),employment="Unspecified"}={}) {
  const start=isoDate(draft.start),end=isoDate(draft.end),closed=draft.closed===true;
  const stats=funnelStats(draft.counts,{closed});
  const errors=[...stats.errors];
  if(!start||!end||start>end)errors.unshift("Enter a valid first-contact date range (start on or before end).");
  else {
    if(end>today)errors.unshift("The contact window cannot end in the future.");
    if(existing.some(c=>c.id!==draft.id&&c.start<=end&&start<=c.end))
      errors.unshift("This contact window overlaps another cohort in the project. Edit the existing cohort or use a distinct contact window.");
  }
  const acceptedMedian=optionalNumber(draft.acceptedMedian,{min:1}),acceptedN=integerCount(draft.acceptedN);
  const hasAccepted=draft.acceptedMedian!=null&&draft.acceptedMedian!==""||draft.acceptedN!=null&&draft.acceptedN!=="";
  if(hasAccepted&&(employment!=="Direct hire"||acceptedMedian==null||acceptedN==null||acceptedN<1||stats.counts.accepted==null||acceptedN>stats.counts.accepted))
    errors.push("An accepted-base median requires direct-hire employment, a positive annual base median, and an observed salary count from 1 through the number accepted.");
  return {errors,cohort:{start,end,closed,dedup:draft.dedup===true,counts:stats.counts,
    acceptedMedian:hasAccepted?acceptedMedian:null,acceptedN:hasAccepted?acceptedN:null}};
}

// Group historical observations only on an exact, explicit context. The wage
// benchmark factor can change with aging; reference and ratio are frozen at entry.
export function calibrationKey(context) {
  if(!context||context.fallback||!context.occ||!context.area||!context.level||
      !EMPLOYMENT.includes(context.employment)||context.employment==="Unspecified"||
      !WORK.includes(context.work)||context.work==="Unspecified"||
      !context.basis||!Number.isInteger(context.year))return null;
  return JSON.stringify([context.occ,context.area,context.industry||"",context.level,context.basis,
    context.growth??null,context.year,context.employment,context.work]);
}

export function compensationBin(snapshot) {
  if(snapshot?.employment!=="Direct hire"||snapshot.targetBasis!=="Entered target"||!Number.isFinite(snapshot.target)||snapshot.target<=0||
      !Number.isFinite(snapshot.reference)||snapshot.reference<=0||snapshot.fallback)return "Not comparable";
  const ratio=snapshot.target/snapshot.reference;
  return ratio<0.9?"Below 90% of reference":ratio>1.1?"Above 110% of reference":"90–110% of reference";
}

function pooled(cohorts){
  const counts=Object.fromEntries(FUNNEL.map(([key])=>[key,cohorts.reduce((n,c)=>n+c.counts[key],0)]));
  // Totals can exceed one million across cohorts; use rate directly, not per-cohort validation.
  const metrics=[
    ["Response rate",counts.replies,counts.outreach],["Submission / screen",counts.submitted,counts.screens],
    ["Interview / submission",counts.interviews,counts.submitted],["Offer / interview",counts.offers,counts.interviews],
    ["Offer acceptance",counts.accepted,counts.offers],["Starts / outreach",counts.started,counts.outreach]
  ].map(([label,n,d])=>({label,n,d,value:rate(n,d),small:d>0&&d<30}));
  return {cohorts:cohorts.length,counts,metrics};
}

export function calibrate(projects,current) {
  const key=calibrationKey(current),all=projects.flatMap(p=>p.cohorts.map(c=>({projectId:p.id,...c})));
  const matched=key?all.filter(c=>calibrationKey(c.snapshot)===key):[];
  const eligible=matched.filter(c=>c.closed===true&&c.dedup===true&&funnelStats(c.counts,{closed:true}).errors.length===0);
  const groups=["Below 90% of reference","90–110% of reference","Above 110% of reference","Not comparable"]
    .map(label=>({label,...pooled(eligible.filter(c=>compensationBin(c.snapshot)===label))})).filter(x=>x.cohorts>0);
  return {key,all:all.length,matched:matched.length,eligible:eligible.length,excluded:all.length-eligible.length,
    totals:pooled(eligible),groups,overlappingProjects:eligible.some((a,i)=>eligible.slice(i+1).some(b=>a.projectId!==b.projectId&&a.start<=b.end&&b.start<=a.end))};
}

export const PACKAGE_FIELDS=[
  ["base","Annual base salary ($)",0,CURRENCY_CAP],
  ["bonusPct","Target annual bonus (% of base)",0,100],
  ["payoutPct","Modeled bonus payout (% of target)",0,200],
  ["allowance","Annual recurring cash allowance ($)",0,CURRENCY_CAP],
  ["benefits","Estimated annual employer benefits value ($)",0,CURRENCY_CAP],
  ["retirement","Estimated annual employer retirement contribution ($)",0,CURRENCY_CAP],
  ["equity","Assumed annual equity vest value ($)",0,CURRENCY_CAP],
  ["signing","One-time signing payment ($)",0,CURRENCY_CAP],
  ["relocation","One-time relocation support ($)",0,CURRENCY_CAP],
  ["pto","Annual paid time off (days)",0,365]
];
export const newPackage=label=>({label,...Object.fromEntries(PACKAGE_FIELDS.map(([key])=>[key,null]))});
export const defaultPackages=()=>["Current package","Proposed package","Alternative package"].map(newPackage);

export function packageValue(input) {
  const fields=Object.fromEntries(PACKAGE_FIELDS.map(([k,_,min,max])=>[k,optionalNumber(input?.[k],{min,max})]));
  const missing=PACKAGE_FIELDS.filter(([k])=>fields[k]==null&&k!=="payoutPct").map(([k,label])=>label);
  const f=fields;
  if(f.base==null||f.base<=0)return {valid:false,fields,missing};
  const targetBonus=f.bonusPct==null?null:f.base*f.bonusPct/100;
  // Target is an illustrative scenario when payout is unspecified, never an assumed realized amount.
  const modeledBonus=targetBonus==null?null:targetBonus*(f.payoutPct??100)/100;
  const annualCash=f.base+(modeledBonus??0)+(f.allowance??0);
  const recurringValue=annualCash+(f.benefits??0)+(f.retirement??0)+(f.equity??0);
  const firstYear=recurringValue+(f.signing??0)+(f.relocation??0);
  return {valid:true,fields,missing,targetBonus,modeledBonus,payoutAssumed:f.bonusPct!=null&&f.bonusPct>0&&f.payoutPct==null,
    annualCash,recurringValue,firstYear,complete:missing.length===0};
}

export const ECON_FIELDS=[
  ["weeks","Comparison period (weeks)",1,52],
  ["directBase","Direct-hire annual base salary ($)",1,CURRENCY_CAP],
  ["directBurden","Direct-hire recurring employer load (% of salary)",0,200],
  ["directFee","One-time placement fee (% of annual base)",0,100],
  ["directOther","Other one-time direct-hire costs ($)",0,CURRENCY_CAP],
  ["payRate","Contract hourly pay rate ($)",0.01,10000],
  ["billRate","Contract hourly bill rate ($)",0,10000],
  ["paidHours","Paid hours per week",0,168],
  ["billedHours","Billed hours per week",0,168],
  ["contractBurden","Contract employer load (% of gross pay)",0,200],
  ["contractOther","Other contract labor costs ($ per week)",0,CURRENCY_CAP],
  ["conversion","Optional conversion fee paid by client ($)",0,CURRENCY_CAP]
];
export function defaultEconomics(){return {...Object.fromEntries(ECON_FIELDS.map(([k])=>[k,null])),weeks:52,paidHours:40,billedHours:40};}

export function contractEconomics(raw) {
  const f=Object.fromEntries(ECON_FIELDS.map(([k,_,min,max])=>[k,optionalNumber(raw?.[k],{min,max})]));
  const errors=[];
  for(const [k,label,min,max] of ECON_FIELDS)if(raw?.[k]!=null&&raw[k]!==""&&f[k]==null)errors.push(label+" must be between "+min+" and "+max+".");
  if(f.paidHours!=null&&f.billedHours!=null&&f.billedHours>f.paidHours)errors.push("Billed hours cannot exceed paid hours in this simplified labor-cost model.");
  const dReady=["weeks","directBase","directBurden","directFee"].every(k=>f[k]!=null)&&!errors.length;
  const cReady=["weeks","payRate","billRate","paidHours","billedHours","contractBurden"].every(k=>f[k]!=null)&&!errors.length;
  let direct=null,contract=null;
  if(dReady){
    const wages=f.directBase*f.weeks/52,load=wages*f.directBurden/100,fee=f.directBase*f.directFee/100,other=f.directOther??0;
    direct={wages,load,fee,other,clientCost:wages+load+fee+other,optionalOmitted:f.directOther==null};
  }
  if(cReady){
    const paid=f.paidHours*f.weeks,billed=f.billedHours*f.weeks,grossPay=paid*f.payRate,load=grossPay*f.contractBurden/100,other=(f.contractOther??0)*f.weeks;
    const laborCost=grossPay+load+other,revenue=billed*f.billRate,contribution=revenue-laborCost,conversion=f.conversion??0;
    contract={paid,billed,grossPay,load,other,laborCost,revenue,contribution,conversion,clientCost:revenue+conversion,
      margin:revenue>0?contribution/revenue:null,rateMarkup:f.payRate>0?(f.billRate-f.payRate)/f.payRate:null,
      loadedMarkup:laborCost>0?contribution/laborCost:null,loadedPerBilledHour:billed>0?laborCost/billed:null,
      optionalOmitted:f.contractOther==null||f.conversion==null};
  }
  const delta=direct&&contract?contract.clientCost-direct.clientCost:null;
  const breakEven=direct&&contract&&contract.billed>0&&direct.clientCost>=contract.conversion?
    (direct.clientCost-contract.conversion)/contract.billed:null;
  return {fields:f,errors,direct,contract,delta,breakEven};
}

export const fmtRate=r=>r==null?"—":(100*r).toFixed(1)+"%";
export const fmtMoney=n=>n==null?"—":money(n);
export const fmtHourly=n=>n==null?"—":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+"/hr";

export function intakeReview(project) {
  const p=project.market,i=project.intake;
  const lo=optionalNumber(p.lo,{min:1}),hi=optionalNumber(p.hi,{min:1}),target=optionalNumber(i.target,{min:1});
  const band=lo!=null||hi!=null?[Math.min(lo??hi,hi??lo),Math.max(lo??hi,hi??lo)]:null;
  const out=[
    ["Engagement type",i.employment!=="Unspecified","Confirm direct hire, W-2 contract or contract-to-hire."],
    ["Work arrangement",i.work!=="Unspecified","Confirm on-site, hybrid or remote eligibility."],
    ["Hiring geography",p.area!=="99"||i.work==="Remote","Choose a specific hiring metro unless the role is genuinely remote."],
    ["Approved base / annual wage comparator",Boolean(band),"Confirm approved salary range; for contract roles use hourly economics separately."],
    ["Realistic hiring target",target!=null,"Ask the hiring manager what salary they expect to actually approve."],
    ["Headcount",i.openings!=null&&i.openings>0,"Confirm active headcount and approval status."],
    ["Must-have capabilities",Boolean(i.mustHave.trim()),"Identify essential day-one duties, credentials and experience."],
    ["Trainable preferences",Boolean(i.preferred.trim()),"Separate nice-to-have skills and adjacent industry backgrounds."],
    ["Interview & approval process",Boolean(i.process.trim()),"Confirm interview stages, decision authority and feedback turnaround."],
    ["Target start date",Boolean(i.targetStart),"Confirm desired start date and timing flexibility."],
    ["Selling points",Boolean(i.pitch.trim()),"Identify the business, technical and total-rewards reasons a candidate would move."]
  ];
  if(band&&target!=null&&(target<band[0]||target>band[1]))out.push(["Target outside proposed range",false,"Resolve approval before presenting the expected pay in outreach."]);
  if(lo!=null&&hi!=null&&lo>hi)out.push(["Range endpoints",false,"Lower and upper salary values are reversed; reconcile the stated range."]);
  return out.map(([label,done,question])=>({label,done,question}));
}

export function intakeText(project,areaLabel,occupationLabel) {
  const i=project.intake,m=project.market,review=intakeReview(project);
  const values=[m.lo,m.hi].filter(v=>Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
  const band=values.length?money(values[0])+(values.at(-1)!==values[0]?"–"+money(values.at(-1)):""):"Not entered";
  return [
    "CLIENT INTAKE DISCUSSION",project.label,
    occupationLabel+" · "+areaLabel+" · "+m.lvl,
    "Employment: "+i.employment+" | Work: "+i.work+" | Headcount: "+(i.openings??"Not entered"),
    "Annual base/comparator: "+band+" | Expected target: "+fmtMoney(i.target),
    "Target start: "+(i.targetStart||"Not confirmed")+" | Relocation: "+i.relocation,
    "", "ESSENTIAL CAPABILITIES",i.mustHave||"Not confirmed",
    "", "TRAINABLE / PREFERRED",i.preferred||"Not confirmed",
    "", "INTERVIEW AND APPROVAL PROCESS",i.process||"Not confirmed",
    "", "SELLING POINTS",i.pitch||"Not confirmed",
    "", "CONSTRAINTS / FLEXIBILITY",i.flex||"Not confirmed",
    "", "QUESTIONS TO CONFIRM",...review.filter(x=>!x.done).map(x=>"• "+x.question),
    "", "Review before sharing; consultant-entered assumptions, not independently verified."
  ].join("\n");
}
