import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {D,init} from "../js/data.js";
import {createProject,duplicateProject,createWorkspaceStore,parseBundle} from "../js/workspace_store.js";
import {clientAssessment,assessmentText,insightHistory,activityPlan,followUpQueue,calendarFile,pooledStats} from "../js/workspace_insights.js";
import {cohortSnapshot} from "../js/workspace_panels.js";
import {reportHtml,createProjectPdf} from "../js/workspace_report.js";
import {encryptWorkspace,decryptWorkspace,readRemote,writeRemote,syncEndpoint,parseEnvelope} from "../js/workspace_vault.js";
import {freshness,manifestMatches,verifyBundledFiles} from "../js/data_quality.js";
import {FUNNEL} from "../js/workspace_calc.js";

globalThis.fetch=async path=>{try{const data=await readFile(new URL("../"+path,import.meta.url));return {ok:true,json:async()=>JSON.parse(data),arrayBuffer:async()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)};}catch{return {ok:false};}};
await init();
const mk=(name="PRIVATE_PROJECT",id="p1")=>{const p=createProject({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000},name,id);Object.assign(p.intake,{employment:"Direct hire",work:"On-site",target:137999,mustHave:"PRIVATE_MUST",preferred:"PRIVATE_PREFERRED",process:"PRIVATE_PROCESS",pitch:"PRIVATE_PITCH"});return p;};
const count=a=>Object.fromEntries(FUNNEL.map(([k],i)=>[k,a[i]]));
const req=createRequire(import.meta.url),PDF=req("../vendor/jspdf.umd.min.js").jsPDF;
const pass="a strong randomly generated sample passphrase";
function record(id,start,end,snapshot,counts,options={}){return {id,start,end,snapshot,counts,closed:true,dedup:true,acceptedMedian:null,acceptedN:null,...options};}

test("executive brief allowlists approved assumptions; report HTML escapes branding; PDF renders",async()=>{
  const p=mk();p.clientReport={brand:"<script>bad()</script>",preparedFor:"Example Client",preparedBy:"Example consultant",includeTarget:false};
  p.economics.payRate=123; p.economics.billRate=987; p.accounts=[{name:"PRIVATE_EMPLOYER"}];
  const a=await clientAssessment(p),str=assessmentText(a),html=reportHtml(a);
  for(const secret of ["PRIVATE_PROJECT","PRIVATE_MUST","PRIVATE_PREFERRED","PRIVATE_PROCESS","PRIVATE_PITCH","PRIVATE_EMPLOYER","137,999","987"]){assert.ok(!str.includes(secret),secret);assert.ok(!html.includes(secret),secret);}
  assert.match(str,/Example Client/);assert.doesNotMatch(html,/<script>/);assert.match(html,/&lt;script&gt;/);
  const pdf=createProjectPdf(a,PDF);assert.match(pdf.output(),/^%PDF/);assert.ok(pdf.internal.getNumberOfPages()>=1);
  p.clientReport.includeTarget=true;assert.match(assessmentText(await clientAssessment(p)),/137,999/);
  p.intake.employment="W-2 contract";assert.match((await clientAssessment(p)).headline,/hourly/);
});

test("fallback is explicit and does not recommend a local wage",async()=>{
  const p=createProject({occ:"17-2021",area:"31080",basis:"published"},"Test","z");
  const a=await clientAssessment(p);
  // Find a metro without a release estimate if chosen test metro now has data.
  if(!a.headline.includes("unavailable")){
    const {pay}=await import("../js/data.js");const rows=await pay("17-2021"),missing=D.areas.find(x=>x.id!=="99"&&!rows.has(x.id));assert.ok(missing);p.market.area=missing.id;
  }
  const b=await clientAssessment(p);assert.match(b.headline,/Local wage evidence unavailable/);assert.match(b.assessment,/National pay/);
});

