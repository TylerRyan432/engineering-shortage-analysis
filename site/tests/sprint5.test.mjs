import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {D,init,pay} from "../js/data.js";
import {model,readHash,pageLink} from "../js/model.js";
import {createProject,duplicateProject,createWorkspaceStore,parseBundle} from "../js/workspace_store.js";
import {cohortSnapshot} from "../js/workspace_panels.js";
import {FUNNEL,localToday} from "../js/workspace_calc.js";
import {feasibility,feasibilityText,tradeoff,captureWeekly,priorWeekly,weeklyBrief,bottlenecks,scopeOf,sanitizeOffer,offerIntelligence,shortlistBrief,sanitizeOps,sanitizeSignal,safeEvidenceUrl,opportunityQueue,defaultOps} from "../js/workspace_ops.js";
import {reportHtml,createProjectPdf,assessmentText} from "../js/workspace_report.js";
import {modeFor,workspaceTabs} from "../js/modes.js";
import {encryptWorkspace,decryptWorkspace} from "../js/workspace_vault.js";
globalThis.fetch=async path=>{try{const data=await readFile(new URL("../"+path,import.meta.url));return {ok:true,json:async()=>JSON.parse(data)};}catch{return {ok:false};}};
await init();
const req=createRequire(import.meta.url), PDF=req("../vendor/jspdf.umd.min.js").jsPDF;
const mk=(id="p1")=>{const p=createProject({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000},"PRIVATE_PROJECT",id);Object.assign(p.intake,{employment:"Direct hire",work:"On-site",target:137999,mustHave:"PRIVATE_MUST",preferred:"PRIVATE_PREFERRED",process:"PRIVATE_PROCESS"});return p;};
const counts=a=>Object.fromEntries(FUNNEL.map(([k],i)=>[k,a[i]??null]));
const record=(id,start,end,snapshot,a,extra={})=>({id,start,end,snapshot,counts:counts(a),closed:true,dedup:true,acceptedMedian:null,acceptedN:null,...extra});
const verifyReport=(a,title,excluded=[])=>{const txt=assessmentText(a),html=reportHtml(a);assert.ok(txt.toLowerCase().includes(title.toLowerCase()));assert.ok(html.includes(title));for(const privateValue of excluded){assert.ok(!txt.includes(privateValue));assert.ok(!html.includes(privateValue));}assert.match(createProjectPdf(a,PDF).output(),/^%PDF/);return txt;};

test("feasibility uses actual market evidence, marks contract and national fallback limitations, excludes raw intake",async()=>{
  const p=mk(),f=await feasibility(p);assert.equal(f.median,(await model(p.market)).median);assert.equal(f.fallback,false);assert.ok(f.flags.some(x=>x.factor==="Compensation"));assert.doesNotMatch(feasibilityText(f),/PRIVATE_|137,999/);assert.match(feasibilityText(f),/not a validated feasibility score/);
  p.market.occ="17-2021";p.market.title=undefined;
  const rows=await pay(p.market.occ);p.market.area=D.areas.find(x=>x.id!=="99"&&!rows.has(x.id)).id;
  const fallback=await feasibility(p);assert.equal(fallback.fallback,true);assert.match(fallback.flags.find(x=>x.factor==="Compensation").evidence,/Local reference unavailable/);
  p.intake.employment="W-2 contract";assert.match((await feasibility(p)).flags.find(x=>x.factor==="Compensation").evidence,/not hourly contract pay/);
});

test("trade-offs recalculate real wage references and do not mutate source project",async()=>{
  const p=mk(),before=JSON.stringify(p);const draft={area:"99",level:"senior",lo:100000,hi:120000};const t=await tradeoff(p,draft);
  assert.equal(t.alt.median,(await model({...p.market,area:"99",lvl:"senior"})).median);assert.equal(t.alt.gap,Math.max(0,t.alt.reference-120000));assert.equal(t.change,t.alt.gap-t.base.gap);assert.equal(JSON.stringify(p),before);
  await assert.rejects(tradeoff(p,{...draft,lo:150000}),/lower bound/);
  p.intake.employment="W-2 contract";const contract=await tradeoff(p,draft);assert.equal(contract.base.gap,null);assert.equal(contract.alt.gap,null);
  p.intake.employment="Direct hire";p.market.occ="17-2021";const rows=await pay("17-2021"),missing=D.areas.find(x=>x.id!=="99"&&!rows.has(x.id));
  const fall=await tradeoff(p,{...draft,area:missing.id});assert.equal(fall.alt.fallback,true);assert.equal(fall.alt.gap,null);assert.equal(fall.alt.employment,null);
});

