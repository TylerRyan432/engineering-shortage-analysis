// DOM-contract smoke harness: executes the real page and event handlers in Node.
// It checks wiring/state/privacy, not CSS, browser behavior or visual rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { D, init } from "../js/data.js";
import { strategy } from "../js/pages_strategy.js";
import { report } from "../js/pages_report.js";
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
globalThis.window={innerWidth:1280,scrollTo(){},prompt(){}};
globalThis.location={hash:"",href:"http://localhost:8000/"};
globalThis.history={replaceState(_a,_b,hash){location.hash=hash;location.href="http://localhost:8000/"+hash;}};
const session=new Map();globalThis.sessionStorage={getItem:k=>session.get(k)||null,setItem:(k,v)=>session.set(k,v)};
globalThis.fetch=async path=>{try{const json=JSON.parse(await readFile(new URL("../"+path,import.meta.url),"utf8"));return {ok:true,json:async()=>json};}catch{return {ok:false};}};
await init();
const app=document.createElement("main");document.body.append(app);

function button(label){const match=app.querySelectorAll("button").find(b=>b.textContent.trim()===label);assert.ok(match,"Missing button: "+label);return match;}
function input(label){const l=app.querySelectorAll("label").find(l=>l.textContent.startsWith(label));assert.ok(l,"Missing label: "+label);const i=l.querySelector("input");assert.ok(i,"Missing input: "+label);return i;}
async function ready(){
  for(let i=0;i<100;i++){const r=app.querySelector(".results");if(r?.getAttribute("aria-busy")==="false"){assert.doesNotMatch(r.textContent,/Something went wrong loading this view|\[object Object\]/);return;}await sleep(25);}
  throw new Error("Results did not render");
}

test("new strategy page renders and connects intake, target edits, scenarios, clipboard and PDF handoff",async()=>{
  const p=normalizeParams({occ:"17-2011",area:"31080",lvl:"intermediate",basis:"published",lo:105000,hi:140000});
  strategy(app,p);await ready();
  assert.match(app.textContent,/Build a search strategy/);
  assert.match(app.textContent,/\$122,500/);
  assert.match(app.textContent,/Where to source/);
  assert.match(app.textContent,/Employer research leads/);
  const jd=app.querySelector("textarea");jd.value="Private test description. Aerospace engineer\nRequired qualifications:\n5+ years of experience\nSolidWorks required";jd.fire("input");
  button("Analyze description").click();await ready();
  assert.match(app.textContent,/Review suggested occupations/);assert.match(app.textContent,/Years of experience/);
  assert.match(app.textContent,/solidworks · Required/);
  const toolTerm=app.querySelectorAll("label").find(l=>l.textContent.trim()==="solidworks");
  assert.ok(toolTerm);const check=toolTerm.querySelector("input");check.checked=true;check.fire("change");
  button("Copy Boolean query").click();await sleep(0);
  assert.match(copied.at(-1),/solidworks/);
  const target=input("Expected hiring salary");
  target.value="150000";target.fire("change");await ready();
  assert.match(app.textContent,/outside the proposed pay band/);
  assert.doesNotMatch(location.hash,/150000|Private test description|solidworks/);
  button("Save current scenario").click();
  assert.match(app.textContent,/Scenario 1/);
  target.value="125000";target.fire("change");await ready();
  assert.match(app.textContent,/Scenario 1/);
  assert.match(app.textContent,/\$125,000/);
  button("Copy discussion brief").click();await sleep(0);
  assert.match(copied.at(-1),/\$125,000/);assert.doesNotMatch(copied.at(-1),/Private test description|SolidWorks/);
  button("Open report with sourcing strategy").click();
  assert.match(location.hash,/^#\/report/);assert.doesNotMatch(location.hash,/125000|Private test description/);
  const reportParams=readHash(location.hash).params;app.replaceChildren();report(app,reportParams);await ready();
  assert.match(app.textContent,/Sourcing strategy included/);
  assert.match(app.textContent,/Comparison base salary: \$125,000/);
  button("Remove sourcing strategy").click();await ready();
  assert.doesNotMatch(app.textContent,/Sourcing strategy included/);
  app.replaceChildren();strategy(app,p);await ready();
  assert.match(app.querySelector("textarea").value,/Private test description/);
  button("Clear private strategy workspace").click();await ready();
  assert.equal(app.querySelector("textarea").value,"");assert.doesNotMatch(app.textContent,/Scenario 1/);
});
