// DOM-contract smoke harness: executes the real page and event handlers in Node.
// It checks wiring/state/privacy, not CSS, browser behavior or visual rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { D, init } from "../js/data.js";
import { VAULT_KEY } from "../js/workspace_vault.js";
import { home,marketHub } from "../js/pages_core.js";
import { workspace } from "../js/pages_workspace.js";
import { FUNNEL } from "../js/workspace_calc.js";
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
globalThis.window={innerWidth:1280,scrollTo(){},prompt(){},confirm(){return true;}};
globalThis.location={hash:"",href:"http://localhost:8000/"};
globalThis.history={replaceState(_a,_b,hash){location.hash=hash;location.href="http://localhost:8000/"+hash;}};
const local=new Map();globalThis.localStorage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)};
const session=new Map();globalThis.sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v)};
globalThis.fetch=async path=>{try{const json=JSON.parse(await readFile(new URL("../"+path,import.meta.url),"utf8"));return {ok:true,json:async()=>json};}catch{return {ok:false};}};
await init();
const app=document.createElement("main");document.body.append(app);

function button(label){const match=app.querySelectorAll("button").find(b=>b.textContent.trim()===label);assert.ok(match,"Missing button: "+label);return match;}
function input(label){const l=app.querySelectorAll("label").find(l=>l.textContent.startsWith(label));assert.ok(l,"Missing label: "+label);const i=l.querySelector("input");assert.ok(i,"Missing input: "+label);return i;}

function control(label,tag="input",i=0){
  const l=app.querySelectorAll("label").filter(l=>l.textContent.startsWith(label))[i];
  assert.ok(l,"Missing label: "+label);const c=l.querySelector(tag);assert.ok(c,"Missing control: "+label);return c;
}
function change(label,value,tag="input",i=0){const c=control(label,tag,i);c.value=String(value);c.fire("change");return c;}
async function waitText(regex){for(let i=0;i<100;i++){if(regex.test(app.textContent))return;await sleep(20);}assert.match(app.textContent,regex);}