test("weekly capture excludes mismatched/unconfirmed cohorts, distinguishes unknown, preserves captured counts and exports only approved notes",async()=>{
  const p=mk(),s=await cohortSnapshot(p);
  p.cohorts=[
    record("r1","2025-01-01","2025-01-07",s,[100,30,20,15,8,4,3,2]),
    record("r2","2025-01-08","2025-01-14",s,[50,10,null,null,null,null,null,null],{closed:false}),
    record("r3","2025-01-15","2025-01-20",{...s,work:"Remote"},[30,10,8,5,4,3,2,1]),
    record("r4","2025-01-21","2025-01-24",s,[20,10,8,5,4,3,2,1],{dedup:false})];
  const snap=captureWeekly(p,{id:"weekly1",start:"2025-01-01",end:"2025-01-10",today:"2025-01-25",notes:{progress:"Approved progress <script>bad()</script>",internal:"SECRET"}});
  assert.equal(snap.cohorts,2);assert.equal(snap.open,1);assert.equal(snap.excluded,2);assert.equal(snap.weekContacts,100);assert.equal(snap.partial,1);assert.equal(snap.counts.outreach,150);assert.equal(snap.counts.screens,null);assert.equal(snap.counts.replies,40);
  p.cohorts[0].counts.outreach=110;const newer=captureWeekly(p,{id:"weekly2",start:"2025-01-08",end:"2025-01-14",today:"2025-02-01"});
  assert.equal(snap.counts.outreach,150);assert.equal(newer.counts.outreach,160);assert.equal(priorWeekly(newer,[snap,newer]),snap);assert.equal(priorWeekly({...newer,scope:{...newer.scope,work:"Remote"}},[snap]),null);
  assert.match(verifyReport(weeklyBrief(p,newer,snap),"Weekly search update",["PRIVATE_","137,999"]),/net change \+10/);
  const brief=weeklyBrief(p,snap,null);assert.match(verifyReport(brief,"Weekly search update",["PRIVATE_","SECRET"]),/Approved progress/);assert.doesNotMatch(reportHtml(brief),/<script>/);
  assert.throws(()=>captureWeekly(p,{id:"future",start:"2025-01-01",end:"2099-01-01",today:"2025-01-25"}),/valid past/);
});

test("bottleneck comparisons use exact context and sufficient denominators, disclose overlap",async()=>{
  const p=mk(),q=mk("p2"),s=await cohortSnapshot(p);
  p.cohorts=[record("a","2025-01-01","2025-01-31",s,[100,20,10,8,5,4,2,2]),record("b","2025-02-01","2025-02-28",s,[100,20,10,8,5,4,2,2])];
  q.cohorts=[record("c","2025-01-01","2025-01-31",s,[100,50,30,20,15,10,8,4]),record("d","2025-02-01","2025-02-28",s,[100,50,30,20,15,10,8,4]),record("e","2025-03-01","2025-03-30",{...s,work:"Remote"},[100,50,30,20,15,10,8,4])];
  const r=bottlenecks(p,[p,q],s);assert.equal(r.own,2);assert.equal(r.peers,2);assert.equal(r.overlaps,true);assert.equal(r.transitions[0].d,200);assert.equal(r.transitions[0].r,.2);assert.equal(r.transitions[0].pr,.5);assert.equal(r.transitions[0].state,"Review lower observed rate");assert.equal(r.transitions.at(-1).state,"Limited comparison");
  assert.equal(bottlenecks(p,[p],s).transitions[0].delta,null);assert.equal(bottlenecks(p,[p,q],{...s,fallback:true}).own,0);
});

test("offer intelligence respects decisions, unit, scope, disclosed reasons and paired gaps",()=>{
  const p=mk(),make=(id,status,offered,expected,unit="Annual base",scope=scopeOf(p))=>sanitizeOffer({id,date:"2025-01-01",status,offered,expected,unit,scope,reason:"Compensation"});
  p.ops.offers=[make("a","Accepted",120000,125000),make("b","Declined",100000,120000),make("c","Pending",null,null),make("d","Withdrawn",null,null),make("e","Accepted",60,65,"Hourly pay"),make("f","Accepted",200000,200000,"Annual base",{...scopeOf(p),work:"Remote"})];
  const r=offerIntelligence(p,"Annual base");assert.equal(r.decided,2);assert.equal(r.acceptance,.5);assert.equal(r.pending,1);assert.equal(r.withdrawn,1);assert.equal(r.pairedMedianGap,-12500);assert.deepEqual(r.reasons,[["Compensation",1]]);assert.equal(r.acceptedMedian,120000);assert.equal(r.declinedMedian,100000);
  assert.equal(offerIntelligence(p,"Hourly pay").acceptedMedian,60);assert.equal(p.ops.offers[0].reason,"Not recorded / not disclosed");assert.throws(()=>make("bad","Accepted",0,100),/Invalid numeric/);
});

test("shortlist defaults to unverified and shares evidence only with two opt-ins, no personal ranking",()=>{
  const p=mk();p.ops=sanitizeOps({...p.ops,shortlistScope:scopeOf(p),criteria:[{id:"a",name:"CAD experience",priority:"Essential"},{id:"b",name:"Test planning",priority:"Preferred"}],candidates:[{id:"c1",number:1,assessments:{a:{state:"Confirmed",evidence:"APPROVED",share:true},b:{state:"Confirmed",evidence:"PRIVATE_NOTE",share:false}}},{id:"c2",number:2,assessments:{a:{state:"Confirmed",evidence:"",share:true}}}],nextCandidate:3});
  const off=shortlistBrief(p,false),on=shortlistBrief(p,true);assert.equal(p.ops.candidates[1].assessments.a.state,"Not verified");assert.match(verifyReport(off,"Anonymous candidate comparison",["APPROVED","PRIVATE_NOTE","PRIVATE_PROJECT"]),/non-ranked comparison/);assert.match(verifyReport(on,"Anonymous candidate comparison",["PRIVATE_NOTE"]),/APPROVED/);
});

