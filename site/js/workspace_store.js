// Versioned, bounded, opt-in on-device workspace. Project data never becomes URL params.
import { D } from "./data.js";
import { normalizeParams, SHARED_KEYS } from "./model.js";
import { FUNNEL, EMPLOYMENT, WORK, ACCOUNT_STATUS, PRIORITY, PACKAGE_FIELDS, ECON_FIELDS, optionalNumber,
  integerCount, isoDate, localToday, defaultPackages, defaultEconomics, validateCohortDraft } from "./workspace_calc.js";

import { defaultDecisionData,sanitizeDecisionData } from "./workspace_decisions.js";
import { defaultWorkflow,sanitizeWorkflow } from "./workspace_workflow.js";
import { defaultOps, sanitizeOps } from "./workspace_ops.js";
import { reportSettings, planSettings } from "./workspace_insights.js";

export const STORAGE_KEY="emi.consultant-workspace.v1";
export const VERSION=1;
export const MAX_PROJECTS=40, MAX_COHORTS=120, MAX_ACCOUNTS=150, MAX_BACKUP_BYTES=5000000;
const PROJECT_STATUS=["Active","On hold","Closed"];
export const INTAKE_TEXT_FIELDS=[
  ["mustHave","Essential day-one capabilities / qualifications"],["preferred","Preferred or trainable capabilities"],
  ["flex","Flexibility, restrictions and acceptable adjacent backgrounds"],["process","Interview and approval process"],
  ["pitch","Selling points and reason to move"]
];
const RELOCATION=["Unspecified","Available","Not available","Case by case"];
const NEED=["Unverified","Fit confirmed, need unverified","Hiring need confirmed by consultant","No current need"];
export { PROJECT_STATUS, RELOCATION, NEED };
const cleanText=(v,max=1600)=>typeof v==="string"?v.slice(0,max):"";
const cleanId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v)?v:"";
const own=(obj,key)=>Object.hasOwn(obj,key);
const enumV=(v,options,def=options[0])=>options.includes(v)?v:def;
const dateOrEmpty=v=>isoDate(v);
const asObject=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
const positive=v=>optionalNumber(v,{min:0.01,max:10000000});
const nullable=(v,min=0,max=10000000,integer=false)=>optionalNumber(v,{min,max,integer});
const bytes=s=>new TextEncoder().encode(s).length;
const assert=(v,msg)=>{if(!v)throw new Error(msg);};
export const newId=()=>globalThis.crypto?.randomUUID?.()||"id-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,14);

