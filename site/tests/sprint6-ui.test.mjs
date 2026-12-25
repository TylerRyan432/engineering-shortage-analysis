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

test("Sprint 6 workflow operates end to end using existing project state and cohort records",async()=>{
  const p=normalizeParams({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000});
  workspace(app,p,{mode:"search"});button("Create first project").click();
  change("Project label","PRIVATE PROJECT");change("Engagement type","Direct hire","select");change("Work arrangement","On-site","select");change("Expected annual hiring target",137999);
  button("Open search portfolio").click();assert.match(app.textContent,/PRIVATE PROJECT/);button("Open action register").click();
  change("Register type","Client decision","select");change("Internal action title","PRIVATE ACTION");change("Agreed due date","2025-01-01");change("Internal working note","PRIVATE NOTE","textarea");change("Separate client-approved wording","Approved decision","textarea");button("Add register item").click();assert.match(app.textContent,/Register item saved/);assert.match(app.textContent,/Overdue/);
  button("Milestones").click();change("Internal action title","Milestone sample");change("Agreed due date","2025-01-10");change("Register status","Completed","select");change("Actual completion date","2025-01-12");button("Add register item").click();assert.match(app.textContent,/2 days late/);
  button("Search portfolio").click();assert.match(app.textContent,/PRIVATE PROJECT/);button("Prepare meeting").click();
  button("Copy meeting brief").click();await sleep(0);assert.doesNotMatch(copied.at(-1),/PRIVATE|137,999|Approved decision/);
  control("Include separately client-approved register items").checked=true;control("Include separately client-approved register items").fire("change");button("Copy meeting brief").click();await sleep(0);assert.match(copied.at(-1),/Approved decision/);assert.doesNotMatch(copied.at(-1),/PRIVATE|137,999/);
  button("Recruiting funnel").click();change("First outreach window starts","2025-01-01");change("First outreach window ends","2025-01-07");[100,30,20,15,8,4,3,2].forEach((v,i)=>change(FUNNEL[i][1],v));control("Closed cohort").checked=true;control("Closed cohort").fire("change");control("I confirm unique prospects").checked=true;button("Save new cohort").click();await waitText(/Cohort saved with frozen market assumptions/);
  button("Sourcing channels").click();await waitText(/Exact-context eligible cohorts/);change("Channel for 2025-01-01","Referral","select");assert.match(app.textContent,/Attribution saved/);assert.match(app.textContent,/Limited observations/);
  button("Enable on-device saving").click();const saved=JSON.parse([...local.values()][0]).projects[0];assert.equal(saved.workflow.actions.length,2);assert.equal(saved.workflow.channels.length,1);assert.equal(saved.workflow.channels[0].channel,"Referral");assert.equal(saved.cohorts.length,1);assert.doesNotMatch(location.hash,/PRIVATE|137999|lo=|hi=/);
});
