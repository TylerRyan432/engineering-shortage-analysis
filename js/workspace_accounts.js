// User-curated business-development research pipeline; no verified-job/intent inference.
import { D, employers, area as areaOf, occ as occOf } from "./data.js";
import { filterEmployers, normalizeText } from "./strategy.js";
import { newAccount, newId, MAX_ACCOUNTS, safeSourceUrl, NEED } from "./workspace_store.js";
import { ACCOUNT_STATUS, PRIORITY, localToday, isoDate, fmtMoney } from "./workspace_calc.js";
import { h,field,table,cell,btn,statusLine,selectControl,textControl,numberControl,dateControl,numText,
  downloadCsv,copy,section,metric } from "./workspace_ui.js";

export function addResearchAccount(project,name,{filing=null,id=newId()}={}){
  const label=String(name??"").trim().slice(0,150);
  if(!label||!normalizeText(label))return {ok:false,message:"Enter an employer name."};
  const found=project.accounts.find(a=>normalizeText(a.name)===normalizeText(label));
  if(found)return {ok:false,existing:found,message:"Employer already saved to this project. Existing notes and evidence were preserved."};
  if(project.accounts.length>=MAX_ACCOUNTS)return {ok:false,message:"Employer account limit reached. Back up and remove unused leads."};
  const a=newAccount(label,id);
  if(filing)a.filing={...filing};
  project.accounts.push(a);
  return {ok:true,account:a,message:"Employer saved as an unverified research lead."};
}
export function evidenceReady(a,today=localToday()){
  return Boolean(isoDate(a.evidenceDate)&&a.evidenceDate<=today&&a.evidenceNote?.trim());
}
export function updateNeed(a,need){
  if(!NEED.includes(need))return {ok:false,message:"Unknown verification status."};
  if(need!=="Unverified"&&!evidenceReady(a))return {ok:false,message:"Add a dated manual evidence note before marking a fit, hiring need or absence of need as confirmed."};
  a.need=need;
  if(a.status==="Verified fit"&&!["Fit confirmed, need unverified","Hiring need confirmed by consultant"].includes(need))a.status="Research";
  return {ok:true};
}
export function sortAccounts(accounts){
  const rank={High:0,Normal:1,Low:2};
  return accounts.slice().sort((a,b)=>Number(a.status==="Not pursuing")-Number(b.status==="Not pursuing")||
    rank[a.priority]-rank[b.priority]||(a.dueDate||"9999-12-31").localeCompare(b.dueDate||"9999-12-31")||a.name.localeCompare(b.name));
}
export function accountCsv(project){
  return [["Employer","Manual priority","Stage","Consultant verification","Target contact role","Evidence date","Evidence URL","Manual evidence note","Next action","Due date","Filing occupation","Filing scope","Filing period","Filings","Median filed wage","Common filed title","Staffing flag","Source caution"],
    ...sortAccounts(project.accounts).map(a=>[a.name,a.priority,a.status,a.need,a.contactRole,a.evidenceDate,a.sourceUrl,a.evidenceNote,a.nextAction,a.dueDate,
      a.filing?.occ,a.filing?.scopeLabel,a.filing?.period,a.filing?.filings,a.filing?.median,a.filing?.title,
      a.filing?a.filing.staffing?"Likely staffing":"Not flagged":null,
      a.filing?"Aggregate DOL visa wage filings, not verified openings or hiring intent.":"Consultant-entered account; not independently verified."])];
}
function accountText(a,p){
  return ["ACCOUNT RESEARCH — INTERNAL",a.name,"Search: "+p.label,
    "Priority: "+a.priority+" | Stage: "+a.status+" | Consultant verification: "+a.need,
    ...(a.filing?["Filing evidence: "+a.filing.filings+" aggregate records for "+(occOf(a.filing.occ)?.name||a.filing.occ)+" in "+a.filing.scopeLabel+" ("+a.filing.period+"). Median filed wage: "+fmtMoney(a.filing.median)+". Not a current job posting or indication of intent."]:["Manually added lead; no filing evidence attached."]),
    "Manual evidence: "+(a.evidenceNote||"Not verified")+" | Date: "+(a.evidenceDate||"Not recorded"),
    "Source: "+(a.sourceUrl||"Not provided"),
    "Target business role: "+(a.contactRole||"Research role responsible for engineering hiring"),
    "Next step: "+(a.nextAction||"Verify team, actual business need, hiring authority, and appropriate outreach channel."),
    "Due: "+(a.dueDate||"Not set"),
    "Manual priorities and notes are not verified business intent, permission to contact, or a prediction of revenue."
  ].join("\n");
}

