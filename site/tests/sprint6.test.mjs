import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {init} from "../js/data.js";
import {createProject,duplicateProject,createWorkspaceStore,parseBundle} from "../js/workspace_store.js";
import {cohortSnapshot} from "../js/workspace_panels.js";
import {FUNNEL,localToday} from "../js/workspace_calc.js";
import {defaultWorkflow,sanitizeWorkflow,sanitizeAction,actionQueue,actionCalendar,milestoneReview,portfolioRows,channelResults,meetingBrief} from "../js/workspace_workflow.js";
import {reportHtml,createProjectPdf,assessmentText} from "../js/workspace_report.js";
import {encryptWorkspace,decryptWorkspace} from "../js/workspace_vault.js";
globalThis.fetch=async path=>{try{const data=await readFile(new URL("../"+path,import.meta.url));return {ok:true,json:async()=>JSON.parse(data)};}catch{return {ok:false};}};
await init();
const PDF=createRequire(import.meta.url)("../vendor/jspdf.umd.min.js").jsPDF;
const mk=(id="p1")=>{const p=createProject({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000},"PRIVATE_PROJECT",id);Object.assign(p.intake,{employment:"Direct hire",work:"On-site",target:137999,mustHave:"PRIVATE_INTAKE"});return p;};
const action=(id,patch={})=>sanitizeAction({id,type:"Task",title:"PRIVATE_ACTION",created:"2025-01-01",due:"2025-01-05",complete:"",state:"Open",owner:"Consultant",note:"PRIVATE_NOTE",approved:"",...patch},"2025-03-01");
const count=a=>Object.fromEntries(FUNNEL.map(([k],i)=>[k,a[i]]));
const rec=(id,start,end,snapshot,counts,extra={})=>({id,start,end,snapshot,counts:count(counts),closed:true,dedup:true,acceptedMedian:null,acceptedN:null,...extra});