test("opportunity watchlist accepts dated sourced records, not hiring claims; review and URL validation",()=>{
  const p=mk(),q=mk("q");p.accounts=[{id:"account1"}];q.status="Closed";
  const signal={id:"s1",accountId:"account1",company:"Example",type:"Facility expansion",title:"Example event",source:"Authorized company report",sourceUrl:"https://example.com/report",observed:"2025-01-01",eventDate:"",dueDate:"2025-01-02",note:"Reviewed example",reviewed:true,status:"Reviewed source",action:"Check local office"};
  p.ops.signals=[sanitizeSignal(signal)];q.ops.signals=[sanitizeSignal({...signal,id:"s2",note:"",reviewed:true})];assert.equal(q.ops.signals[0].reviewed,false);assert.equal(q.ops.signals[0].status,"Research");
  assert.equal(opportunityQueue([p,q],{today:"2025-01-03"})[0].due,"Overdue");assert.equal(opportunityQueue([p,q]).length,1);assert.equal(opportunityQueue([p,q],{includeClosed:true}).length,2);assert.equal(opportunityQueue([p,q],{query:"missing"}).length,0);assert.equal(opportunityQueue([p,q],{scope:"p1"})[0].linked,true);
  assert.equal(safeEvidenceUrl("javascript:alert(1)"),"");assert.equal(safeEvidenceUrl("https://example.com/r?token=private"),"");assert.throws(()=>sanitizeSignal({...signal,source:""}),/named authorized source/);
});

test("v1 backup and encrypted snapshots preserve all new records; old backup and duplicate remain compatible",async()=>{
  const p=mk(),s=await cohortSnapshot(p);p.cohorts=[record("a","2025-01-01","2025-01-07",s,[100,30,20,15,8,4,3,2])];p.ops.weekly=[captureWeekly(p,{id:"w1",start:"2025-01-01",end:"2025-01-07",today:"2025-01-07"})];
  p.ops.offers=[sanitizeOffer({id:"a",date:"2025-01-01",scope:scopeOf(p),status:"Declined",unit:"Annual base",offered:100000,expected:120000,reason:"Compensation"})];
  p.ops.shortlistScope=scopeOf(p);p.ops.criteria=[{id:"a",name:"CAD",priority:"Essential"}];p.ops.candidates=[{id:"b",number:1,assessments:{a:{state:"Confirmed",evidence:"Approved",share:true}}}];p.ops.nextCandidate=2;
  p.ops.signals=[sanitizeSignal({id:"s1",accountId:"account1",company:"Example",type:"Facility expansion",title:"Example event",source:"Named company report",observed:"2025-01-01",status:"Research"})];
  const store=createWorkspaceStore(null);store.add(p);const raw=store.backup(),restored=parseBundle(raw).projects[0];assert.deepEqual(restored.ops,p.ops);
  const old=JSON.parse(raw);delete old.projects[0].ops;assert.deepEqual(parseBundle(JSON.stringify(old)).projects[0].ops,defaultOps());assert.deepEqual(duplicateProject(p).ops,defaultOps());assert.throws(()=>sanitizeOps("malformed"),/Invalid search operations/);assert.throws(()=>sanitizeOps({...p.ops,offers:[p.ops.offers[0],p.ops.offers[0]]}),/Duplicate/);
  const pass="A strong independent sample passphrase";assert.deepEqual((await decryptWorkspace(await encryptWorkspace(raw,pass),pass)).projects[0].ops,p.ops);
});

test("three modes group tools; legacy routes and workspaces remain reachable and link-safe",()=>{
  for(const id of ["market","search","business","workspace","price","offer","strategy","locations","report","about"])assert.equal(readHash("#/"+id).page,id);
  assert.equal(modeFor("price"),"market");assert.equal(modeFor("workspace"),"search");assert.equal(modeFor("business"),"business");assert.equal(modeFor("about"),"");
  const tabs=[["a","a",null,"Plan the search"],["b","b",null,"Business development"]];assert.equal(workspaceTabs("all",tabs).length,2);assert.deepEqual(workspaceTabs("search",tabs),[tabs[0]]);assert.deepEqual(workspaceTabs("business",tabs),[tabs[1]]);
  for(const id of ["search","business","workspace"])assert.doesNotMatch(pageLink(id,{...mk().market,lo:105000,hi:140000,target:137999,project:"PRIVATE"}),/lo=|hi=|137999|PRIVATE/);
  assert.match(pageLink("price",mk().market),/lo=105000/);
});
