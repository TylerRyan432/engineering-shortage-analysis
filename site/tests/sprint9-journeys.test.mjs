// Sprint 9 consultant workflow acceptance: simulated requisitions, real application logic and bundled data.
// It checks wiring/state/privacy, not CSS, browser behavior or visual rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { D, init } from "../js/data.js";
import { h } from "../js/ui.js";
import { decisionPack } from "../js/workspace_decisions.js";
import { createProject } from "../js/workspace_store.js";
import { STORAGE_KEY,parseBundle } from "../js/workspace_store.js";
import { model } from "../js/model.js";
import { payAt } from "../js/math.js";
import { referencePercentile } from "../js/strategy.js";
import { normalizeParams, readHash } from "../js/model.js";

class MiniNode {
  constructor(tag="#text",text=""){this.tagName=tag.toUpperCase();this.text=text;this.childNodes=[];this.parentNode=null;this.attrs={};this.dataset={};this.style={};this.className="";this.value="";this.checked=false;this.listeners={};}
  get children(){return this.childNodes.filter(n=>n.tagName!=="#TEXT");}
  get isConnected(){return this===document.body||Boolean(this.parentNode?.isConnected);}
  get textContent(){return this.text+this.childNodes.map(n=>n.textContent).join("");}
  set textContent(s){this.replaceChildren();this.text=String(s);}
  get innerHTML(){return this.html||"";}
  set innerHTML(s){this.replaceChildren();this.html=String(s);}
  get classList(){return {add:x=>{if(!this.className.split(" ").includes(x))this.className+=" "+x;},remove:x=>{this.className=this.className.split(" ").filter(v=>v!==x).join(" ");},toggle:(x,yes)=>{yes?this.classList.add(x):this.classList.remove(x);}};}
  setAttribute(k,v){this.attrs[k]=String(v);if(k==="value")this.value=String(v);if(k==="class")this.className=String(v);if(k.startsWith("data-"))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  removeAttribute(k){delete this.attrs[k];}
  append(...items){for(let item of items){if(!(item instanceof MiniNode))item=new MiniNode("#text",String(item));if(item.parentNode)item.remove();item.parentNode=this;this.childNodes.push(item);}}
  replaceChildren(...items){this.childNodes.forEach(n=>n.parentNode=null);this.childNodes=[];this.text="";this.append(...items);}
  remove(){if(this.parentNode){this.parentNode.childNodes=this.parentNode.childNodes.filter(n=>n!==this);this.parentNode=null;}}
  addEventListener(event,callback){(this.listeners[event]??=[]).push(callback);}
  fire(event){for(const callback of this.listeners[event]||[])callback({currentTarget:this,target:this,preventDefault(){}});}
  click(){this.fire("click");}
  focus(){document.activeElement=this;}
  scrollIntoView(){}
  showModal(){if(this.tagName!=="DIALOG")throw new Error("Not a dialog");this.open=true;}
  close(){this.open=false;this.fire("close");}
  matches(selector){
    if(selector.startsWith("."))return this.className.split(" ").includes(selector.slice(1));
    const attr=selector.match(/^\[([^=\]]+)(?:="([^"]+)")?\]$/);
    if(attr)return Object.hasOwn(this.attrs,attr[1])&&(attr[2]==null||this.attrs[attr[1]]===attr[2]);
    return this.tagName===selector.toUpperCase();
  }
  querySelectorAll(selector){const parts=selector.split(",").map(s=>s.trim());const out=[];const walk=node=>{for(const child of node.children){if(parts.some(s=>child.matches(s)))out.push(child);walk(child);}};walk(this);return out;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
globalThis.Node=MiniNode;
globalThis.document={body:new MiniNode("body"),createElement:tag=>new MiniNode(tag),createTextNode:t=>new MiniNode("#text",String(t)),querySelectorAll:s=>document.body.querySelectorAll(s),querySelector:s=>document.body.querySelector(s)};
const copied=[];
Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard:{writeText:async t=>copied.push(t)}}});
const events={};
globalThis.window={innerWidth:1280,scrollTo(){},prompt(){},confirm(){return true;},addEventListener(name,fn){events[name]=fn;}};
globalThis.location={hash:"",href:"http://localhost:8000/"};
globalThis.history={replaceState(_a,_b,hash){location.hash=hash;location.href="http://localhost:8000/"+hash;}};
const local=new Map();globalThis.localStorage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)};
const session=new Map();globalThis.sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v)};
globalThis.fetch=async path=>{try{const json=JSON.parse(await readFile(new URL("../"+path,import.meta.url),"utf8"));return {ok:true,json:async()=>json};}catch{return {ok:false};}};
await init();
const app=h("main",{id:"app"}), nav=h("nav"), skip=h("a",{class:"skip",href:"#app"},"Skip to content");
document.body.append(skip,nav,app);
const modes=["market","search","business"],modeLinks=modes.map(id=>h("a",{"data-nav":id,"data-mode-nav":id},id)),modeGroups=["market","search"].map(id=>h("div",{"data-mode-tools":id},id));
nav.append(...modeLinks,...modeGroups);
document.getElementById=id=>id==="app"?app:null;
const go=hash=>{history.replaceState(null,"",hash);events.hashchange();};


