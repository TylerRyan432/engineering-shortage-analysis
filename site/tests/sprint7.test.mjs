import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {D,init,pay} from "../js/data.js";
import {model} from "../js/model.js";
import {createProject,duplicateProject,createWorkspaceStore,parseBundle} from "../js/workspace_store.js";
import {cohortSnapshot} from "../js/workspace_panels.js";
import {localToday,FUNNEL} from "../js/workspace_calc.js";
import {businessAgenda,agendaCalendar} from "../js/workspace_business_agenda.js";
import {scopeOf,captureWeekly} from "../js/workspace_ops.js";
import {defaultDecisionData,sanitizeDecisionData,saveVacancy,vacancyMath,vacancyBrief,sensitivity,sensitivityBrief,marketShortlist,marketShortlistBrief,makeBenchmark,compareBenchmark,sanitizeBenchmark,decisionPack,sanitizePacket} from "../js/workspace_decisions.js";
import {reportHtml,createProjectPdf,assessmentText} from "../js/workspace_report.js";
import {encryptWorkspace,decryptWorkspace} from "../js/workspace_vault.js";
globalThis.fetch=async path=>{try{const data=await readFile(new URL("../"+path,import.meta.url));return {ok:true,json:async()=>JSON.parse(data)};}catch{return {ok:false};}};
await init();
const PDF=createRequire(import.meta.url)("../vendor/jspdf.umd.min.js").jsPDF;
const mk=()=>{const p=createProject({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000},"PRIVATE_PROJECT","p1");Object.assign(p.intake,{employment:"Direct hire",work:"On-site",target:137999,mustHave:"PRIVATE_REQUIREMENT",pitch:"PRIVATE_PITCH"});p.clientReport.includeTarget=true;p.economics.billRate=987;return p;};
const inputs={openings:2,base:100000,alternate:110000,days:30,costPerDay:500,months:12,burden:20,oneTime:1000};
const checkReport=(r,excluded=["PRIVATE_","137,999","987/hr"])=>{
  const txt=assessmentText(r),html=reportHtml(r);
  for(const v of excluded){assert.ok(!txt.includes(v),v);assert.ok(!html.includes(v),v);}
  assert.match(createProjectPdf(r,PDF).output(),/^%PDF/);
  return txt;
};
test("salary sensitivity uses actual installed reference and salary distribution; no rank or gaps on fallback/contract",async()=>{
  const p=mk(),before=JSON.stringify(p),r=await sensitivity(p,120000,5000),m=await model(p.market);
  assert.deepEqual(r.rows.map(x=>x.pay),[115000,120000,125000,130000]);
  assert.equal(r.rows[1].gaps[2],Math.max(0,r.levels[2].reference-120000));assert.equal(r.year,D.meta.year);assert.match(r.basis,/BLS May/);assert.equal(JSON.stringify(p),before);
  assert.match(checkReport(sensitivityBrief(p,r)),/SALARY SENSITIVITY ANALYSIS/);assert.notEqual(m.median,null);
  p.intake.employment="W-2 contract";const c=await sensitivity(p,120000,5000);assert.ok(c.rows.every(x=>x.phrase==="Not assessed"&&x.gaps.every(g=>g==null)));
  p.intake.employment="Direct hire";p.market.occ="17-2021";const rows=await pay(p.market.occ);p.market.area=D.areas.find(x=>x.id!=="99"&&!rows.has(x.id)).id;
  const f=await sensitivity(p,120000,5000);assert.equal(f.fallback,true);assert.ok(f.rows.every(x=>x.gaps.every(g=>g==null)));
  await assert.rejects(sensitivity(p,0,5000),/positive/);
});
test("curated sourcing shortlist preserves selected geography, deduplicates markets and suppresses fallback local figures",async()=>{
  const p=mk(),r=await marketShortlist(p,["99","31080","99"]);assert.equal(r.records.length,2);assert.equal(r.records[0].id,"31080");assert.equal(r.records[1].dist,null);assert.equal(r.records[0].median,(await model(p.market)).median);assert.equal(r.records[0].dist,0);assert.match(checkReport(marketShortlistBrief(p,r)),/SOURCING MARKET SHORTLIST/);
  p.market.occ="17-2021";const wages=await pay("17-2021"),missing=D.areas.find(a=>a.id!=="99"&&!wages.has(a.id));const f=await marketShortlist(p,[missing.id]);const row=f.records.find(x=>x.id===missing.id);assert.equal(row.fallback,true);assert.equal(row.emp,null);assert.equal(row.gap,null);
  p.intake.employment="Contract-to-hire";assert.ok((await marketShortlist(p,["99"])).records.every(x=>x.gap==null));
});
test("vacancy scenario arithmetic, break-even, requirements, direct-hire gate and explicit saved scope",()=>{
  const p=mk(),r=vacancyMath(inputs);assert.equal(r.daily,1000);assert.equal(r.avoidable,30000);assert.equal(r.recurring,24000);assert.equal(r.oneTime,2000);assert.equal(r.incremental,26000);assert.equal(r.net,4000);assert.equal(r.breakeven,26);
  assert.equal(vacancyMath({...inputs,costPerDay:0}).breakeven,null);assert.throws(()=>vacancyMath({...inputs,days:null}),/Enter/);assert.throws(()=>vacancyMath({...inputs,alternate:90000}),/at least current/);
  assert.match(checkReport(vacancyBrief(p,inputs)),/hypothetical input/);const saved=saveVacancy(p,inputs);assert.deepEqual(saved.scope,scopeOf(p));assert.deepEqual(saved.values,inputs);
  p.intake.employment="Unspecified";assert.throws(()=>vacancyBrief(p,inputs),/direct-hire/);
});
test("benchmark capture preserves published vs modeled basis, exact comparability, fallback and rejects inconsistent values",async()=>{
  const p=mk(),s=await makeBenchmark(p,"b1");assert.equal(s.year,D.meta.year);assert.equal(s.publishedMedian,(await model(p.market)).row.p50);assert.equal(s.factor,1);
  const cmp=compareBenchmark(s,{...s,publishedMedian:s.publishedMedian-1000,median:s.median-1000,year:s.year-1});assert.equal(cmp.compatible,true);assert.equal(cmp.rawChange,1000);assert.equal(cmp.releaseDifference,true);
  assert.equal(compareBenchmark(s,{...s,lvl:"senior"}).compatible,false);assert.equal(compareBenchmark(s,{...s,fallback:true}).compatible,false);
  assert.throws(()=>sanitizeBenchmark({...s,median:s.median+500}),/Inconsistent/);
  p.market.basis="manual";p.market.g=4;const manual=await makeBenchmark(p,"b2");assert.equal(manual.manualGrowth,4);assert.equal(compareBenchmark(s,manual).compatible,false);assert.equal(compareBenchmark(manual,{...manual,manualGrowth:5}).compatible,false);
});
test("decision pack sections are opt-in, validates scope, excludes private target and evidence notes, and freezes exact preview",async()=>{
  const p=mk();p.workflow.actions=[{id:"task",title:"PRIVATE_ACTION",note:"PRIVATE_NOTE",type:"Task",state:"Open",owner:"Client",approved:"Approved action",due:"2025-01-01"}];
  p.ops.criteria=[{id:"a",name:"CAD",priority:"Essential"}];p.ops.candidates=[{id:"b",number:1,assessments:{a:{state:"Confirmed",evidence:"PRIVATE_EVIDENCE",share:true}}}];p.ops.shortlistScope=scopeOf(p);
  p.decision.markets=["99"];p.decision.vacancy=saveVacancy(p,inputs);
  const s=await cohortSnapshot(p);const counts=Object.fromEntries(FUNNEL.map(([k],i)=>[k,[100,40,20,15,10,5,3,2][i]]));p.cohorts=[{id:"c",start:"2025-01-01",end:"2025-01-07",snapshot:s,counts,closed:true,dedup:true}];p.ops.weekly=[captureWeekly(p,{id:"w",start:"2025-01-01",end:"2025-01-07",today:"2025-01-07",notes:{progress:"Approved weekly note"}})];
  await assert.rejects(decisionPack(p,[]),/Select at least one/);const meeting=await decisionPack(p,["meeting"]);assert.doesNotMatch(checkReport(meeting),/Approved action|105,000|Approved weekly note/);
  const r=await decisionPack(p,["market","meeting","weekly","shortlist","sourcing","vacancy"],{includeAgreed:true});const txt=checkReport(r);assert.match(txt,/Approved action/);assert.match(txt,/Approved weekly note/);assert.match(txt,/Candidate 01/);assert.match(txt,/105,000/);
  const archived=sanitizePacket({id:"packet1",captured:localToday(),report:r});p.market.lo=999999;assert.doesNotMatch(assessmentText(archived.report),/999,999/);
  p.intake.work="Remote";await assert.rejects(decisionPack(p,["weekly"]),/current|scope/);await assert.rejects(decisionPack(p,["shortlist"]),/current|scope/);await assert.rejects(decisionPack(p,["vacancy"]),/current|scope/);
});
test("decision data preserves historical snapshots and packets across old v1, encryption and duplicate",async()=>{
  const p=mk();p.decision.markets=["99"];p.decision.vacancy=saveVacancy(p,inputs);p.decision.benchmarks=[await makeBenchmark(p,"b1")];p.decision.packs=[sanitizePacket({id:"p1",captured:localToday(),report:await decisionPack(p,["market","vacancy"])})];
  const store=createWorkspaceStore(null);store.add(p);const raw=store.backup();assert.deepEqual(parseBundle(raw).projects[0].decision,p.decision);const old=JSON.parse(raw);delete old.projects[0].decision;assert.deepEqual(parseBundle(JSON.stringify(old)).projects[0].decision,defaultDecisionData());assert.deepEqual(duplicateProject(p).decision,defaultDecisionData());
  assert.throws(()=>sanitizeDecisionData({...p.decision,markets:["99","99"]}),/duplicate/);assert.throws(()=>sanitizeDecisionData({...p.decision,packs:[p.decision.packs[0],p.decision.packs[0]]}),/Duplicate/);
  const pass="An independent strong sprint 7 passphrase";assert.deepEqual((await decryptWorkspace(await encryptWorkspace(raw,pass),pass)).projects[0].decision,p.decision);
});