export function marketContext(raw={},strict=false) {
  raw=asObject(raw);
  const picked=Object.fromEntries(SHARED_KEYS.filter(k=>own(raw,k)).map(k=>[k,raw[k]]));
  const p=normalizeParams(picked);
  if(strict){
    assert(D.occByCode.has(raw.occ)&&D.areaById.has(raw.area),"Backup contains an unknown occupation or market.");
    for(const k of ["lvl","basis","title","cmp","ind","lo","hi","g"]){
      if(raw[k]==null||raw[k]==="")continue;
      assert(p[k]!=null&&String(p[k])===String(raw[k]),"Backup contains an invalid market value: "+k+".");
    }
  }
  return Object.fromEntries(SHARED_KEYS.filter(k=>p[k]!=null&&p[k]!==""&&(!["lo","hi"].includes(k)||p[k]>0)).map(k=>[k,p[k]]));
}
function defaultIntake(){
  return {employment:"Unspecified",work:"Unspecified",relocation:"Unspecified",openings:null,target:null,targetStart:"",
    ...Object.fromEntries(INTAKE_TEXT_FIELDS.map(([k])=>[k,""]))};
}
function sanitizeIntake(raw){
  raw=asObject(raw);
  assert(raw.target==null||raw.target===""||positive(raw.target)!=null,"Invalid private hiring target in backup.");
  assert(raw.openings==null||raw.openings===""||nullable(raw.openings,1,10000,true)!=null,"Invalid headcount in backup.");
  assert(!raw.targetStart||dateOrEmpty(raw.targetStart),"Invalid target start date in backup.");
  return {employment:enumV(raw.employment,EMPLOYMENT),work:enumV(raw.work,WORK),relocation:enumV(raw.relocation,RELOCATION),
    openings:nullable(raw.openings,1,10000,true),target:positive(raw.target),targetStart:dateOrEmpty(raw.targetStart),
    ...Object.fromEntries(INTAKE_TEXT_FIELDS.map(([k])=>[k,cleanText(raw[k])]))};
}
function sanitizePackage(raw,label){
  raw=asObject(raw);
  for(const [k,l,min,max] of PACKAGE_FIELDS)assert(raw[k]==null||raw[k]===""||nullable(raw[k],min,max)!=null,"Invalid package assumption: "+l);
  return {label:cleanText(raw.label,70).trim()||label,
    ...Object.fromEntries(PACKAGE_FIELDS.map(([k,_,min,max])=>[k,nullable(raw[k],min,max)]))};
}
function sanitizeEconomics(raw){
  raw=asObject(raw);
  for(const [k,l,min,max] of ECON_FIELDS)assert(raw[k]==null||raw[k]===""||nullable(raw[k],min,max)!=null,"Invalid contract model assumption: "+l);
  const defaults=defaultEconomics();
  return Object.fromEntries(ECON_FIELDS.map(([k,_,min,max])=>[k,own(raw,k)?nullable(raw[k],min,max):defaults[k]]));
}
function sanitizeSnapshot(raw) {
  raw=asObject(raw);
  assert(typeof raw.occ==="string"&&raw.occ.length>0&&raw.occ.length<30&&typeof raw.area==="string"&&raw.area.length>0&&raw.area.length<30,
    "A cohort is missing its historical market context.");
  assert(Number.isInteger(raw.year)&&raw.year>=1900&&raw.year<=2100,"A cohort is missing a valid wage reference year.");
  assert(["eci","published","manual"].includes(raw.basis)&&["any","entry","intermediate","senior","lead"].includes(raw.level),"A cohort has an invalid benchmark mode or level.");
  assert(typeof raw.fallback==="boolean"&&EMPLOYMENT.includes(raw.employment)&&WORK.includes(raw.work),"A cohort is missing an explicit fallback, work arrangement or engagement type.");
  assert(dateOrEmpty(raw.recorded),"A cohort is missing the date its market reference was recorded.");
  assert(["Entered target","Range midpoint proxy","Not entered"].includes(raw.targetBasis),"A cohort has an invalid target basis.");
  assert(raw.targetBasis==="Not entered"?raw.target==null:positive(raw.target)!=null,"A cohort has inconsistent target assumptions.");
  assert(raw.reference==null||positive(raw.reference)!=null,"A cohort has an invalid wage reference.");
  return {occ:raw.occ,area:raw.area,title:cleanText(raw.title,150),areaLabel:cleanText(raw.areaLabel,150),
    industry:cleanText(raw.industry,25),industryLabel:cleanText(raw.industryLabel,150),
    level:raw.level,basis:raw.basis,growth:nullable(raw.growth,-10,20),year:raw.year,
    employment:enumV(raw.employment,EMPLOYMENT),work:enumV(raw.work,WORK),fallback:raw.fallback===true,
    target:positive(raw.target),targetBasis:cleanText(raw.targetBasis,120),reference:positive(raw.reference),
    wageNote:cleanText(raw.wageNote,500),recorded:dateOrEmpty(raw.recorded)};
}

