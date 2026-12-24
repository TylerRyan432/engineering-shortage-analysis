import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { D, init } from "../js/data.js";
import { normalizeParams,pageLink,readHash } from "../js/model.js";
import { FUNNEL,funnelStats,validateCohortDraft,calibrate,calibrationKey,compensationBin,packageValue,contractEconomics,
  intakeReview,localToday,defaultEconomics,fmtHourly } from "../js/workspace_calc.js";
import { createProject,duplicateProject,createWorkspaceStore,parseBundle,serializeBundle,STORAGE_KEY,emptyBundle,safeSourceUrl } from "../js/workspace_store.js";
import { addResearchAccount,updateNeed,accountCsv,sortAccounts } from "../js/workspace_accounts.js";
import { stageSearchProject,consumeSearchProject } from "../js/workspace_handoff.js";
import { cohortSnapshot } from "../js/workspace_panels.js";
globalThis.fetch=async path=>{try{const json=JSON.parse(await readFile(new URL("../"+path,import.meta.url),"utf8"));return {ok:true,json:async()=>json};}catch{return {ok:false};}};
await init();
const p=normalizeParams({occ:"17-2011",area:"31080",basis:"published",lvl:"intermediate",lo:105000,hi:140000});
const newP=(id="p1")=>createProject(p,"Synthetic "+id,id);
const count=(values)=>Object.fromEntries(FUNNEL.map(([k],i)=>[k,values[i]??null]));
const c1=count([100,20,10,5,4,2,1,1]),c2=count([10,5,3,2,1,1,1,0]);
const context={occ:p.occ,area:p.area,title:"Aerospace engineers",areaLabel:"Los Angeles",industry:"",industryLabel:"All industries",level:p.lvl,basis:"published",growth:0,year:D.meta.year,employment:"Direct hire",work:"On-site",fallback:false,target:120000,targetBasis:"Entered target",reference:120000,wageNote:"Synthetic historical benchmark",recorded:"2025-06-01"};
const cohort=(id,counts,snapshot=context,extra={})=>({id,start:id==="c1"?"2025-01-01":"2025-02-01",end:id==="c1"?"2025-01-31":"2025-02-28",closed:true,dedup:true,counts,acceptedMedian:null,acceptedN:null,snapshot:{...snapshot},...extra});
function fakeStorage(initial=null){const m=new Map(initial==null?[]:[[STORAGE_KEY,initial]]);let writes=0;return {getItem:k=>m.get(k)??null,setItem(k,v){writes++;m.set(k,v);},removeItem:k=>m.delete(k),get writes(){return writes;}};}