test("Sprint 5 all seven workflows are wired, modes share one workspace and original controls remain accessible",async()=>{
  const p=normalizeParams({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000});
  home(app);assert.match(app.textContent,/Market Intelligence/);assert.match(app.textContent,/Search Management/);assert.match(app.textContent,/Business Development/);app.replaceChildren();
  marketHub(app,p);assert.match(app.textContent,/Price a role/);assert.match(app.textContent,/Check an offer/);assert.match(app.textContent,/Compare locations/);assert.match(app.textContent,/Client report/);app.replaceChildren();
  workspace(app,p,{mode:"search"});button("Create first project").click();
  change("Project label","PRIVATE PROJECT");change("Expected annual hiring target",137999);change("Engagement type","Direct hire","select");change("Work arrangement","On-site","select");change("Essential day-one","PRIVATE INTAKE","textarea");
  assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Employer pipeline"));
  button("Search feasibility").click();await waitText(/Open review items/);
  button("Copy feasibility discussion").click();await sleep(0);assert.doesNotMatch(copied.at(-1),/PRIVATE|137,999/);
  button("Open trade-off simulator").click();await waitText(/Change in shortfall/);
  change("Alternate hiring market","99","select");change("Alternate experience scope","senior","select");change("Alternate annual base from",120000);change("Alternate annual base to",160000);
  await waitText(/Save alternative as new project/);button("Copy alternate comparison").click();await sleep(0);assert.match(copied.at(-1),/Illustrative hiring trade-offs/);
  const current=control("Current project","select");const original=current.querySelectorAll("option")[0].value;
  const adjacent=input("Consider job-related transferable skills");adjacent.checked=true;adjacent.fire("change");await waitText(/Save alternative as new project/);
  button("Save alternative as new project").click();assert.match(app.textContent,/PRIVATE PROJECT \(alternate\)/);assert.equal(control("Expected annual hiring target").value,"");change("Current project",original,"select");assert.equal(Number(control("Expected annual hiring target").value),137999);
  button("Recruiting funnel").click();change("First outreach window starts","2025-01-01");change("First outreach window ends","2025-01-07");
  [100,30,20,15,8,4,3,2].forEach((v,i)=>change(FUNNEL[i][1],v));control("Closed cohort").checked=true;control("Closed cohort").fire("change");control("I confirm unique prospects").checked=true;
  button("Save new cohort").click();await waitText(/Cohort saved with frozen market assumptions/);
  button("Weekly client report").click();change("Reporting window start","2025-01-01");change("Reporting window end","2025-01-07");change("Client-approved progress note","Approved progress","textarea");
  button("Save weekly snapshot").click();assert.match(app.textContent,/Saved as-of snapshot/);button("Copy weekly update").click();await sleep(0);assert.match(copied.at(-1),/Approved progress/);assert.match(copied.at(-1),/100 \(across 1 cohorts\)/);assert.doesNotMatch(copied.at(-1),/PRIVATE|137,999/);
  button("Search bottlenecks").click();await waitText(/Eligible project cohorts/);assert.match(app.textContent,/Limited comparison/);
  button("Offer intelligence").click();change("Offer decision status","Declined","select");change("Actual offered pay",120000);change("Stated expected pay",140000);change("Voluntarily disclosed decline reason","Compensation","select");button("Record offer observation").click();assert.match(app.textContent,/Offer observation saved/);assert.match(app.textContent,/\$120,000/);
  button("Edit offer").click();change("Offer decision status","Accepted","select");button("Save offer correction").click();assert.match(app.textContent,/Acceptance among decided100/);
  button("Candidate shortlist").click();change("New job-related criterion","CAD experience");button("Add job-related criterion").click();button("Add anonymous candidate").click();change("Job-related evidence — CAD experience","APPROVED EVIDENCE","textarea");change("Finding — CAD experience","Confirmed","select");
  button("Copy shortlist").click();await sleep(0);assert.doesNotMatch(copied.at(-1),/APPROVED EVIDENCE/);
  control("Mark this specific evidence note").checked=true;control("Mark this specific evidence note").fire("change");control("Include individually approved evidence notes").checked=true;control("Include individually approved evidence notes").fire("change");
  button("Copy shortlist").click();await sleep(0);assert.match(copied.at(-1),/APPROVED EVIDENCE/);change("Job-related evidence — CAD experience","NEW PRIVATE EVIDENCE","textarea");button("Copy shortlist").click();await sleep(0);assert.doesNotMatch(copied.at(-1),/APPROVED EVIDENCE|NEW PRIVATE EVIDENCE/);
  app.replaceChildren();workspace(app,p,{mode:"business"});assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Client intake"));button("Employer pipeline").click();change("Add company manually","Example employer");button("Save account").click();change("Follow-up due","2025-01-01");
  button("Opportunity intelligence").click();change("Event headline / description","Example announcement");change("Authorized source name / document","Example source");change("Public source URL","https://example.com/report");change("Evidence summary","Example evidence","textarea");control("I reviewed the named authorized source").checked=true;control("I reviewed the named authorized source").fire("change");change("Research stage","Reviewed source","select");change("Follow-up date","2025-01-01");button("Record research signal").click();assert.match(app.textContent,/Signal saved as research evidence/);assert.match(app.textContent,/Example announcement/);assert.match(app.textContent,/Overdue/);
  const query=control("Search employer, event, source");query.value="nonexistent";query.fire("input");assert.match(app.textContent,/No matching business events/);query.value="";query.fire("input");assert.match(app.textContent,/Example announcement/);
  button("Review follow-up queue").click();assert.match(app.textContent,/Example employer/);
  app.replaceChildren();workspace(app,p);for(const name of ["Client intake","Recruiting funnel","Historical calibration","Total rewards","Contract economics","Employer pipeline","Executive brief","Performance & goals","Business development","Search feasibility","Hiring trade-offs","Search bottlenecks","Offer intelligence","Candidate shortlist","Weekly client report","Opportunity intelligence"])button(name);
  button("Weekly client report").click();button("View snapshot").click();assert.match(app.textContent,/Approved progress/);
  button("Enable on-device saving").click();assert.equal(local.size,1);
  const saved=JSON.parse([...local.values()][0]);assert.equal(saved.projects.length,2);const savedOriginal=saved.projects.find(x=>x.id===original);
  assert.equal(savedOriginal.ops.offers.length,1);assert.equal(savedOriginal.ops.offers[0].status,"Accepted");assert.equal(savedOriginal.ops.weekly.length,1);assert.equal(savedOriginal.ops.candidates[0].number,1);assert.equal(savedOriginal.ops.signals[0].title,"Example announcement");assert.equal(savedOriginal.cohorts.length,1);
  assert.doesNotMatch(location.hash,/PRIVATE|137999|lo=|hi=/);assert.doesNotMatch(app.textContent,/\[object Object\]/);
});