export function safeSourceUrl(value) {
  const raw=cleanText(value,500).trim();
  if(!raw)return "";
  try{
    const u=new URL(raw);
    return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";
  }catch{return "";}
}
export function newAccount(name,id=newId()){
  return {id,name:cleanText(name,150).trim(),priority:"Normal",status:"Research",need:"Unverified",
    contactRole:"",evidenceDate:"",sourceUrl:"",evidenceNote:"",nextAction:"",dueDate:"",filing:null};
}
function sanitizeFiling(raw) {
  if(!raw||typeof raw!=="object")return null;
  return {occ:cleanText(raw.occ,30),scope:cleanText(raw.scope,30),scopeLabel:cleanText(raw.scopeLabel,150),
    period:cleanText(raw.period,100),filings:integerCount(raw.filings),median:positive(raw.median),
    title:cleanText(raw.title,160),staffing:raw.staffing===true};
}
function sanitizeAccount(raw){
  raw=asObject(raw);
  const id=cleanId(raw.id),name=cleanText(raw.name,150).trim();
  assert(id&&name,"A saved employer is missing a name or valid identifier.");
  const ann={id,name,priority:enumV(raw.priority,PRIORITY,"Normal"),status:enumV(raw.status,ACCOUNT_STATUS),
    need:enumV(raw.need,NEED),contactRole:cleanText(raw.contactRole,100),evidenceDate:dateOrEmpty(raw.evidenceDate),
    sourceUrl:safeSourceUrl(raw.sourceUrl),evidenceNote:cleanText(raw.evidenceNote,1000),
    nextAction:cleanText(raw.nextAction,250),dueDate:dateOrEmpty(raw.dueDate),filing:sanitizeFiling(raw.filing)};
  // Do not persist an unsupported "confirmed" assertion without date and manual evidence.
  if(ann.need!=="Unverified"&&(!ann.evidenceDate||ann.evidenceDate>localToday()||!ann.evidenceNote.trim()))ann.need="Unverified";
  if(ann.status==="Verified fit"&&!["Fit confirmed, need unverified","Hiring need confirmed by consultant"].includes(ann.need))ann.status="Research";
  return ann;
}

export function createProject(market={},label="New search",id=newId()) {
  const today=localToday();
  return {id,label:cleanText(label,100).trim()||"New search",status:"Active",created:today,updated:today,
    market:marketContext(market),intake:defaultIntake(),cohorts:[],packages:defaultPackages(),economics:defaultEconomics(),accounts:[],clientReport:reportSettings(),activityPlan:planSettings(),ops:defaultOps(),workflow:defaultWorkflow(),decision:defaultDecisionData()};
}

export function duplicateProject(project,id=newId()) {
  const p=createProject(project.market,(project.label+" (copy)").slice(0,100),id);
  p.intake=structuredClone(project.intake);p.packages=structuredClone(project.packages);p.economics=structuredClone(project.economics);p.clientReport=reportSettings({...project.clientReport,preparedFor:"",includeTarget:false});p.activityPlan=planSettings(project.activityPlan);
  // Never clone observed candidates or employer pipeline activities: this prevents double-counting.
  return p;
}

function sanitizeProject(raw){
  raw=asObject(raw);
  const id=cleanId(raw.id);assert(id,"A project has an invalid identifier.");
  const project={id,label:cleanText(raw.label,100).trim()||"Untitled search",
    status:enumV(raw.status,PROJECT_STATUS),created:dateOrEmpty(raw.created)||localToday(),updated:dateOrEmpty(raw.updated)||localToday(),
    market:marketContext(raw.market,true),intake:sanitizeIntake(raw.intake),cohorts:[],packages:[],economics:sanitizeEconomics(raw.economics),accounts:[],clientReport:reportSettings(raw.clientReport),activityPlan:planSettings(raw.activityPlan),ops:sanitizeOps(raw.ops)};
  assert(Array.isArray(raw.cohorts)&&raw.cohorts.length<=MAX_COHORTS,"A project has too many or invalid recruiting cohorts.");
  assert(Array.isArray(raw.accounts)&&raw.accounts.length<=MAX_ACCOUNTS,"A project has too many or invalid employer accounts.");
  assert(Array.isArray(raw.packages)&&raw.packages.length===3,"A project must contain exactly three package scenarios.");
  const cohortIds=new Set(),accountIds=new Set();
  for(const item of raw.cohorts){
    const c=asObject(item),cid=cleanId(c.id);
    assert(cid&&!cohortIds.has(cid),"Duplicate or invalid cohort identifier.");
    const snapshot=sanitizeSnapshot(c.snapshot);
    const validation=validateCohortDraft(c,project.cohorts,{employment:snapshot.employment});
    assert(validation.errors.length===0,"Invalid cohort in "+project.label+": "+validation.errors[0]);
    cohortIds.add(cid);project.cohorts.push({id:cid,...validation.cohort,snapshot});
  }
  project.packages=raw.packages.map((p,i)=>sanitizePackage(p,defaultPackages()[i].label));
  for(const item of raw.accounts){
    const a=sanitizeAccount(item);
    assert(!accountIds.has(a.id),"Duplicate employer account identifier.");
    accountIds.add(a.id);project.accounts.push(a);
  }
  project.workflow=sanitizeWorkflow(raw.workflow,project.cohorts);
  project.decision=sanitizeDecisionData(raw.decision);
  return project;
}

