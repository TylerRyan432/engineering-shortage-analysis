import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const root=new URL("../",import.meta.url);
globalThis.fetch=async u=>{const p=new URL(String(u),root),ok=fs.existsSync(p);return {ok,status:ok?200:404,json:async()=>JSON.parse(fs.readFileSync(p)),text:async()=>fs.readFileSync(p,"utf8")};};
const {init}=await import("../js/data.js");
const {createProject,createWorkspaceStore}=await import("../js/workspace_store.js");
const {clientAssessment,assessmentText}=await import("../js/workspace_insights.js");
const {reportHtml,createProjectPdf}=await import("../js/workspace_report.js");
const {encryptWorkspace}=await import("../js/workspace_vault.js");
await init();

const project=(target,includeTarget=false)=>{
  const p=createProject({occ:"17-2011",area:"31080",lvl:"senior",lo:105000,hi:200000},"INTERNAL-LABEL","p1");
  p.intake.target=target;p.intake.employment="Direct hire";p.clientReport.includeTarget=includeTarget;return p;
};

test("a hidden hiring target leaves no trace in the client brief",async()=>{
  const outside=assessmentText(await clientAssessment(project(104000)));
  const inside=assessmentText(await clientAssessment(project(150000)));
  assert.equal(outside,inside);
  assert.doesNotMatch(outside,/outreach|outside|104,000|Expected (annual|hiring)|INTERNAL-LABEL/i);
});
test("a shared target below the reference is stated plainly",async()=>{
  const a=await clientAssessment(project(104000,true));
  assert.equal(a.headline,"Expected hiring salary is below the reference");
  assert.match(a.assessment,/below that reference/);
});
test("the brief shows the market middle half, a wide range's low end, and cites its source",async()=>{
  const a=await clientAssessment(project(null));
  assert.ok(a.rows.some(([k])=>k.startsWith("Market middle half")));
  assert.match(a.assessment,/lower end is \$[\d,]+ below/);
  assert.doesNotMatch(a.decisions.join(" "),/Ask the hiring manager/);
  for(const text of [assessmentText(a),reportHtml(a)])assert.match(text,/BLS OEWS May \d{4}.*bls\.gov\/oes/);
});
test("new encrypted snapshots reject repetitive passphrases",async()=>{
  const raw=JSON.stringify({version:1,activeId:null,projects:[]});
  for(const weak of ["aaaaaaaaaaaaaa","abababababababab","passpasspasspass"])
    await assert.rejects(encryptWorkspace(raw,weak),/repetitive/);
  await encryptWorkspace(raw,"copper violin harbor ninety");
});
test("tab-only projects count as unsaved until backed up or saved",()=>{
  const s=createWorkspaceStore(null);assert.equal(s.unsaved,false);
  s.add(createProject({},"x","a"));assert.equal(s.unsaved,true);
  s.markBackedUp();assert.equal(s.unsaved,false);
  s.touch(s.active);assert.equal(s.unsaved,true);
});
test("the client brief PDF for a full assessment fits on one letter page",async()=>{
  const {createRequire}=await import("node:module");
  const {jsPDF}=createRequire(import.meta.url)("../vendor/jspdf.umd.min.js");
  const d=createProjectPdf(await clientAssessment(project(null)),jsPDF);
  assert.equal(d.getNumberOfPages(),1);
});
