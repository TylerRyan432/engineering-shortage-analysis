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

test("Sprint 7 tools recalculate, persist, archive and never automatically include private project information",async()=>{
  const p=normalizeParams({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000});
  workspace(app,p,{mode:"search"});button("Create first project").click();change("Project label","PRIVATE PROJECT");change("Engagement type","Direct hire","select");change("Work arrangement","On-site","select");change("Expected annual hiring target",137999);
  const filter=control("Find project tool");filter.value="salary sensitivity";filter.fire("input");assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Historical calibration"));button("Salary sensitivity").click();
  await waitText(/Senior shortfall/);change("Test annual salary ceiling",120000);change("Illustrative salary increment",10000);await waitText(/\$150,000|\$140,000/);
  button("Copy salary comparison").click();await sleep(0);assert.match(copied.at(-1),/SALARY SENSITIVITY ANALYSIS/);assert.doesNotMatch(copied.at(-1),/PRIVATE|137,999/);
  button("Sourcing market shortlist").click();change("Alternate sourcing market","99","select");button("Add sourcing market").click();await waitText(/Comparison market saved/);await waitText(/Source and limitations/);
  button("Copy sourcing comparison").click();await sleep(0);assert.match(copied.at(-1),/United States/);
  button("Vacancy cost scenario").click();
  change("Openings affected",2);change("Current annual base per opening",100000);change("Alternate annual base",110000);change("Hypothetical working days avoided",30);change("Estimated net vacancy cost",500);change("Comparison horizon",12);change("Incremental employer cost",20);change("Additional one-time cost",1000);
  assert.match(app.textContent,/\$26,000/);button("Save vacancy scenario").click();assert.match(app.textContent,/Scenario assumptions saved/);
  button("Benchmark archive").click();await waitText(/Published median/);button("Capture current benchmark").click();assert.match(app.textContent,/Benchmark basis and values captured/);button("Capture current benchmark").click();assert.match(app.textContent,/Identical benchmark already captured/);
  button("Open client decision pack").click();control("Market executive assessment").checked=true;control("Market executive assessment").fire("change");control("Selected sourcing markets").checked=true;control("Selected sourcing markets").fire("change");control("Saved hypothetical vacancy").checked=true;control("Saved hypothetical vacancy").fire("change");
  button("Build decision pack preview").click();await waitText(/Preview prepared/);button("Copy decision pack").click();await sleep(0);assert.match(copied.at(-1),/CLIENT SEARCH DECISION PACK/);assert.match(copied.at(-1),/26,000/);assert.doesNotMatch(copied.at(-1),/PRIVATE|137,999/);
  button("Archive reviewed packet").click();assert.match(app.textContent,/Reviewed packet archived/);button("View archived packet").click();assert.match(app.textContent,/Archived copy loaded/);
  button("Enable on-device saving").click();const saved=JSON.parse([...local.values()][0]).projects[0];
  assert.deepEqual(saved.decision.markets,["99"]);assert.equal(saved.decision.vacancy.values.alternate,110000);assert.equal(saved.decision.benchmarks.length,1);assert.equal(saved.decision.packs.length,1);assert.doesNotMatch(location.hash,/PRIVATE|137999|lo=|hi=/);
  app.replaceChildren();workspace(app,p,{mode:"business"});button("Employer pipeline").click();change("Add company manually","Example employer");button("Save account").click();change("Follow-up due","2025-01-01");button("Open business agenda").click();assert.match(app.textContent,/Example employer/);assert.match(app.textContent,/Overdue/);button("Review account pipeline").click();assert.match(app.textContent,/Employer business development pipeline/);
});