export function emptyBundle(){return {version:VERSION,activeId:null,projects:[]};}
export function serializeBundle(bundle) {
  const raw=JSON.stringify({version:VERSION,activeId:bundle.activeId,projects:bundle.projects});
  assert(bytes(raw)<=MAX_BACKUP_BYTES,"Workspace exceeds the backup size limit; remove unused projects or export smaller sets.");
  return raw;
}
export function parseBundle(raw){
  assert(typeof raw==="string"&&bytes(raw)<=MAX_BACKUP_BYTES,"Backup is too large or not a text file.");
  let data;
  try{data=JSON.parse(raw);}catch{throw new Error("This is not a valid JSON workspace backup.");}
  assert(data&&data.version===VERSION&&Array.isArray(data.projects),"Unsupported workspace backup format or version.");
  assert(data.projects.length<=MAX_PROJECTS,"Backup exceeds the project limit.");
  const projects=data.projects.map(sanitizeProject);
  const ids=new Set(projects.map(p=>p.id));assert(ids.size===projects.length,"Duplicate project identifiers in backup.");
  const activeId=ids.has(data.activeId)?data.activeId:projects[0]?.id??null;
  return {version:VERSION,projects,activeId};
}

// A store can be instantiated with mocked storage for regression tests. Saving is
// explicitly enabled by the user, or resumed only when a valid prior saved copy exists.
export function createWorkspaceStore(storage) {
  if(storage===undefined){try{storage=globalThis.localStorage;}catch{storage=null;}}
  let state=emptyBundle(),dirty=false,enabled=false,warning="",blocked=false,original=null;
  if(storage){
    try{
      original=storage.getItem(STORAGE_KEY);
      if(original!=null){
        try{state=parseBundle(original);enabled=true;original=null;}
        catch(e){blocked=true;warning="Saved workspace could not be read. The original saved copy was not changed. Export it or explicitly forget it before saving again. "+e.message;}
      }
    }catch{warning="Browser storage is unavailable. Projects remain in this tab until reloaded; export a backup before leaving.";}
  }
  function save(){
    if(!enabled){dirty=state.projects.length>0;return false;}
    try{storage.setItem(STORAGE_KEY,serializeBundle(state));warning="";dirty=false;return true;}
    catch{dirty=true;warning="Browser save failed. Changes are in tab memory; the earlier browser copy may be stale. Export a backup now.";return false;}
  }
  const store={
    get state(){return state;},get enabled(){return enabled;},get warning(){return warning;},get blocked(){return blocked;},get original(){return original;},
    get unsaved(){return dirty;},
    get active(){return state.projects.find(p=>p.id===state.activeId)||null;},
    save,
    enable(){
      if(blocked){warning="Forget or export the unreadable stored copy before enabling browser saving.";return false;}
      if(!storage){warning="Browser storage unavailable. Export a backup to retain this workspace.";return false;}
      enabled=true;return save();
    },
    disable(){
      // Explicitly removes the browser copy, not the in-memory workspace.
      enabled=false;
      try{storage?.removeItem(STORAGE_KEY);warning="";blocked=false;original=null;return true;}
      catch{warning="Could not remove the old saved browser copy. Future changes are not being saved; clear this website's browser storage manually.";return false;}
    },
    add(p){
      assert(state.projects.length<MAX_PROJECTS,"Project limit reached. Remove an unused project or back it up first.");
      assert(!state.projects.some(x=>x.id===p.id),"Duplicate project ID.");
      state.projects.push(p);state.activeId=p.id;save();return p;
    },
    activate(id){if(state.projects.some(p=>p.id===id)){state.activeId=id;save();}},
    touch(project){project.updated=localToday();save();},
    remove(id){state.projects=state.projects.filter(p=>p.id!==id);if(state.activeId===id)state.activeId=state.projects[0]?.id??null;save();},
    replace(bundle){assert(bundle?.version===VERSION,"Unsupported workspace version.");const checked=parseBundle(serializeBundle(bundle));state=checked;save();dirty=false;},
    clear(){state=emptyBundle();save();},
    backup(){return serializeBundle(state);},
    markBackedUp(){dirty=false;}
  };
  return store;
}