export function accountsPanel(p,ctx,{recordId=null}={}){
  const root=h("div",{class:"ws-panels"}),status=statusLine(),savedRegion=h("div"),editor=h("div",{class:"ws-record-editor",tabindex:"-1"}),filingRegion=h("div");
  let active=recordId&&p.accounts.some(a=>a.id===recordId)?recordId:null;
  if(recordId)status.textContent=active?"Opened the selected account for review.":"That account is no longer present in this project. Review the pipeline.";
  const manualName=h("input",{type:"text",maxlength:150,placeholder:"Employer / organization",autocomplete:"off"});
  function touch(msg=""){ctx.touch(p);if(msg)status.textContent=msg;}
  const focusEditor=()=>{editor.focus?.({preventScroll:true});editor.scrollIntoView?.({block:"start"});};
  function drawEditor(){
    editor.replaceChildren();
    const a=p.accounts.find(x=>x.id===active);if(!a)return;
    const stage=selectControl(ACCOUNT_STATUS,a.status,v=>{
      if(v==="Verified fit"&&!["Fit confirmed, need unverified","Hiring need confirmed by consultant"].includes(a.need)){
        status.textContent="Confirm fit with a dated manual evidence note first.";stage.value=a.status;return;
      }
      a.status=v;touch();drawSaved();
    });
    const needSelect=selectControl(NEED,a.need,v=>{
      const r=updateNeed(a,v);
      if(!r.ok){status.textContent=r.message;needSelect.value=a.need;return;}
      stage.value=a.status;touch("Manual verification updated; not independently verified.");drawSaved();
    });
    function recheck(){
      if(!evidenceReady(a)&&a.need!=="Unverified"){
        updateNeed(a,"Unverified");needSelect.value="Unverified";stage.value=a.status;status.textContent="Verification reset because the dated evidence note was removed.";
      }
      touch();drawSaved();
    }
    const inputDate=dateControl(a.evidenceDate,v=>{
      if(v&&(!isoDate(v)||v>localToday())){status.textContent="Evidence date must be a valid date no later than today.";inputDate.value=a.evidenceDate;return;}
      a.evidenceDate=v;recheck();
    });
    const linkBox=h("span");
    const drawLink=()=>linkBox.replaceChildren(...(a.sourceUrl?[h("a",{class:"btn ghost small",href:a.sourceUrl,target:"_blank",rel:"noopener noreferrer"},"Open recorded source")]:[]));
    const source=textControl(a.sourceUrl,v=>{
      const url=safeSourceUrl(v);
      if(v.trim()&&!url){status.textContent="Enter an HTTP or HTTPS source URL without embedded credentials, or leave it blank.";source.value=a.sourceUrl;return;}
      a.sourceUrl=url;touch();drawSaved();drawLink();
    },{max:500,type:"url",placeholder:"https://… (optional; no credential-bearing URLs)"});
    const evidence=textControl(a.evidenceNote,v=>{a.evidenceNote=v;recheck();},{max:1000,multiline:true,placeholder:"What did you verify? Use a date and authorized source; no personal data."});
    drawLink();
    editor.append(section("Research account: "+a.name,"Keep this internal. A filing record is a lead, not a current hiring signal. Manual confirmation requires a dated evidence note; the website does not verify your source.",
      a.filing?h("div",{class:"callout"},"Saved DOL aggregate: "+numText(a.filing.filings)+" filings · "+a.filing.scopeLabel+" · "+a.filing.period+" · median filed wage "+fmtMoney(a.filing.median)+"."):null,
      h("div",{class:"fields"},
        field("Manual priority",selectControl(PRIORITY,a.priority,v=>{a.priority=v;touch();drawSaved();})),
        field("Pipeline stage",stage),field("Consultant-verified need",needSelect,{cls:"span-2"}),
        field("Research / evidence date",inputDate),field("Authorized source URL (optional)",source,{cls:"span-2"}),
        field("Manual evidence note",evidence,{cls:"span-4"}),
        field("Business role to research (not a person's details)",textControl(a.contactRole,v=>{a.contactRole=v;touch();},{max:100,placeholder:"e.g. Engineering hiring manager"}),{cls:"span-2"}),
        field("Next action",textControl(a.nextAction,v=>{a.nextAction=v;touch();drawSaved();},{max:250}),{cls:"span-2"}),
        field("Follow-up due",dateControl(a.dueDate,v=>{a.dueDate=v;touch();drawSaved();}))
      ),
      h("div",{class:"btn-row ws-actions"},linkBox,
        btn("Copy internal account brief",()=>copy(accountText(a,p),status)),btn("Record research signal for this account",()=>ctx.openProject(p.id,"opportunities",{accountId:a.id})),btn("Return to business agenda",()=>ctx.openProject(p.id,"businessagenda")),btn("Close account editor",()=>{active=null;drawEditor();}))));
  }
  function drawSaved(){
    const rows=sortAccounts(p.accounts),due=rows.filter(a=>a.status!=="Not pursuing"&&a.dueDate&&a.dueDate<=localToday()).length;
    savedRegion.replaceChildren(h("div",{class:"ws-metrics"},metric("Saved accounts",String(rows.length)),metric("Due actions",String(due),"Follow-up date ≤ today"),
      metric("Confirmed need",String(rows.filter(a=>a.need==="Hiring need confirmed by consultant").length),"User-confirmed, not external intent")),
      rows.length?table(["Employer / evidence","Priority","Stage","Verification","Next action","Due","Actions"],rows.map(a=>[
        h("div",{},h("strong",{},a.name),h("div",{class:"note"},a.filing?"DOL filings · "+a.filing.scopeLabel:"Manually added"),a.evidenceDate?h("div",{class:"note"},"Evidence "+a.evidenceDate):null),
        a.priority,a.status,a.need,a.nextAction||"Not set",a.dueDate||"—",
        h("div",{class:"btn-row"},btn("Edit account",()=>{active=a.id;drawEditor();focusEditor();}),btn("Remove account",()=>{if(window.confirm("Remove this employer and its saved research notes?")){p.accounts=p.accounts.filter(x=>x.id!==a.id);if(active===a.id)active=null;touch("Account removed.");drawSaved();drawEditor();}}))
      ])):h("p",{class:"muted"},"No accounts saved. Add a manually researched organization or save a disclosed wage-filing lead below."));
  }
  function add(name,filing){
    const r=addResearchAccount(p,name,{filing});status.textContent=r.message;
    if(r.ok){active=r.account.id;touch();drawSaved();drawEditor();manualName.value="";focusEditor();}
    else if(r.existing){active=r.existing.id;drawEditor();focusEditor();}
    return r.ok;
  }
  const savedCard=section("Employer business development pipeline","Research organizations relevant to your engineering searches. Priorities, stage and hiring-need confirmation are your own observations; no inferred buying intent or fabricated openings.",
    h("div",{class:"ws-inline"},field("Add company manually",manualName),btn("Save account",()=>add(manualName.value,null),"btn")),
    savedRegion,h("div",{class:"btn-row ws-actions"},btn("Export saved account pipeline (internal CSV)",()=>downloadCsv("employer-research-pipeline.csv",accountCsv(p)))),status);
  root.append(recordId?editor:savedCard,recordId?savedCard:editor,section("Find research leads in the existing DOL data","Loading the bundled filing snapshot…",filingRegion));
  drawSaved();drawEditor();
  (async()=>{
    const req={...p.market};
    let e;
    try{e=await employers(req.occ);}catch{e={available:false,period:D.meta.lca_period,rows:[]};}
    if(!root.isConnected||!ctx.isActive(p.id))return;
    let scope=req.area==="99"?"99":req.area,query="",min=1,include=false,expanded=false;
    const results=h("div",{class:"ws-filing-results","aria-live":"polite"});
    const qs=h("input",{type:"search",placeholder:"Employer or filed title",autocomplete:"off",oninput:event=>{query=event.currentTarget.value;drawFilings();}});
    const scopeSelect=selectControl(req.area==="99"?[["99","National filings"]]:[[req.area,(areaOf(req.area)?.short||req.area)+" filings"],["99","National filings"]],scope,v=>{scope=v;expanded=false;drawFilings();});
    const minControl=numberControl(min,v=>{min=v??1;expanded=false;drawFilings();},{min:1,max:1000000,integer:true,notify:m=>status.textContent=m});
    const staff=h("input",{type:"checkbox",onchange:x=>{include=x.currentTarget.checked;expanded=false;drawFilings();}});
    const matches=()=>filterEmployers(e.rows,{area:scope,query,minFilings:min,includeStaffing:include});
    function drawFilings(){
      const rows=matches(),total=rows.reduce((sum,r)=>sum+Number(r.filings),0);
      const scopeLabel=areaOf(scope)?.short||"Selected scope";
      results.replaceChildren(h("div",{},
        e.available===false?h("div",{class:"callout warn"},"Employer filing data is unavailable in this snapshot. No market conclusion can be drawn."):null,
        h("p",{class:"note"},rows.length+" employer records · "+numText(total)+" filings in matching scope. Showing up to "+(expanded?rows.length:15)+"."),
        rows.length&&(total<20||rows.length<5)?h("div",{class:"callout warn"},"Limited sample; use only as research leads."):null,
        rows.length?table(["Employer","Filings","Median filed wage","Common filed title","Action"],rows.slice(0,expanded?rows.length:15).map(r=>[
          r.employer,cell(numText(r.filings),r.filings),cell(fmtMoney(r.median),r.median),r.title,
          btn(p.accounts.some(a=>normalizeText(a.name)===normalizeText(r.employer))?"Saved — edit":"Save lead",()=>{add(r.employer,{occ:req.occ,scope,scopeLabel,period:e.period,filings:Number(r.filings),median:Number.isFinite(r.median)?r.median:null,title:r.title,staffing:Boolean(r.staffing)});drawFilings();})
        ]),{numCols:[1,2]}):h("p",{class:"muted"},"No matching records here. Absence of filings is not evidence of no employers or hiring."),
        rows.length>15?btn(expanded?"Show first 15":"Show all matching leads",()=>{expanded=!expanded;drawFilings();}):null));
    }
    filingRegion.parentNode.querySelector(".note").textContent="Existing bundled DOL aggregate filings · "+e.period+". Local and national scopes are explicit. Filings are wage commitments—not verified current vacancies, hiring needs, or actual wages.";
    filingRegion.replaceChildren(h("div",{class:"fields"},field("Filing scope",scopeSelect,{cls:"span-2"}),field("Employer or filed-title filter",qs),field("Minimum filings",minControl),
      h("label",{class:"ws-check span-4"},staff,"Include likely staffing / IT-services firms")),results,
      h("p",{class:"note"},"Save a lead, then manually verify engineering function, actual hiring need, buying/decision role, and suitable outreach channel. No external job-posting or intent feed is connected."));
    drawFilings();
  })();
  return root;
}
