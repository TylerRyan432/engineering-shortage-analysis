// Consultant workspace: the project container for seven new workflow priorities.
import { area as areaOf, occ as occOf } from "./data.js";
import { syncNav } from "./model.js";
import { createWorkspaceStore, createProject, duplicateProject, parseBundle, MAX_BACKUP_BYTES, MAX_PROJECTS, PROJECT_STATUS } from "./workspace_store.js";
import { intakePanel, funnelPanel, calibrationPanel, packagesPanel, economicsPanel } from "./workspace_panels.js";
import { vaultControls } from "./workspace_vault_ui.js";
import { executivePanel, performancePanel, developmentPanel } from "./workspace_dashboard.js";
import { accountsPanel } from "./workspace_accounts.js";
import { feasibilityPanel,tradeoffPanel,weeklyPanel,bottleneckPanel } from "./workspace_search_ops.js";
import { offersPanel,shortlistPanel,opportunitiesPanel } from "./workspace_research_ops.js";
import { portfolioPanel,actionPanel,milestonesPanel,channelsPanel,meetingPanel } from "./workspace_workflow_ui.js";
import { sensitivityPanel,sourcingMarketsPanel,vacancyPanel,benchmarkPanel,decisionPackPanel } from "./workspace_decisions_ui.js";
import { businessAgendaPanel } from "./workspace_business_agenda_ui.js";
import { workspaceTabs } from "./modes.js";
import { consumeSearchProject } from "./workspace_handoff.js";
import { h,field,btn,statusLine,selectControl,textControl,download,metric } from "./workspace_ui.js";

let store=null, selectedTab="intake", lastMode=null;
const TABS=[
  ["portfolio","Search portfolio",portfolioPanel,"Manage projects"],
  ["actions","Action register",actionPanel,"Manage projects"],
  ["milestones","Milestones",milestonesPanel,"Manage projects"],
  ["intake","Client intake",intakePanel,"Plan the search"],
  ["feasibility","Search feasibility",feasibilityPanel,"Plan the search"],
  ["tradeoffs","Hiring trade-offs",tradeoffPanel,"Plan the search"],
  ["sensitivity","Salary sensitivity",sensitivityPanel,"Market & cost decisions"],
  ["sourcing","Sourcing market shortlist",sourcingMarketsPanel,"Market & cost decisions"],
  ["vacancy","Vacancy cost scenario",vacancyPanel,"Market & cost decisions"],
  ["benchmarks","Benchmark archive",benchmarkPanel,"Market & cost decisions"],
  ["packages","Total rewards",packagesPanel,"Plan the search"],
  ["economics","Contract economics",economicsPanel,"Plan the search"],
  ["funnel","Recruiting funnel",funnelPanel,"Execute & review"],
  ["bottlenecks","Search bottlenecks",bottleneckPanel,"Execute & review"],
  ["offers","Offer intelligence",offersPanel,"Execute & review"],
  ["shortlist","Candidate shortlist",shortlistPanel,"Execute & review"],
  ["calibration","Historical calibration",calibrationPanel,"Execute & review"],
  ["performance","Performance & goals",performancePanel,"Execute & review"],
  ["channels","Sourcing channels",channelsPanel,"Execute & review"],
  ["meeting","Client meeting brief",meetingPanel,"Client deliverables"],
  ["decisionpack","Client decision pack",decisionPackPanel,"Client deliverables"],
  ["weekly","Weekly client report",weeklyPanel,"Client deliverables"],
  ["executive","Executive brief",executivePanel,"Client deliverables"],
  ["businessagenda","Business agenda",businessAgendaPanel,"Business development"],
  ["accounts","Employer pipeline",accountsPanel,"Business development"],
  ["development","Business development",developmentPanel,"Business development"],
  ["opportunities","Opportunity intelligence",opportunitiesPanel,"Business development"]
];

