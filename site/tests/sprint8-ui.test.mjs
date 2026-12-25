// DOM-contract smoke harness: executes the real page and event handlers in Node.
// It checks wiring/state/privacy, not CSS, browser behavior or visual rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { D, init } from "../js/data.js";
import { h } from "../js/ui.js";
import { duePriorities,suggestedStep } from "../js/workspace_focus.js";
import { createProject } from "../js/workspace_store.js";
import { scopeOf } from "../js/workspace_ops.js";
import { openClientPresentation } from "../js/workspace_presentation.js";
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
async function waitText(regex){for(let i=0;i<100;i++){if(regex.test(app.textContent))return;await sleep(20);}assert.match(app.textContent,regex);}

test("Real app entry point dispatches all three modes and the legacy workspace, retains context and keeps private data out of navigation",async()=>{
  location.hash="#/market?occ=17-2011&area=31080&basis=published";
  await import("../js/app.js");
  await waitText(/Selected market context/);
  assert.match(app.textContent,/Aerospace engineers/);
  assert.match(app.textContent,/Los Angeles/);
  assert.equal(modeLinks[0].getAttribute("aria-current"),"page");
  assert.equal(modeGroups[0].hidden,false);
  assert.equal(modeGroups[1].hidden,true);
  assert.match(app.querySelectorAll("a").find(a=>a.textContent.includes("Price a role")).getAttribute("href"),/occ=17-2011/);
  go("#/search?occ=17-2011&area=31080&basis=published");
  button("Create first project").click();
  change("Project label","PRIVATE PROJECT");change("Expected annual hiring target",137999);
  assert.equal(modeLinks[1].getAttribute("aria-current"),"page");
  assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Employer pipeline"));
  change("Tool group","Client deliverables","select");
  button("Client meeting brief");assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Historical calibration"));
  control("Find project tool").value="decision pack";control("Find project tool").fire("input");
  button("Client decision pack");assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Client meeting brief"));
  button("Client decision pack").click();
  button("Present decision pack").click();assert.match(app.textContent,/Prepare a report preview first/);assert.equal(document.querySelector("dialog"),null);
  button("Action register").click();change("Internal action title","PRIVATE ACTION");change("Agreed due date","2025-01-01");change("Internal working note","PRIVATE NOTE","textarea");change("Separate client-approved wording","Approved action","textarea");button("Add register item").click();
  button("Open search portfolio").click();assert.match(app.textContent,/Today’s priorities/);assert.match(app.textContent,/PRIVATE ACTION/);button("View action register").click();assert.match(app.textContent,/Search actions and client decisions/);
  button("Client meeting brief").click();
  let present=button("Present meeting brief");present.focus();present.click();
  let dialog=document.querySelector("dialog");assert.ok(dialog?.open);assert.doesNotMatch(dialog.textContent,/PRIVATE|137,999|Approved action/);
  assert.match(dialog.textContent,/Source and limitations/);
  dialog.querySelector("button").click();assert.equal(document.querySelector("dialog"),null);assert.equal(document.activeElement,present);
  const include=control("Include separately client-approved register items");include.checked=true;include.fire("change");present.click();
  dialog=document.querySelector("dialog");assert.match(dialog.textContent,/Approved action/);assert.doesNotMatch(dialog.textContent,/PRIVATE|137,999/);
  go("#/business?occ=17-2011&area=31080");assert.equal(document.querySelector("dialog"),null);
  assert.match(app.textContent,/Business agenda/);button("Employer pipeline");assert.ok(!app.querySelectorAll("button").some(b=>b.textContent==="Client intake"));
  go("#/search?occ=17-2011&area=31080");assert.match(app.textContent,/Today’s priorities/);
  skip.click();assert.match(location.hash,/#\/search/);assert.equal(document.activeElement,app);
  go("#/workspace?occ=17-2011&area=31080");button("Employer pipeline");button("Client intake");button("Historical calibration");
  assert.doesNotMatch(location.hash,/PRIVATE|137999|lo=|hi=/);
  go("#/");await waitText(/Plan engineering searches/);
  const role=control("Job title"),metro=control("Location");
  role.value="Civil engineers";role.fire("input");app.querySelectorAll('[role="option"]').find(n=>n.textContent==="Civil engineers").fire("mousedown");
  metro.value="Los Angeles";metro.fire("input");app.querySelectorAll('[role="option"]').find(n=>n.textContent.includes("Los Angeles")).fire("mousedown");
  const href=app.querySelectorAll("a").find(a=>a.textContent==="Open Market Intelligence").href;
  assert.match(href,/occ=17-2051/);assert.match(href,/area=31080/);
  go(href);assert.match(app.textContent,/Civil engineers/);
});

test("Priority rules use only dated open active-project items and descriptive existing evidence",()=>{
  const a=createProject({occ:"17-2011",area:"31080",lo:100000,hi:140000},"A","a"), b=createProject(a.market,"B","b");
  b.status="On hold";
  const row=(id,title,due,state="Open")=>({id,title,due,state});
  a.workflow.actions=[row("1","Late","2026-12-23"),row("2","Today","2026-12-24","Waiting"),row("3","Done","2026-12-22","Completed"),row("4","Undated",""),row("5","Tomorrow","2026-12-25")];
  b.workflow.actions=[row("6","Inactive","2026-12-01")];
  assert.deepEqual(duePriorities([a,b],"2026-12-24").map(x=>x.id),["1","2"]);
  assert.equal(suggestedStep(a).tab,"intake");assert.equal(suggestedStep(b).tab,"portfolio");
  Object.assign(a.intake,{employment:"Direct hire",work:"On-site",openings:1,target:120000,mustHave:"X",preferred:"X",process:"X",targetStart:"2027-01-15",pitch:"X"});
  assert.equal(suggestedStep(a).tab,"funnel");a.cohorts=[{}];assert.equal(suggestedStep(a).tab,"weekly");
  a.ops.weekly=[{scope:scopeOf(a)}];assert.equal(suggestedStep(a).tab,"meeting");
  a.market.area="99";assert.equal(suggestedStep(a).tab,"intake");
});

test("Presentation uses a frozen report projection; unsupported browsers have an export fallback",()=>{
  const status=h("p"),a={title:"Role",brand:"Brand",location:"Market",asOf:"2026-12-24",headline:"Analysis",assessment:"Evidence",rows:[["Label","Original"]],decisions:[],notes:["Source"],basis:"Federal snapshot",privateNotes:"PRIVATE EXTRA"};
  assert.equal(openClientPresentation(a,status),true);
  a.rows[0][1]="Changed";const d=document.querySelector("dialog");
  assert.match(d.textContent,/Original/);assert.doesNotMatch(d.textContent,/Changed|PRIVATE EXTRA/);d.close();
  const old=MiniNode.prototype.showModal;delete MiniNode.prototype.showModal;
  try{assert.equal(openClientPresentation(a,status),false);assert.match(status.textContent,/standalone HTML or PDF/);assert.equal(document.querySelector("dialog"),null);}
  finally{MiniNode.prototype.showModal=old;}
});
