// DOM-contract smoke harness: executes the real page and event handlers in Node.
// It checks wiring/state/privacy, not CSS, browser behavior or visual rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { D, init } from "../js/data.js";
import { VAULT_KEY } from "../js/workspace_vault.js";
import { qualityPanel } from "../js/data_quality.js";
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

test("Sprint 4 workflow connects branded client preview, pooled goals, follow-up queue and encrypted restore",async()=>{
  const p=normalizeParams({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000});
  workspace(app,p);button("Create first project").click();
  change("Project label","PRIVATE PROJECT");
  change("Expected annual hiring target",137999);
  change("Engagement type","Direct hire","select");
  change("Work arrangement","On-site","select");
  change("Essential day-one","PRIVATE REQUIREMENTS","textarea");
  button("Open executive brief").click();await waitText(/Benchmark and limitations/);
  change("Report brand","Approved company");await waitText(/Approved company/);
  change("Prepared for","Example customer");await waitText(/Prepared for Example customer/);
  button("Copy executive summary").click();await sleep(0);
  assert.match(copied.at(-1),/Example customer/);assert.doesNotMatch(copied.at(-1),/PRIVATE PROJECT|PRIVATE REQUIREMENTS|137,999/);
  const include=control("Explicitly include expected annual hiring target");include.checked=true;include.fire("change");
  await waitText(/\$137,999/);button("Copy executive summary").click();await sleep(0);assert.match(copied.at(-1),/137,999/);
  button("Recruiting funnel").click();
  const saveCohort=async(start,end,stats)=>{
    change("First outreach window starts",start);change("First outreach window ends",end);
    stats.forEach((v,i)=>change(FUNNEL[i][1],v));
    control("Closed cohort").checked=true;control("Closed cohort").fire("change");
    control("I confirm unique prospects").checked=true;
    button("Save new cohort").click();await waitText(/Cohort saved with frozen market assumptions/);
  };
  await saveCohort("2025-01-01","2025-01-31",[100,30,20,15,8,4,3,2]);
  await saveCohort("2025-02-01","2025-02-28",[100,30,20,15,8,4,3,2]);
  button("Performance & goals").click();await waitText(/Recruiting activity target/);
  change("Desired future outcomes",4);assert.match(app.textContent,/Illustrative unique contacts200/);
  button("Employer pipeline").click();change("Add company manually","PRIVATE EMPLOYER");
  button("Save account").click();change("Next action","Review engineering team");change("Follow-up due","2025-01-01");
  button("Review follow-up queue").click();assert.match(app.textContent,/PRIVATE EMPLOYER/);assert.match(app.textContent,/Overdue/);
  button("Open pipeline").click();assert.match(app.textContent,/Employer business development pipeline/);
  change("Vault passphrase","an independent strong test passphrase");
  button("Save encrypted snapshot on this device").click();await waitText(/Encrypted snapshot saved/);
  assert.equal(local.size,1);const saved=local.get(VAULT_KEY);assert.ok(saved);assert.doesNotMatch(saved,/PRIVATE PROJECT|PRIVATE EMPLOYER|137999/);
  button("Delete all workspace projects").click();assert.match(app.textContent,/Create your first search project/);
  change("Vault passphrase","an independent strong test passphrase");
  button("Unlock saved encrypted snapshot").click();await waitText(/Encrypted workspace restored into tab memory/);
  assert.match(app.textContent,/PRIVATE PROJECT/);assert.equal(Number(control("Expected annual hiring target").value),137999);
  assert.equal(local.size,1);assert.equal(local.get(VAULT_KEY),saved);
  button("Business development").click();assert.match(app.textContent,/PRIVATE EMPLOYER/);
  button("Remove saved encrypted snapshot").click();await waitText(/Encrypted browser snapshot removed/);assert.equal(local.size,0);
  app.replaceChildren();app.append(qualityPanel());await waitText(/Bundled audit: passed/);
  assert.match(app.textContent,/Supported occupations/);assert.match(app.textContent,/Verify installed data checksums/);
  assert.doesNotMatch(app.textContent,/\[object Object\]/);
});