test("historical trends aggregate exact context and distinguish selected from other projects",async()=>{
  const p=mk(),q=mk("Other","p2"),s=await cohortSnapshot(p);
  p.cohorts=[record("r1","2025-01-01","2025-01-31",s,count([100,30,20,15,8,4,3,2])),record("r2","2025-02-01","2025-02-28",s,count([50,10,8,6,5,4,3,1])),
    record("excluded","2025-03-01","2025-03-31",s,count([50,10,8,6,5,4,3,1]),{dedup:false})];
  q.cohorts=[record("peer","2025-01-01","2025-01-31",s,count([50,20,10,8,5,4,3,2])),record("other","2025-04-01","2025-04-30",{...s,work:"Remote"},count([50,20,10,8,5,4,3,2]))];
  const r=insightHistory(p,[p,q],s);
  assert.equal(r.own.cohorts,2);assert.equal(r.peers.cohorts,1);assert.equal(r.combined.counts.outreach,200);assert.equal(r.combined.started,5/200);assert.equal(r.own.started,3/150);assert.equal(r.trend.length,2);assert.equal(r.excluded,1);assert.ok(r.overlaps);
  const plan=activityPlan(r.combined,{goal:"started",count:4,weeks:4});assert.ok(plan.qualified);assert.equal(plan.rows[0].total,160);assert.equal(plan.rows[0].weekly,40);assert.equal(plan.rows.at(-1).total,4);assert.equal(plan.rows.at(-1).weekly,1);
  assert.equal(activityPlan(pooledStats([p.cohorts[0]]),{goal:"started",count:4,weeks:4}).rows.length,0);
  assert.equal(insightHistory(p,[p,q],{...s,fallback:true}).combined.cohorts,0);
});
test("follow-up queue excludes closed and not-pursuing, groups local due dates, calendar has neutral text",()=>{
  const p=mk(),q=mk("Other","p2");q.status="Closed";
  const account=(id,dueDate,status="Research")=>({id,name:"PRIVATE_EMPLOYER_"+id,priority:"Normal",status,dueDate,nextAction:"PRIVATE_NOTE",need:"Unverified"});
  p.accounts=[account("a","2026-12-22"),account("b","2026-12-23"),account("c","2026-12-25"),account("d","2027-01-05"),account("e",""),account("ignore","2026-12-23","Not pursuing")];q.accounts=[account("closed","2026-12-23")];
  const rows=followUpQueue([p,q],"2026-12-23",7);assert.deepEqual(rows.map(r=>r.bucket),["Overdue","Today","Upcoming","Later","Unscheduled"]);
  const ics=calendarFile(rows);assert.match(ics,/DTSTART;VALUE=DATE:20261225/);assert.match(ics,/DTEND;VALUE=DATE:20261226/);assert.doesNotMatch(ics,/PRIVATE/);assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,4);
});
test("new report and activity preferences survive v1 restore; duplicates clear recipient and opt-in target",()=>{
  const p=mk();p.clientReport={brand:"Approved brand",preparedFor:"Client",preparedBy:"Consultant",includeTarget:true};p.activityPlan={goal:"offers",count:4,weeks:5};
  const store=createWorkspaceStore(null);store.add(p);const restored=parseBundle(store.backup()).projects[0];assert.deepEqual(restored.clientReport,p.clientReport);assert.deepEqual(restored.activityPlan,p.activityPlan);
  const duplicate=duplicateProject(p);assert.equal(duplicate.clientReport.preparedFor,"");assert.equal(duplicate.clientReport.includeTarget,false);
  const old=JSON.parse(store.backup());delete old.projects[0].clientReport;delete old.projects[0].activityPlan;assert.equal(parseBundle(JSON.stringify(old)).projects[0].activityPlan.weeks,4);
});
test("encrypted snapshots authenticate ciphertext, use random new salts/IVs and round-trip v1 project data",async()=>{
  const store=createWorkspaceStore(null);store.add(mk());
  const raw=store.backup(),one=await encryptWorkspace(raw,pass),two=await encryptWorkspace(raw,pass);
  assert.doesNotMatch(one,/PRIVATE_PROJECT|137999|passphrase/);
  assert.notEqual(JSON.parse(one).salt,JSON.parse(two).salt);assert.notEqual(JSON.parse(one).iv,JSON.parse(two).iv);
  assert.deepEqual(await decryptWorkspace(one,pass),parseBundle(raw));
  await assert.rejects(decryptWorkspace(one,"wrong passphrase for this test"),/incorrect passphrase/);
  const altered=JSON.parse(one);altered.ciphertext=(altered.ciphertext[0]==="A"?"B":"A")+altered.ciphertext.slice(1);
  await assert.rejects(decryptWorkspace(JSON.stringify(altered),pass),/altered encrypted data/);
  assert.throws(()=>parseEnvelope(one.replace("600000","1")),/Unsupported/);
  await assert.rejects(encryptWorkspace(raw,"short"),/strong passphrase/);
});
test("remote sync requires safe origin, explicit revision and rejects conflict without overwriting",async()=>{
  const store=createWorkspaceStore(null);store.add(mk());
  const encrypted=await encryptWorkspace(store.backup(),pass),token="A".repeat(40);
  assert.throws(()=>syncEndpoint("http://public.example"),/HTTPS/);assert.throws(()=>syncEndpoint("https://user:pass@example.com"),/HTTPS/);
  assert.equal(syncEndpoint("http://127.0.0.1:8080"),"http://127.0.0.1:8080/v1/vault");
  let revision=0,envelope=null;
  const fetcher=async(url,opts)=>{
    assert.equal(url,"https://approved.example/v1/vault");assert.equal(opts.headers.Authorization,"Bearer "+token);assert.equal(opts.redirect,"error");
    assert.doesNotMatch(JSON.stringify(opts.body??""),/PRIVATE_PROJECT|137999|passphrase/);
    if(opts.method==="GET")return new Response(JSON.stringify({revision,envelope}));
    const data=JSON.parse(opts.body);
    if(data.expected_revision!==revision)return new Response("conflict",{status:409});
    envelope=data.envelope;revision++;return new Response(JSON.stringify({revision}));
  };
  assert.equal((await readRemote("https://approved.example",token,fetcher)).revision,0);
  await writeRemote("https://approved.example",token,0,encrypted,fetcher);
  await assert.rejects(writeRemote("https://approved.example",token,0,encrypted,fetcher),/Remote version changed/);
  const pulled=await readRemote("https://approved.example",token,fetcher);
  assert.equal(pulled.revision,1);assert.deepEqual(await decryptWorkspace(pulled.envelope,pass),parseBundle(store.backup()));
});
test("bundled audit matches meta and file hashes; unknown/review periods do not claim live status",async()=>{
  const m=JSON.parse(await readFile(new URL("../data/quality.json",import.meta.url),"utf8"));assert.ok(manifestMatches(D.meta,m));
  const actual=await verifyBundledFiles(m);assert.deepEqual(actual.problems,[]);assert.ok(actual.files>50);
  const tampered={...m,files:{...m.files,"meta.json":{...m.files["meta.json"],sha256:"0".repeat(64)}}};
  const failed=await verifyBundledFiles(tampered);assert.match(failed.problems[0],/meta.json: Checksum differs/);
  const rows=freshness(D.meta,new Date("2030-01-01T12:00:00"));assert.ok(rows.every(x=>x.status==="Review source"));
});