test("business agenda unifies existing account and signal due actions without implying unique companies or hiring need",()=>{
  const p=mk(),q=mk();q.id="p2";q.status="Closed";
  p.accounts=[{id:"a",name:"PRIVATE_COMPANY",status:"Research",need:"Unverified",priority:"Normal",dueDate:"2025-01-01",nextAction:"PRIVATE_NEXT"},{id:"ignored",name:"Ignored",status:"Not pursuing",priority:"Normal"}];
  p.ops.signals=[{id:"s",company:"PRIVATE_COMPANY",title:"Example event",status:"Follow up",accountId:"a",dueDate:"2025-01-03",observed:"2025-01-01",reviewed:true,action:"PRIVATE_RESEARCH"},{id:"done",company:"Example",status:"Closed",accountId:"a",dueDate:"2025-01-01",observed:"2025-01-01",title:"Closed"}];
  q.accounts=[{...p.accounts[0],id:"q1"}];
  const r=businessAgenda([p,q],{today:"2025-01-02"});assert.equal(r.length,2);assert.equal(r[0].bucket,"Overdue");assert.equal(r[1].bucket,"Next 7 days");assert.match(r[1].verification,/hiring need unverified/);assert.equal(businessAgenda([p,q],{includeClosed:true}).length,3);assert.equal(businessAgenda([p,q],{kind:"Opportunity research"}).length,1);
  const ics=agendaCalendar(r);assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,2);assert.doesNotMatch(ics,/PRIVATE/);
});