export function workspace(app,params,{mode="all"}={}){
  const visibleTabs=workspaceTabs(mode,TABS);
  const defaultTab=mode==="business"?"businessagenda":"intake";
  if(!store){
    store=createWorkspaceStore();
    // Tab-only projects vanish on reload or close, so ask the browser to confirm first.
    globalThis.addEventListener?.("beforeunload",e=>{if(store.unsaved){e.preventDefault();e.returnValue="";}});
  }
  if(mode==="search"&&lastMode!=="search"&&store.active)selectedTab="portfolio";
  if(mode==="business"&&lastMode!=="business")selectedTab="businessagenda";
  lastMode=mode;
  const surface=h("div",{class:"wrap ws-workspace"}),header=h("div",{class:"ws-header"}),panel=h("div",{class:"ws-panel"});
  const feedback=statusLine();
  let storageOpen=mode==="all"&&!store.enabled,toolScroll=0,focusOptions={};
  const staged=mode==="business"?null:consumeSearchProject(params);
  if(staged){
    try{
      const project=createProject(staged.market,"Search "+(store.state.projects.length+1));
      project.intake.target=staged.target;project.intake.work=staged.work;
      store.add(project);selectedTab="intake";
      feedback.textContent=staged.source==="benchmark"?"Benchmark saved as a new project. Selected role, requested market, proposed range and any entered target were copied privately. Confirm the intake requirements.":"Strategy saved as a new project. Proposed pay and entered target were copied privately; no raw job description or strategy snapshots were copied.";
    }catch(e){feedback.textContent=(staged.source==="benchmark"?"Benchmark":"Strategy")+" was not saved: "+e.message;}
  }
  const storageStatus=h("div",{class:"ws-storage-state","aria-live":"polite"});
  const selectedTitle=h("h2",{class:"ws-project-title"});
  const overview=h("div",{class:"ws-metrics ws-project-metrics"});
  const msg=(text)=>{feedback.textContent=text;};
  function reflect(){
    storageStatus.replaceChildren(h("strong",{},store.enabled?"On-device saving enabled":"Tab memory only"),
      h("p",{class:"note"},store.enabled?"Unencrypted browser copy · use the secure vault for encrypted snapshots.":"Closing or reloading loses unsaved workspace data. Save or export a backup."),
      store.warning?h("div",{class:"callout warn"},store.warning):nullAsNode());
  }
  function nullAsNode(){return h("span",{hidden:true});}
  function updateOverview(p){
    selectedTitle.textContent=p.label;
    overview.replaceChildren(metric("Occupation",p.market.title||occOf(p.market.occ)?.name||p.market.occ),
      metric("Hiring market",areaOf(p.market.area)?.short||p.market.area),
      metric("Recorded cohorts",String(p.cohorts.length)),metric("Employer accounts",String(p.accounts.length)));
  }
  const ctx={store,isActive:id=>store.active?.id===id,openProject(id,tab,options={}){
    if(typeof options==="string"){msg(options);options={};}  // a confirmation message instead of focus options
    if(!store.state.projects.some(p=>p.id===id)){msg("That project no longer exists. Select another project.");return;}
    store.activate(id);selectedTab=tab;focusOptions=options;draw();
    const content=panel.querySelector(".ws-tool-content");content?.focus?.({preventScroll:true});content?.scrollIntoView?.({block:"start"});
  },touch(p){
    store.touch(p);if(store.active?.id===p.id)updateOverview(p);reflect();
  }};
  function guarded(action){try{action();}catch(e){msg(e.message);reflect();}}
  function drawPanel(restoreFocus=false){
    panel.replaceChildren();
    const p=store.active;
    if(!p){
      panel.append(h("div",{class:"card ws-empty"},h("h2",{},"Create your first search project"),
        h("p",{},"Start with the selected engineering role and market. Keep the client intake, search outcomes, pay comparisons and employer research together."),
        btn("Create first project",()=>guarded(()=>{store.add(createProject(params,"Search 1"));selectedTab=defaultTab;draw();}),"btn")));
      return;
    }
    // Shared market navigation gets the public occupational context only. Private range,
    // intake, targets and record IDs must never enter a project workspace URL or global links.
    syncNav({...p.market,lo:undefined,hi:undefined});
    const tab=visibleTabs.find(([id])=>id===selectedTab)||visibleTabs.find(([id])=>id===defaultTab)||visibleTabs[0];
    selectedTab=tab[0];
    const groups=[...new Set(visibleTabs.map(t=>t[3]))],toolGroups=h("div",{class:"ws-tool-list"}),toolCount=h("span",{class:"note","aria-live":"polite"});
    let groupFilter="All tool groups",query="";
    const openTool=id=>{toolScroll=toolGroups.scrollTop||0;selectedTab=id;drawPanel(true);};
    const match=(query)=>{
      const q=query.trim().toLowerCase(),matching=visibleTabs.filter(t=>(groupFilter==="All tool groups"||t[3]===groupFilter)&&(!q||(t[1]+" "+t[3]).toLowerCase().includes(q)));
      toolCount.textContent=matching.length+" / "+visibleTabs.length+" tools";
      toolGroups.replaceChildren(...groups.filter(group=>matching.some(t=>t[3]===group)).map(group=>h("div",{class:"ws-tool-group",role:"group","aria-label":group},
        h("span",{class:"ws-tool-group-label"},group),
        h("div",{class:"ws-tabs"},matching.filter(t=>t[3]===group).map(([id,label])=>h("button",{
          type:"button",class:"ws-tab "+(id===tab[0]?"on":""),"aria-pressed":id===tab[0]?"true":"false","aria-controls":"ws-tool-content",onclick:()=>openTool(id)
        },label))))));
      if(!matching.length)toolGroups.append(h("p",{class:"muted"},"No matching tools. Clear or change the search."));
    };
    const filter=h("input",{type:"search",placeholder:"Filter tools by name or group",oninput:e=>{query=e.currentTarget.value;match(query);toolGroups.scrollTop=0;}});
    const groupSelect=selectControl(["All tool groups",...groups],groupFilter,v=>{groupFilter=v;match(query);toolGroups.scrollTop=0;});
    const tabs=h("nav",{class:"ws-tab-groups","aria-label":"Project tools"},h("div",{class:"ws-tool-filter"},field("Find project tool",filter),field("Tool group",groupSelect),toolCount),toolGroups);
    const options=focusOptions;focusOptions={};
    const content=h("section",{class:"ws-tool-content",id:"ws-tool-content","aria-label":tab[1],tabindex:"-1"},tab[2](p,ctx,options));
    match("");panel.append(h("div",{class:"ws-tool-layout"},tabs,content));
    toolGroups.scrollTop=toolScroll;
    {const current=toolGroups.querySelector(".on");if(restoreFocus&&window.innerWidth>=1000)current?.focus?.({preventScroll:true});
      if(current&&typeof current.getBoundingClientRect==="function"){
        const box=toolGroups.getBoundingClientRect(),item=current.getBoundingClientRect();
        if(item.top<box.top)toolGroups.scrollTop-=box.top-item.top;
        else if(item.bottom>box.bottom)toolGroups.scrollTop+=item.bottom-box.bottom;
      }
      if(restoreFocus&&window.innerWidth<1000){content.focus?.({preventScroll:true});content.scrollIntoView?.({block:"start"});}
    }
  }
  function storageControls(){
    const file=h("input",{type:"file",accept:"application/json,.json",class:"ws-file","aria-label":"Choose workspace JSON backup"});
    file.addEventListener("change",async()=>{
      const f=file.files?.[0];if(!f)return;
      try{
        if(f.size>MAX_BACKUP_BYTES)throw new Error("Backup exceeds the supported file size.");
        const parsed=parseBundle(await f.text());
        if(!surface.isConnected)return;
        if(!window.confirm("Replace the current "+store.state.projects.length+" project(s) with the "+parsed.projects.length+" project(s) in this backup? Export the current workspace first if you need to keep it."))return;
        store.replace(parsed);selectedTab="intake";msg("Backup imported. Review the restored project assumptions.");draw();
      }catch(e){msg("Backup not imported: "+e.message);}
      finally{file.value="";}
    });
    return h("details",{class:"ws-storage-controls",open:storageOpen||Boolean(store.warning)||Boolean(store.blocked),ontoggle:e=>{if(e.currentTarget.isConnected)storageOpen=e.currentTarget.open;}},h("summary",{},"Privacy, local saving and backup"),
      h("p",{class:"note"},store.enabled?"Changes are saved to this browser profile when fields are committed. This legacy mode is unencrypted. Turn it off before using encrypted vault snapshots and optional remote sync.":"Your projects are held in tab memory until you explicitly save or export a backup."),
      h("p",{class:"note"},"Do not store candidate names, personal contact details, confidential client text or account credentials. Follow your employer's data-handling policy. JSON/CSV exports may contain your business assumptions and notes."),
      h("div",{class:"btn-row"},
        store.enabled?btn("Turn off saving and remove browser copy",()=>{if(window.confirm("Remove the saved browser copy? Projects remain in this tab until it is closed or reloaded.")){store.disable();storageOpen=true;draw();}}):
          btn("Enable on-device saving",()=>{if(window.confirm("Save this workspace, including entered compensation and research notes, in this browser profile? It is not encrypted or access-controlled. Only enable this on a permitted private device.")){store.enable();storageOpen=false;draw();}},"btn"),
        btn("Export workspace backup (JSON)",()=>guarded(()=>{download("consultant-workspace-backup.json",store.backup(),"application/json;charset=utf-8");store.markBackedUp?.();})),
        store.blocked&&store.original!=null?btn("Export unreadable stored copy",()=>download("unreadable-workspace-backup.txt",store.original)):null,
        store.blocked?btn("Forget unreadable browser copy",()=>{if(window.confirm("Permanently remove this unreadable saved copy from this browser? Export it first if you need recovery.")){store.disable();storageOpen=true;draw();}}):null,
        btn("Delete all workspace projects",()=>{if(window.confirm("Permanently delete all projects and their recruiting records in this workspace, including the enabled plaintext browser copy? Encrypted backups and remote snapshots are separate and must be removed separately. Export a backup first.")){store.clear();selectedTab="intake";msg("Workspace projects deleted from the active workspace. Encrypted and remote backups are unchanged.");draw();}})),
      field("Import JSON backup (replaces current workspace after confirmation)",file,{cls:"span-4"}));
  }
  function draw(){
    const state=store.state,p=store.active;
    const selector=state.projects.length?selectControl(state.projects.map(x=>[x.id,x.label+" · "+x.status]),state.activeId,id=>{store.activate(id);draw();}):null;
    const reflectProjectLabel=()=>{const option=selector?.querySelectorAll("option");if(option){const i=state.projects.findIndex(x=>x.id===p.id);if(option[i])option[i].textContent=p.label+" · "+p.status;}};
    header.replaceChildren(h("div",{class:"card ws-project-control"},
      h("div",{class:"ws-project-select"},selector?field("Current project",selector):h("p",{class:"muted"},"No projects saved."),
        h("div",{class:"btn-row"},
          btn("New project from linked market",()=>guarded(()=>{store.add(createProject(params,"Search "+(state.projects.length+1)));selectedTab=defaultTab;msg("New project created.");draw();}),"btn"),
          p?btn("Duplicate assumptions",()=>guarded(()=>{store.add(duplicateProject(p));selectedTab="intake";msg("Market, intake and calculation assumptions copied. Recruiting history and employer activity were not duplicated.");draw();})):null,
          p?btn("Delete project",()=>{if(window.confirm("Delete "+p.label+" and its saved records? Export a backup first.")){store.remove(p.id);msg("Project removed.");draw();}}):null)),
      p?h("div",{class:"fields ws-project-fields"},field("Project label (use a neutral reference)",textControl(p.label,v=>{p.label=v.trim()||"Untitled search";ctx.touch(p);reflectProjectLabel();},{max:100}),{cls:"span-2"}),
        field("Project status",selectControl(PROJECT_STATUS,p.status,v=>{p.status=v;ctx.touch(p);reflectProjectLabel();})),
        h("p",{class:"note"},state.projects.length+" / "+MAX_PROJECTS+" projects · New project uses linked context: "+(params.title||occOf(params.occ)?.name||params.occ)+" · "+(areaOf(params.area)?.short||"United States"))):null,
      !store.enabled&&store.state.projects.length?h("p",{class:"note ws-unsaved"},"Not saved yet: closing this tab loses your projects. Open the panel below to save or back up."):null,
      storageStatus,storageControls(),vaultControls(store,{onRestore(message){selectedTab="intake";msg(message);draw();}}),feedback),
      p?h("div",{class:"card ws-project-summary"},selectedTitle,overview,h("div",{class:"btn-row"},mode!=="business"?btn("Open executive brief",()=>{selectedTab="executive";drawPanel();},"btn"):null,mode!=="search"?btn("Review follow-up queue",()=>{selectedTab="development";drawPanel();},mode==="business"?"btn":"btn ghost"):null,mode==="search"?btn("Open search portfolio",()=>{selectedTab="portfolio";drawPanel();}):null,mode==="search"?btn("Open client decision pack",()=>{selectedTab="decisionpack";drawPanel();}):null,mode==="search"?btn("Assess search feasibility",()=>{selectedTab="feasibility";drawPanel();}):null,mode==="business"?btn("Open business agenda",()=>{selectedTab="businessagenda";drawPanel();}):null,mode==="business"?btn("Review opportunities",()=>{selectedTab="opportunities";drawPanel();}):null)):nullAsNode());
    if(p)updateOverview(p);reflect();drawPanel();
  }
  app.append(h("section",{class:"page-head"},h("div",{class:"wrap"},h("h1",{},mode==="search"?"Search Management":mode==="business"?"Business Development":"Consultant workspace"),
    h("p",{},mode==="search"?"Plan the search, track recruiting outcomes and turn recorded evidence into client-ready decisions.":mode==="business"?"Manage employer accounts, sourced opportunity signals and follow-up across your search projects.":"Manage real search projects, intake, recruiting outcomes, pay packages, contract economics and employer research with no external service by default. Optional encrypted remote sync requires your approved server."))),
    surface);
  surface.append(header,panel);draw();
}
