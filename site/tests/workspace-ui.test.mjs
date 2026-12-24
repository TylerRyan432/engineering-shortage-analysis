// DOM-contract smoke harness: executes the real page and event handlers in Node.
// It checks wiring/state/privacy, not CSS, browser behavior or visual rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { D, init } from "../js/data.js";
import { strategy } from "../js/pages_strategy.js";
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
test("consultant workspace connects all seven workflows, storage, private handoffs and backups",async()=>{
  const p=normalizeParams({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000});
  workspace(app,p);
  button("Create first project").click();
  assert.match(app.textContent,/Client intake/);
  change("Project label","Private Test Search");
  change("Expected annual hiring target",125000);
  change("Engagement type","Direct hire","select");
  change("Work arrangement","On-site","select");
  assert.match(app.textContent,/Private Test Search/);
  assert.equal(local.size,0);
  button("Copy intake discussion summary").click();await sleep(0);
  assert.match(copied.at(-1),/125,000/);
  assert.doesNotMatch(location.hash,/Private Test Search|125000/);
  button("Recruiting funnel").click();
  [100,30,20,15,8,4,3,2].forEach((v,i)=>change(FUNNEL[i][1],v));
  change("Reported accepted annual base median",128000);
  change("Number of accepted salaries observed",3);
  control("Closed cohort").checked=true;control("Closed cohort").fire("change");
  control("I confirm unique prospects").checked=true;
  button("Save new cohort").click();
  await waitText(/Cohort saved with frozen market assumptions/);
  assert.match(app.textContent,/Reported accepted base median \$128,000/);
  button("Historical calibration").click();await waitText(/Eligible closed cohorts/);
  assert.match(app.textContent,/30.0%|30%/);
  assert.doesNotMatch(app.textContent,/No eligible historical comparisons/);
  button("Total rewards").click();
  change("Annual base salary",120000,"input",0);
  change("Annual base salary",130000,"input",1);
  change("Target annual bonus",10,"input",1);
  assert.match(app.textContent,/\$143,000/);
  button("Copy package comparison").click();await sleep(0);
  assert.match(copied.at(-1),/143,000/);
  button("Contract economics").click();
  button("Use entered project salary").click();
  change("Direct-hire recurring employer load",20);
  change("One-time placement fee",25);
  change("Contract hourly pay rate",50);
  change("Contract hourly bill rate",80);
  change("Contract employer load",20);
  assert.match(app.textContent,/\$181,250/);
  assert.match(app.textContent,/\$166,400/);
  button("Copy client cost comparison").click();await sleep(0);
  assert.match(copied.at(-1),/181,250/);assert.doesNotMatch(copied.at(-1),/gross margin|contribution|\$50/);
  button("Employer pipeline").click();
  change("Add company manually","Example engineering company");
  button("Save account").click();
  assert.match(app.textContent,/Research account: Example engineering company/);
  change("Consultant-verified need","Hiring need confirmed by consultant","select");
  assert.match(app.textContent,/Add a dated manual evidence note/);
  change("Research / evidence date","2025-01-01");
  change("Manual evidence note","Internal authorized research","textarea");
  change("Consultant-verified need","Hiring need confirmed by consultant","select");
  assert.match(app.textContent,/Manual verification updated/);
  await waitText(/Existing bundled DOL aggregate filings/);
  const leads=app.querySelectorAll("button").filter(b=>b.textContent==="Save lead");
  assert.ok(leads.length);leads[0].click();
  assert.match(app.textContent,/unverified research lead/);
  button("Enable on-device saving").click();
  assert.equal(local.size,1);
  const saved=[...local.values()][0];const bundle=JSON.parse(saved);
  assert.equal(bundle.projects.length,1);
  assert.equal(bundle.projects[0].cohorts.length,1);
  assert.equal(bundle.projects[0].accounts.length,2);
  button("Duplicate assumptions").click();
  let duplicate=JSON.parse([...local.values()][0]);
  assert.equal(duplicate.projects.length,2);assert.equal(duplicate.projects[1].cohorts.length,0);assert.equal(duplicate.projects[1].accounts.length,0);
  const file=app.querySelectorAll("input").find(n=>n.getAttribute("type")==="file");
  assert.ok(file);file.files=[{size:saved.length,text:async()=>saved}];file.fire("change");
  await waitText(/Backup imported/);assert.equal(JSON.parse([...local.values()][0]).projects.length,1);
  button("Turn off saving and remove browser copy").click();assert.equal(local.size,0);
  change("Expected annual hiring target",137000);
  button("Open strategy with intake and pay range").click();assert.match(location.hash,/^#\/strategy/);
  assert.doesNotMatch(location.hash,/137000|Private Test Search|Example engineering/);
  app.replaceChildren();strategy(app,readHash(location.hash).params);
  await waitText(/\$137,000/);
  assert.doesNotMatch(app.textContent,/Example engineering company/);
  button("Save search as new workspace project").click();
  assert.match(location.hash,/^#\/workspace/);assert.doesNotMatch(location.hash,/105000|140000|137000|Private Test Search/);
  app.replaceChildren();workspace(app,readHash(location.hash).params);
  assert.match(app.textContent,/Strategy saved as a new project/);
  assert.equal(Number(control("Expected annual hiring target").value),137000);
  assert.equal(local.size,0);
  assert.doesNotMatch(app.textContent,/\[object Object\]/);
});