test("funnel counts and denominators require a nested consistent cohort and treat unknown/zero correctly",()=>{
  const f=funnelStats(c1,{closed:true});
  assert.deepEqual(f.errors,[]);
  assert.equal(f.metrics[0].value,0.2);
  assert.equal(f.metrics[5].value,0.5);
  assert.equal(f.metrics[7].value,0.01);
  assert.ok(funnelStats(count([10,11,0,0,0,0,0,0]),{closed:true}).errors.length);
  assert.ok(funnelStats(count([10,4.5]),{closed:false}).errors.length);
  assert.ok(funnelStats(count([10,8]),{closed:true}).errors.length);
  assert.deepEqual(funnelStats(count([10,8]),{closed:false}).errors,[]);
  assert.equal(funnelStats(count([0,0,0,0,0,0,0,0]),{closed:true}).metrics[0].value,null);
});
test("cohort windows cannot overlap; accepted salary median needs valid sample and direct hire",()=>{
  const a=cohort("c1",c1);
  assert.ok(validateCohortDraft({...cohort("c2",c2),start:"2025-01-30"},[a],{employment:"Direct hire"}).errors.some(x=>x.includes("overlaps")));
  assert.ok(validateCohortDraft({...a,acceptedMedian:125000,acceptedN:2},[],{employment:"Direct hire"}).errors.length);
  assert.ok(validateCohortDraft({...a,acceptedMedian:125000,acceptedN:1},[],{employment:"W-2 contract"}).errors.length);
  assert.deepEqual(validateCohortDraft({...a,acceptedMedian:125000,acceptedN:1},[],{employment:"Direct hire"}).errors,[]);
  assert.ok(validateCohortDraft({...a,end:"2099-01-01"},[],{today:"2026-12-23",employment:"Direct hire"}).errors.length);
  assert.ok(validateCohortDraft({...a,start:"2025-02-31"},[],{employment:"Direct hire"}).errors.length);
});
test("historical calibration pools denominators, excludes unmatched/open/unconfirmed and midpoint proxies",()=>{
  const a=newP("a"),b=newP("b"),other=newP("other");
  a.cohorts=[cohort("c1",c1)];
  b.cohorts=[cohort("c2",c2,{...context,target:140000}),cohort("c3",c1,context,{closed:false}),cohort("c4",c1,context,{dedup:false})];
  other.cohorts=[cohort("c5",c1,{...context,area:"99"}),cohort("c6",c1,{...context,fallback:true})];
  const r=calibrate([a,b,other],context);
  assert.equal(r.all,6);assert.equal(r.matched,4);assert.equal(r.eligible,2);
  assert.equal(r.totals.counts.outreach,110);assert.equal(r.totals.metrics[0].value,25/110);
  assert.equal(r.totals.metrics[4].value,2/3);
  assert.equal(r.groups.length,2);
  assert.equal(compensationBin({...context,target:100000}),"Below 90% of reference");
  assert.equal(compensationBin({...context,target:108000}),"90–110% of reference");
  assert.equal(compensationBin({...context,target:90000,targetBasis:"Range midpoint proxy"}),"Not comparable");
  assert.equal(compensationBin({...context,employment:"W-2 contract"}),"Not comparable");
  assert.equal(calibrationKey({...context,work:"Unspecified"}),null);
  assert.equal(calibrate([a],{...context,growth:3}).eligible,0);
});
test("all 40 occupations freeze a usable current market reference, without inventing a salary",async()=>{
  for(const o of D.meta.occupations){
    const project=createProject({occ:o.code,area:"99",lvl:"any",basis:"published"},"Synthetic");
    project.intake.employment="Direct hire";project.intake.work="Remote";
    const snap=await cohortSnapshot(project);
    assert.equal(snap.occ,o.code);assert.ok(snap.reference>0,o.code);assert.equal(snap.target,null);assert.equal(snap.targetBasis,"Not entered");
    assert.ok(calibrationKey(snap));
  }
});
test("total rewards separates recurring, one-time and PTO, labels unknown components",()=>{
  const r=packageValue({base:100000,bonusPct:10,payoutPct:75,allowance:2000,benefits:12000,retirement:5000,equity:8000,signing:4000,relocation:6000,pto:24});
  assert.ok(r.valid&&r.complete);assert.equal(r.targetBonus,10000);assert.equal(r.modeledBonus,7500);
  assert.equal(r.annualCash,109500);assert.equal(r.recurringValue,134500);assert.equal(r.firstYear,144500);
  const incomplete=packageValue({base:100000,bonusPct:10});
  assert.ok(incomplete.payoutAssumed);assert.equal(incomplete.annualCash,110000);assert.ok(!incomplete.complete);
  assert.equal(packageValue({}).valid,false);
  assert.equal(packageValue({base:100000,bonusPct:0,payoutPct:0}).modeledBonus,0);
});
test("common-period contract economics separates client cost, gross contribution, markup and margin",()=>{
  const raw={weeks:26,directBase:100000,directBurden:20,directFee:25,directOther:1000,payRate:50,billRate:80,paidHours:40,billedHours:35,contractBurden:20,contractOther:100,conversion:5000};
  const r=contractEconomics(raw);
  assert.deepEqual(r.errors,[]);assert.equal(r.direct.wages,50000);assert.equal(r.direct.fee,25000);assert.equal(r.direct.clientCost,86000);
  assert.equal(r.contract.grossPay,52000);assert.equal(r.contract.laborCost,65000);assert.equal(r.contract.revenue,72800);
  assert.equal(r.contract.contribution,7800);assert.equal(r.contract.clientCost,77800);
  assert.equal(r.contract.margin,7800/72800);assert.equal(r.contract.rateMarkup,0.6);assert.equal(r.delta,-8200);
  assert.ok(Math.abs(r.breakEven-81000/910)<1e-8);assert.equal(fmtHourly(r.breakEven),"$89.01/hr");
  const zero=contractEconomics({...raw,billedHours:0});
  assert.equal(zero.contract.margin,null);assert.equal(zero.breakEven,null);
  assert.ok(contractEconomics({...raw,billedHours:41}).errors.length);
  assert.equal(contractEconomics({...raw,directFee:null}).direct,null);
  assert.equal(contractEconomics(defaultEconomics()).contract,null);
  assert.ok(contractEconomics({...raw,billRate:10}).contract.margin<0);
});
test("intake checklist surfaces unknown requirements and target outside the entered band",()=>{
  const pr=newP();pr.intake.target=150000;pr.intake.mustHave="Required capability";
  const review=intakeReview(pr);
  assert.ok(review.find(x=>x.label==="Must-have capabilities").done);
  assert.ok(!review.find(x=>x.label==="Target outside proposed range").done);
  assert.ok(!review.find(x=>x.label==="Work arrangement").done);
});
test("workspace saves only after opt-in; valid backup restores; disabling removes persisted copy but keeps memory",()=>{
  const storage=fakeStorage(),s=createWorkspaceStore(storage),project=newP();
  project.intake.target=121234;project.intake.mustHave="Synthetic confidential capability";
  s.add(project);assert.equal(storage.writes,0);assert.equal(s.enabled,false);
  assert.ok(s.enable());assert.equal(storage.writes,1);
  s.touch(project);assert.equal(storage.writes,2);
  const resumed=createWorkspaceStore(storage);assert.equal(resumed.enabled,true);assert.equal(resumed.active.intake.target,121234);
  const backed=parseBundle(s.backup());assert.equal(backed.projects[0].intake.mustHave,"Synthetic confidential capability");
  assert.ok(resumed.disable());assert.equal(storage.getItem(STORAGE_KEY),null);assert.equal(resumed.active.id,project.id);
  const copy=duplicateProject(project,"copy");assert.equal(copy.intake.target,121234);assert.deepEqual(copy.cohorts,[]);assert.deepEqual(copy.accounts,[]);
});
test("versioned backup rejects invalid/duplicate records and leaves corrupt old storage untouched",()=>{
  const s=newP();s.cohorts=[cohort("c1",c1)];s.accounts=[];
  const b={version:1,activeId:s.id,projects:[s]};
  assert.equal(parseBundle(serializeBundle(b)).projects[0].cohorts[0].counts.outreach,100);
  assert.throws(()=>parseBundle(JSON.stringify({...b,projects:[s,s]})),/Duplicate project/);
  assert.throws(()=>parseBundle(JSON.stringify({...b,version:999})),/Unsupported/);
  assert.throws(()=>parseBundle(JSON.stringify({...b,projects:[{...s,market:{...s.market,occ:"fake"}}]})),/unknown occupation/);
  assert.throws(()=>parseBundle(JSON.stringify({...b,projects:[{...s,economics:{...s.economics,weeks:900}}]})),/Invalid contract model/);
  assert.throws(()=>parseBundle(JSON.stringify({...b,projects:[{...s,cohorts:[cohort("c1",c1),cohort("c2",c1,context,{start:"2025-01-30"})]}]})),/overlaps/);
  const storage=fakeStorage("{bad data");const store=createWorkspaceStore(storage);assert.ok(store.blocked);assert.equal(store.enabled,false);
  assert.equal(store.enable(),false);assert.equal(storage.getItem(STORAGE_KEY),"{bad data");
  store.disable();assert.equal(storage.getItem(STORAGE_KEY),null);
  const working=createWorkspaceStore(fakeStorage());working.add(newP("keep"));
  assert.throws(()=>working.replace({...b,version:2}));
  assert.equal(working.active.id,"keep");
});
test("failed saving preserves tab memory and reports that the browser copy may be stale",()=>{
  const storage={getItem(){return null;},setItem(){throw Error("quota");},removeItem(){}};
  const s=createWorkspaceStore(storage);s.add(newP());
  assert.equal(s.enable(),false);assert.ok(s.active);assert.match(s.warning,/save failed/);
});
test("account lead snapshots are unverified, duplicates do not overwrite, manual evidence is required",()=>{
  const project=newP();
  const r=addResearchAccount(project,"Example Engineering",{id:"lead",filing:{occ:p.occ,scope:p.area,scopeLabel:"LA",period:"FY2026",filings:4,median:120000,title:"Engineer",staffing:false}});
  assert.ok(r.ok);assert.equal(r.account.need,"Unverified");
  assert.equal(addResearchAccount(project,"example engineering!",{id:"duplicate"}).ok,false);assert.equal(project.accounts.length,1);
  assert.equal(updateNeed(r.account,"Hiring need confirmed by consultant").ok,false);
  r.account.evidenceDate="2025-02-01";r.account.evidenceNote="Synthetic example: user recorded business need.";
  assert.ok(updateNeed(r.account,"Hiring need confirmed by consultant").ok);
  assert.equal(accountCsv(project)[1].at(-1),"Aggregate DOL visa wage filings, not verified openings or hiring intent.");
  assert.equal(safeSourceUrl("javascript:alert(1)"),"");assert.equal(safeSourceUrl("https://user:pass@example.com"),"");
  assert.equal(safeSourceUrl("https://example.com/research"),"https://example.com/research");
  const second=addResearchAccount(project,"Another account",{id:"lead2"}).account;second.priority="High";
  assert.equal(sortAccounts(project.accounts)[0].id,"lead2");
});
test("workspace URL strips pay and private fields; explicit project handoff is once-only and exact context",()=>{
  const url=pageLink("workspace",{...p,project:"SECRET",target:135999,notes:"CONFIDENTIAL"});
  assert.match(url,/^#\/workspace/);assert.doesNotMatch(url,/lo=|hi=|SECRET|135999|CONFIDENTIAL/);
  const read=readHash(url);assert.equal(read.page,"workspace");
  assert.equal(read.params.occ,p.occ);
  stageSearchProject({...p,notes:"NEVER INCLUDE"},{target:135999,mode:"remote"});
  const saved=consumeSearchProject(read.params);
  assert.equal(saved.market.lo,105000);assert.equal(saved.target,135999);assert.equal(saved.work,"Remote");
  assert.doesNotMatch(JSON.stringify(saved),/NEVER INCLUDE/);assert.equal(consumeSearchProject(read.params),null);
  stageSearchProject(p,{target:135999,mode:"local"});assert.equal(consumeSearchProject({...read.params,area:"99"}),null);
});