test("action statuses and dates, cross-project queue, calendar and no confidential text",()=>{
  const p=mk(),q=mk("p2");q.status="Closed";
  p.workflow.actions=[action("overdue"),action("today",{due:"2025-01-06",type:"Client decision"}),action("upcoming",{due:"2025-01-07"}),action("done",{state:"Completed",complete:"2025-01-04"}),action("cancel",{state:"Cancelled"}),action("unscheduled",{due:""})];q.workflow.actions=[action("other")];
  const rows=actionQueue([p,q],{today:"2025-01-06"});assert.deepEqual(rows.map(r=>r.bucket),["Overdue","Due today","Next 7 days","Unscheduled","Completed","Cancelled"]);assert.equal(actionQueue([p,q],{today:"2025-01-06",includeClosed:true}).length,7);
  const ics=actionCalendar(rows);assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,3);assert.match(ics,/DTSTART;VALUE=DATE:20250106/);assert.doesNotMatch(ics,/PRIVATE/);
  assert.throws(()=>action("invalid",{state:"Completed"}),/actual completion/);assert.throws(()=>action("future",{state:"Completed",complete:"2099-01-01"}),/actual completion/);
});
test("milestone variance distinguishes actual completion, overdue and no baseline",()=>{
  const p=mk();p.workflow.actions=[action("a",{type:"Milestone",state:"Completed",complete:"2025-01-03"}),action("b",{type:"Milestone",state:"Completed",complete:"2025-01-07"}),action("c",{type:"Milestone",state:"Completed",due:"",complete:"2025-01-07"}),action("d",{type:"Milestone"})];
  const r=milestoneReview(p,"2025-01-10");assert.equal(r.completed,3);assert.equal(r.measured,2);assert.equal(r.onTime,1);assert.equal(r.overdue,1);assert.deepEqual(r.rows.map(a=>a.delta),[-2,2,null,null]);assert.equal(r.rows[3].lateDays,5);
});
test("portfolio filters status and queries, counts overdue and open decisions without mixing cohort data",()=>{
  const p=mk(),q=mk("p2");q.status="On hold";p.workflow.actions=[action("a",{type:"Client decision"}),action("b",{state:"Completed",complete:"2025-01-03"})];
  const r=portfolioRows([p,q],{today:"2025-01-06"});assert.equal(r.length,1);assert.equal(r[0].overdue,1);assert.equal(r[0].waiting,1);assert.equal(r[0].nextDue,"2025-01-05");assert.equal(portfolioRows([p,q],{status:"All",query:"aerospace"}).length,2);assert.equal(portfolioRows([p,q],{query:"none"}).length,0);
});
test("channel analytics uses existing exact-context eligible cohorts, excludes mixed/unknown and no duplicate totals",async()=>{
  const p=mk(),s=await cohortSnapshot(p);
  p.cohorts=[rec("a","2025-01-01","2025-01-07",s,[100,20,10,8,5,4,2,1]),rec("b","2025-01-08","2025-01-14",s,[50,20,10,8,5,4,2,1]),rec("mix","2025-01-15","2025-01-21",s,[40,20,10,8,5,4,2,1]),rec("other","2025-01-22","2025-01-28",{...s,work:"Remote"},[40,20,10,8,5,4,2,1])];
  p.workflow.channels=[{cohortId:"a",channel:"Direct outreach"},{cohortId:"b",channel:"Direct outreach"},{cohortId:"mix",channel:"Mixed channels"},{cohortId:"other",channel:"Referral"}];
  const r=channelResults(p,s);assert.equal(r.eligible,3);assert.equal(r.excludedContext,1);assert.equal(r.excludedAttribution,1);assert.equal(r.groups.length,1);assert.equal(r.groups[0].counts.outreach,150);assert.equal(r.groups[0].response,40/150);assert.equal(r.groups[0].small,false);assert.equal(channelResults(p,{...s,fallback:true}).groups.length,0);
});
test("meeting brief allows only approved register wording and explicitly selected salary range",()=>{
  const p=mk();p.workflow.actions=[action("a",{approved:"Approved discussion"}),action("b",{approved:"Cancelled wording",state:"Cancelled"})];
  const off=meetingBrief(p),on=meetingBrief(p,{kind:"Kickoff",includeRange:true,includeAgreed:true});
  for(const r of [off,on]){const txt=assessmentText(r);assert.doesNotMatch(txt,/PRIVATE|137,999|Cancelled wording/);assert.doesNotMatch(reportHtml(r),/PRIVATE|137,999/);assert.match(createProjectPdf(r,PDF).output(),/^%PDF/);}
  assert.doesNotMatch(assessmentText(off),/105,000|Approved discussion/);assert.match(assessmentText(on),/105,000/);assert.match(assessmentText(on),/Approved discussion/);
});
test("workflow schema survives v1 and encrypted restore, old backups migrate, duplication clears observations",async()=>{
  const p=mk(),s=await cohortSnapshot(p);p.cohorts=[rec("a","2025-01-01","2025-01-07",s,[100,20,10,8,5,4,2,1])];
  p.workflow.actions=[action("a")];p.workflow.channels=[{cohortId:"a",channel:"Referral"}];
  const store=createWorkspaceStore(null);store.add(p);const raw=store.backup();assert.deepEqual(parseBundle(raw).projects[0].workflow,p.workflow);
  const old=JSON.parse(raw);delete old.projects[0].workflow;assert.deepEqual(parseBundle(JSON.stringify(old)).projects[0].workflow,defaultWorkflow());assert.deepEqual(duplicateProject(p).workflow,defaultWorkflow());
  assert.throws(()=>sanitizeWorkflow({actions:[action("a"),action("a")]}),/Duplicate/);assert.deepEqual(sanitizeWorkflow(p.workflow,[]).channels,[]);
  const password="An independent strong sprint 6 passphrase";assert.deepEqual((await decryptWorkspace(await encryptWorkspace(raw,password),password)).projects[0].workflow,p.workflow);
});