function button(label){const match=app.querySelectorAll("button").find(b=>b.textContent.trim()===label);assert.ok(match,"Missing button: "+label);return match;}
function input(label){const l=app.querySelectorAll("label").find(l=>l.textContent.startsWith(label));assert.ok(l,"Missing label: "+label);const i=l.querySelector("input");assert.ok(i,"Missing input: "+label);return i;}

function control(label,tag="input",i=0){
  const l=app.querySelectorAll("label").filter(l=>l.textContent.startsWith(label))[i];
  assert.ok(l,"Missing label: "+label);const c=l.querySelector(tag);assert.ok(c,"Missing control: "+label);return c;
}
function change(label,value,tag="input",i=0){const c=control(label,tag,i);c.value=String(value);c.fire("change");return c;}
function check(label,on=true){const c=control(label);c.checked=on;c.fire("change");}
function rowButton(needle,label){const row=app.querySelectorAll("tr").find(r=>r.textContent.includes(needle)&&r.querySelectorAll("button").some(b=>b.textContent===label));assert.ok(row,"Missing row: "+needle+" / "+label);return row.querySelectorAll("button").find(b=>b.textContent===label);}
function selectedOption(label){const c=control(label,"select");return c.querySelectorAll("option").find(o=>o.getAttribute("selected")!==null)?.getAttribute("value")||c.value;}
const privatePattern=/FIXTURE PRIVATE|112,345|137,999|112345|137999/;
async function beginBenchmark(occ,area,lo,hi,target,level="senior"){
  go("#/price?occ="+occ+"&area="+area+"&lo="+lo+"&hi="+hi+"&lvl="+level+"&basis=published");
  await waitText(/Start search project from benchmark/);
  change("Expected hiring salary",target);
  await waitText(/expected hiring salary/);
  assert.doesNotMatch(location.hash,/target=|112345|137999/);
  button("Start search project from benchmark").click();const next=location.hash;assert.match(next,/#\/search/);assert.doesNotMatch(next,/lo=|hi=|target=|112345|137999/);
  go(next);assert.match(app.textContent,/Benchmark saved as a new project/);
  assert.equal(String(control("Proposed annual base from").value),String(lo));
  assert.equal(String(control("Proposed annual base to").value),String(hi));
  assert.equal(String(control("Expected annual hiring target").value),String(target));
  return selectedOption("Current project");
}
async function waitText(regex){for(let i=0;i<100;i++){if(regex.test(app.textContent))return;await sleep(20);}assert.match(app.textContent,regex);}


test("Three consultant journeys: civil requisition -> aerospace compensation meeting -> employer research follow-up",async()=>{
  // Each organization, project, note, and hiring scenario below is synthetic test data.
  location.hash="#/market?occ=17-2051&area=40900&basis=published";
  await import("../js/app.js");await waitText(/Selected market context/);
  go("#/price?occ=17-2051&area=40900&lo=95000&hi=115000&lvl=senior&basis=published");
  await waitText(/Start search project from benchmark/);
  const before=location.hash;window.confirm=()=>false;button("Start search project from benchmark").click();assert.equal(location.hash,before);window.confirm=()=>true;
  const civil=await beginBenchmark("17-2051","40900",95000,115000,112345);
  change("Project label","FIXTURE PRIVATE Civil PE requisition");
  change("Engagement type","Direct hire","select");change("Work arrangement","Hybrid","select");change("Open positions",2);
  change("Essential day-one capabilities","FIXTURE PRIVATE California PE and civil infrastructure design","textarea");
  change("Preferred or trainable capabilities","Trainable project management software","textarea");
  assert.match(app.textContent,/Questions to confirm/);assert.match(app.textContent,/Interview & approval process/);
  assert.match(app.textContent,/Internal copy/);
  button("Review feasibility from intake").click();await waitText(/Open review items/);
  const cm=await model({occ:"17-2051",area:"40900",lvl:"senior",basis:"published"});
  const civilReference=payAt(referencePercentile("senior"),cm.row,cm.factor);
  const gap=Math.round(civilReference-115000).toLocaleString("en-US");
  assert.match(app.textContent,new RegExp(gap.replaceAll(",","[,]")));
  assert.match(app.textContent,/below the selected modeled reference/);
  assert.match(app.textContent,/not a numerical feasibility score/);
  button("Review client intake").click();button("Prepare client meeting from intake").click();change("Meeting type","Kickoff","select");
  button("Present meeting brief").click();let modal=document.querySelector("dialog");
  assert.match(modal.textContent,/Kickoff/);assert.doesNotMatch(modal.textContent,privatePattern);modal.querySelector("button").click();
  button("Action register").click();
  change("Internal action title","FIXTURE PRIVATE confirm PE requirement");change("Agreed due date","2025-01-01");change("Separate client-approved wording","Confirm licensing requirements","textarea");button("Add register item").click();
  change("Internal action title","FIXTURE PRIVATE confirm interview process");change("Agreed due date","2025-01-02");button("Add register item").click();
  button("Open search portfolio").click();
  const priority=app.querySelectorAll(".ws-focus-item").find(n=>n.textContent.includes("confirm PE requirement"));priority.querySelector("button").click();
  assert.match(app.textContent,/Edit action or milestone/);assert.equal(String(control("Internal action title").value),"FIXTURE PRIVATE confirm PE requirement");
  change("Register status","Completed","select");change("Actual completion date","2025-01-03");button("Save register changes").click();button("Return to search portfolio").click();
  assert.doesNotMatch(app.querySelector(".ws-focus-list").textContent,/confirm PE requirement/);assert.match(app.querySelector(".ws-focus-list").textContent,/confirm interview process/);

  // Different real occupation/geography, independently evaluated using bundled May 2025 wage evidence.
  const aero=await beginBenchmark("17-2011","31080",105000,140000,137999,"intermediate");
  assert.notEqual(aero,civil);
  change("Project label","FIXTURE PRIVATE Aerospace client");change("Engagement type","Direct hire","select");change("Work arrangement","On-site","select");
  change("Essential day-one capabilities","FIXTURE PRIVATE specific design credentials","textarea");
  button("Compare salary ceilings from intake").click();await waitText(/Senior shortfall/);
  change("Test annual salary ceiling",120000);change("Illustrative salary increment",10000);
  await waitText(/\$140,000 ceiling/);
  button("Prepare decision pack with this comparison").click();
  assert.equal(control("Salary ceiling comparison").checked,true);
  assert.equal(String(control("Packet test annual ceiling").value),"120000");assert.equal(String(control("Packet comparison increment").value),"10000");
  check("Market executive assessment");check("Meeting agenda");button("Build decision pack preview").click();await waitText(/Preview prepared/);
  button("Copy decision pack").click();await sleep(0);
  const report=copied.at(-1);assert.match(report,/CLIENT SEARCH DECISION PACK/);assert.match(report,/\$120,000 ceiling/);assert.match(report,/\$140,000 ceiling/);assert.match(report,/BLS May 2025/);assert.doesNotMatch(report,privatePattern);
  const am=await model({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published"});
  const senior=payAt(referencePercentile("senior"),am.row,am.factor);
  assert.match(report,new RegExp(Math.round(senior-120000).toLocaleString("en-US").replaceAll(",","[,]")));
  button("Present decision pack").click();modal=document.querySelector("dialog");assert.match(modal.textContent,/\$120,000 ceiling/);assert.doesNotMatch(modal.textContent,privatePattern);modal.querySelector("button").click();
  button("Archive reviewed packet").click();assert.match(app.textContent,/Reviewed packet archived/);
  // Changing packet assumptions invalidates current preview. Archived output stays frozen.
  change("Packet test annual ceiling",150000);button("Present decision pack").click();assert.match(app.textContent,/Prepare a report preview first/);
  button("View archived packet").click();button("Copy decision pack").click();await sleep(0);assert.equal(copied.at(-1),report);
  button("Client intake").click();assert.equal(String(control("Proposed annual base to").value),"140000");assert.equal(String(control("Expected annual hiring target").value),"137999");

  // Cross-project business workflow with fictional employers. No real hiring signals or buying intent.
  go("#/business?occ=17-2011&area=31080");
  button("Employer pipeline").click();change("Add company manually","Fixture Employer A (fictional)");button("Save account").click();change("Follow-up due","2025-01-01");change("Next action","Verify engineering function");
  change("Add company manually","Fixture Employer B (fictional)");button("Save account").click();change("Follow-up due","2025-01-02");change("Next action","Review research source");
  button("Opportunity intelligence").click();assert.equal(selectedOption("Saved employer account"),"");
  button("Record research signal").click();assert.match(app.textContent,/Select a saved employer account first/);
  button("Employer pipeline").click();rowButton("Fixture Employer B","Edit account").click();
  button("Record research signal for this account").click();
  const employer=control("Saved employer account","select").querySelectorAll("option").find(o=>o.getAttribute("selected")!==null);assert.match(employer.textContent,/Employer B/);
  change("Event headline / description","Synthetic example of a facility expansion");change("Authorized source name / document","FICTIONAL TEST SOURCE — not real");change("Evidence summary","Fictional evidence to exercise validation","textarea");
  change("Follow-up date","2025-01-03");change("Research stage","Reviewed source","select");
  button("Record research signal").click();assert.match(app.textContent,/Confirm you reviewed the source first/);
  check("I reviewed the named authorized source");button("Record research signal").click();assert.match(app.textContent,/Signal saved as research evidence, not a verified hiring opportunity/);
  button("Return to business agenda").click();assert.match(app.textContent,/Consultant-reviewed source; hiring need unverified/);
  // Activate civil project deliberately, while viewing all-project agenda.
  change("Current project",civil,"select");assert.match(app.textContent,/Combined business development agenda/);
  rowButton("Fixture Employer B","Review account pipeline").click();assert.equal(selectedOption("Current project"),aero);assert.match(app.textContent,/Research account: Fixture Employer B/);assert.equal(String(control("Next action").value),"Review research source");
  button("Return to business agenda").click();rowButton("Synthetic example of a facility expansion","Review opportunity watchlist").click();
  assert.match(app.textContent,/Edit research signal/);assert.equal(String(control("Event headline / description").value),"Synthetic example of a facility expansion");
  change("Next research action","Check source date");button("Save research signal").click();assert.match(app.textContent,/Signal saved/);
  button("Return to business agenda").click();assert.match(app.textContent,/Check source date/);
  assert.equal(local.get(STORAGE_KEY),undefined);
  assert.doesNotMatch(location.hash,/FIXTURE|Fixture|112345|137999|lo=|hi=|recordId=|accountId=|projectId=/);
  button("Enable on-device saving").click();const saved=parseBundle(local.get(STORAGE_KEY));assert.equal(saved.projects.length,2);
  const a=saved.projects.find(p=>p.id===aero);assert.equal(a.accounts.length,2);assert.equal(a.ops.signals.length,1);assert.equal(a.ops.signals[0].accountId,a.accounts[1].id);assert.equal(a.decision.packs.length,1);
  assert.equal(saved.projects.find(p=>p.id===civil).workflow.actions.filter(x=>x.state==="Completed").length,1);
});

test("New packet section is opt-in and preserves contract and missing-local-data limitations",async()=>{
  const p=createProject({occ:"17-2011",area:"31080",basis:"published",lo:105000,hi:140000},"Test","fixture-contract");
  p.intake.employment="W-2 contract";p.intake.target=137999;
  const baseline=await decisionPack(p,["meeting"]);assert.doesNotMatch(JSON.stringify(baseline),/Salary ceiling comparison/);
  await assert.rejects(decisionPack(p,["sensitivity"]),/explicit salary ceiling/);
  const comparison=await decisionPack(p,["sensitivity"],{sensitivityInputs:{ceiling:120000,step:10000}});
  assert.match(JSON.stringify(comparison),/Not assessed/);assert.match(JSON.stringify(comparison),/contract engagements suppress/);assert.doesNotMatch(JSON.stringify(comparison),/137999|137,999/);
  assert.equal(p.market.hi,140000);
  await assert.rejects(decisionPack(p,["sensitivity"],{sensitivityInputs:{ceiling:0,step:10000}}),/positive ceiling/);
  const rows=(await model(p.market)).rows,missing=D.areas.find(a=>a.id!=="99"&&!rows.has(a.id));
  assert.ok(missing,"Fixture needs a metro without an aerospace wage row");
  p.market.area=missing.id;p.intake.employment="Direct hire";
  const fallback=await decisionPack(p,["sensitivity"],{sensitivityInputs:{ceiling:120000,step:10000}});
  assert.match(JSON.stringify(fallback),/national fallback/);assert.match(JSON.stringify(fallback),/Not assessed/);
});
