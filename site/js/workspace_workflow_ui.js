import {area,occ} from "./data.js";
import {localToday,fmtRate} from "./workspace_calc.js";
import {newId} from "./workspace_store.js";
import {cohortSnapshot} from "./workspace_panels.js";
import {ACTION_LIMIT,ACTION_TYPES,ACTION_STATES,ACTION_OWNERS,CHANNELS,sanitizeAction,actionQueue,actionCalendar,milestoneReview,portfolioRows,channelResults,meetingBrief} from "./workspace_workflow.js";
import {duePriorities,suggestedStep} from "./workspace_focus.js";
import {safePreview,reportActions} from "./workspace_search_ops.js";
import {h,field,btn,statusLine,selectControl,textControl,dateControl,section,metric,table,download,downloadCsv,numText} from "./workspace_ui.js";

const dueBuckets=["All","Overdue","Due today","Next 7 days","Later","Unscheduled","Completed","Cancelled"];
const checkbox=(label,fn)=>h("label",{class:"ws-check"},h("input",{type:"checkbox",onchange:e=>fn(e.currentTarget.checked)}),label);
const display=(v)=>v||"—";
export function portfolioPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),results=h("div"),status=statusLine();let statusFilter="Active",query="";
  const draw=()=>{
    const rows=portfolioRows(ctx.store.state.projects,{status:statusFilter,query});
    results.replaceChildren(h("div",{class:"ws-metrics"},metric("Displayed projects",String(rows.length)),metric("Open actions",String(rows.reduce((n,r)=>n+r.open,0))),metric("Overdue actions",String(rows.reduce((n,r)=>n+r.overdue,0))),metric("Open client decisions",String(rows.reduce((n,r)=>n+r.waiting,0)))),
      rows.length?table(["Project / scope","Status","Open / overdue","Client decisions","Next due","Latest same-scope update","Actions"],rows.map(r=>[
        h("div",{},h("strong",{},r.label),h("div",{class:"note"},r.role+" · "+r.location)),r.status,r.open+" / "+r.overdue,String(r.waiting),display(r.nextDue),display(r.weekly),
        h("div",{class:"btn-row"},btn("Open intake",()=>ctx.openProject(r.id,"intake")),btn("Open actions",()=>ctx.openProject(r.id,"actions")),btn("Prepare meeting",()=>ctx.openProject(r.id,"meeting")))])):
        h("p",{class:"muted"},"No projects match these filters. Create a project above or choose All statuses."));
  };
  const priorities=duePriorities(ctx.store.state.projects),step=suggestedStep(p);
  root.append(h("section",{class:"card ws-focus"},h("h2",{},"Today’s priorities"),
    h("p",{class:"note"},"Recorded open or waiting actions due today or overdue across active projects. Undated actions and inactive projects are excluded."),
    priorities.length?h("div",{class:"ws-focus-list"},priorities.slice(0,3).map(a=>h("div",{class:"ws-focus-item"},h("div",{},h("strong",{},a.title),h("p",{class:"note"},a.project+" · "+a.bucket+" · "+a.due)),btn("View action register",()=>ctx.openProject(a.projectId,"actions",{recordId:a.id}))))):h("p",{class:"muted"},"No dated open or waiting actions due today or overdue."),
    priorities.length>3?h("p",{class:"note"},priorities.length+" matching actions; showing the first three. Review the action register for the full queue."):null,
    h("div",{class:"ws-next-step"},h("div",{},h("strong",{},"Suggested next step · selected project"),h("p",{},step.reason)),btn(step.label,()=>ctx.openProject(p.id,step.tab),"btn"))),
    section("Search portfolio","A private cross-project overview. Action and decision counts reflect the register, not predicted hiring risk. A weekly update is shown only for the current exact scope.",
    h("div",{class:"fields"},field("Portfolio status",selectControl(["Active","On hold","Closed","All"],statusFilter,v=>{statusFilter=v;draw();})),field("Find project, role or market",h("input",{type:"search",placeholder:"Search portfolio",oninput:e=>{query=e.currentTarget.value;draw();}}),{cls:"span-2"})),results,
    h("div",{class:"btn-row"},btn("Export portfolio (internal CSV)",()=>{const rows=portfolioRows(ctx.store.state.projects,{status:statusFilter,query});downloadCsv("search-portfolio.csv",[["Project","Occupation","Market","Status","Open actions","Overdue actions","Open client decisions","Next due","Latest same-scope update"],...rows.map(r=>[r.label,r.role,r.location,r.status,r.open,r.overdue,r.waiting,r.nextDue,r.weekly])]);status.textContent="Portfolio export prepared.";}),btn("Open action register",()=>ctx.openProject(p.id,"actions"),"btn")),status));
  draw();return root;
}
const emptyAction=(type="Task")=>({id:"",type,title:"",owner:"Consultant",state:"Open",created:localToday(),due:"",complete:"",note:"",approved:""});
export function actionPanel(p,ctx,{milestonesOnly=false,recordId=null}={}){
  const root=h("div",{class:"ws-panels"}),editor=h("div",{class:"ws-record-editor",tabindex:"-1"}),results=h("div"),board=h("div"),status=statusLine();
  let draft=emptyAction(milestonesOnly?"Milestone":"Task"),owner=p,scope="current",filter="All",type=milestonesOnly?"Milestone":"All",includeClosed=false;
  if(recordId){const item=p.workflow.actions.find(a=>a.id===recordId&&(!milestonesOnly||a.type==="Milestone"));
    if(item){draft={...item};status.textContent="Opened the selected due item for review. No changes saved yet.";}else status.textContent="That action is no longer present in this project. Review the register.";}
  function drawForm(){
    const set=(key,v)=>draft[key]=v;
    editor.replaceChildren(h("h3",{},draft.id?"Edit action or milestone":"Add an action or commitment"),h("p",{class:"note"},"Project: "+owner.label),
      h("div",{class:"fields"},
        field("Register type",selectControl(milestonesOnly?["Milestone"]:ACTION_TYPES,draft.type,v=>set("type",v))),
        field("Internal action title",textControl(draft.title,v=>set("title",v),{max:130}),{cls:"span-2"}),
        field("Responsible role",selectControl(ACTION_OWNERS,draft.owner,v=>set("owner",v))),
        field("Register status",selectControl(ACTION_STATES,draft.state,v=>{set("state",v);if(v!=="Completed")draft.complete="";drawForm();})),
        field("Agreed due date (optional)",dateControl(draft.due,v=>set("due",v))),
        draft.state==="Completed"?field("Actual completion date",dateControl(draft.complete,v=>set("complete",v))):null,
        field("Internal working note",textControl(draft.note,v=>set("note",v),{max:500,multiline:true}),{cls:"span-4"}),
        field("Separate client-approved wording (optional)",textControl(draft.approved,v=>set("approved",v),{max:350,multiline:true}),{cls:"span-4"})),
      h("p",{class:"note"},"The internal title and working note are never included automatically in client meeting reports. Approved wording is included only when explicitly selected there."),
      h("div",{class:"btn-row"},btn(draft.id?"Save register changes":"Add register item",()=>{
        try{
          if(!draft.id&&owner.workflow.actions.length>=ACTION_LIMIT)throw new Error("Project action limit reached. Export or remove old items.");
          const row=sanitizeAction({...draft,id:draft.id||newId()});
          if(draft.id)owner.workflow.actions=owner.workflow.actions.map(x=>x.id===row.id?row:x);else owner.workflow.actions.push(row);
          ctx.touch(owner);owner=p;draft=emptyAction(milestonesOnly?"Milestone":"Task");drawForm();drawResults();status.textContent="Register item saved.";
        }catch(e){status.textContent=e.message;}
      },"btn"),draft.id?btn("Cancel register edit",()=>{owner=p;draft=emptyAction(milestonesOnly?"Milestone":"Task");drawForm();}):null,recordId?btn("Return to search portfolio",()=>ctx.openProject(p.id,"portfolio")):null));
  }
  const getRows=()=>actionQueue(ctx.store.state.projects,{projectId:scope==="current"?p.id:null,bucket:filter,type,includeClosed});
  function drawResults(){
    const rows=getRows();
    results.replaceChildren(h("div",{class:"ws-metrics"},metric("Matching items",String(rows.length)),metric("Overdue",String(rows.filter(a=>a.bucket==="Overdue").length)),metric("Due today",String(rows.filter(a=>a.bucket==="Due today").length)),metric("Waiting",String(rows.filter(a=>a.state==="Waiting").length))),
      rows.length?table(["Action / project","Type / owner","State","Due / actual","Actions"],rows.map(a=>[
        h("div",{},h("strong",{},a.title),h("div",{class:"note"},a.project)),a.type+" · "+a.owner,a.state+" · "+a.bucket,display(a.due)+(a.complete?" / "+a.complete:""),
        h("div",{class:"btn-row"},btn("Edit register item",()=>{const target=ctx.store.state.projects.find(q=>q.id===a.projectId);if(!target)return;owner=target;draft={...target.workflow.actions.find(x=>x.id===a.id)};drawForm();editor.focus?.({preventScroll:true});editor.scrollIntoView?.({block:"start"});status.textContent="Editing an item from "+owner.label+".";}),btn("Remove register item",()=>{if(window.confirm("Remove this action? Export a backup if needed.")){const target=ctx.store.state.projects.find(q=>q.id===a.projectId);if(!target)return;target.workflow.actions=target.workflow.actions.filter(x=>x.id!==a.id);ctx.touch(target);if(owner.id===target.id&&draft.id===a.id){owner=p;draft=emptyAction(milestonesOnly?"Milestone":"Task");drawForm();}drawResults();}}))])):
        h("p",{class:"muted"},"No matching actions. Add a real commitment or change the filters."));
    if(milestonesOnly){
      const m=milestoneReview(p);
      board.replaceChildren(h("div",{class:"ws-metrics"},metric("Recorded completed milestones",String(m.completed)),metric("On time / measured",m.onTime+" / "+m.measured,"Completed milestones with an agreed due date"),metric("Past due and open",String(m.overdue))),
        m.rows.length?table(["Milestone (selected project)","Agreed date","Actual date","Variance"],m.rows.map(a=>[a.title,display(a.due),display(a.complete),a.delta==null?a.lateDays==null?"Not measured":a.lateDays+" days overdue":a.delta===0?"On due date":Math.abs(a.delta)+" days "+(a.delta>0?"late":"early")])):h("p",{class:"muted"},"No milestones recorded. Enter actual completion dates to review performance."));
    }
  }
  root.append(section(milestonesOnly?"Milestones and commitments":"Search actions and client decisions",milestonesOnly?"Track agreed versus actual milestone dates. Dates are entered by you; no date is a predicted start or automatic SLA.":"Manage explicit actions, decisions and commitments. Dates do not create background alerts. Avoid confidential notes or personal information.",editor,status),
    ((milestonesOnly?section("Milestone variance — selected project","Calendar-day difference versus the entered due date; not time-to-fill. No rate is calculated for milestones without both dates.",board):null)??""),
    section(milestonesOnly?"Milestone queue":"Cross-project action queue","Choose the queue scope and export only what is displayed. Calendar reminders use neutral titles with no employer, project, or action wording.",
      h("div",{class:"fields"},field("Register scope",selectControl([["current","Selected project"],["all","Across projects"]],scope,v=>{scope=v;drawResults();})),
        milestonesOnly?null:field("Register type filter",selectControl(["All",...ACTION_TYPES],type,v=>{type=v;drawResults();})),
        field("Due / completion filter",selectControl(dueBuckets,filter,v=>{filter=v;drawResults();})),checkbox("Include closed projects",v=>{includeClosed=v;drawResults();})),results,
      h("div",{class:"btn-row"},btn("Export action register (internal CSV)",()=>downloadCsv("search-action-register.csv",[["Project","Type","Internal action","Owner","Status","Due","Actual completion","Working note","Approved wording"],...getRows().map(a=>[a.project,a.type,a.title,a.owner,a.state,a.due,a.complete,a.note,a.approved])])),btn("Download action calendar reminders",()=>download("search-actions.ics",actionCalendar(getRows()),"text/calendar;charset=utf-8")))));
  drawForm();drawResults();return root;
}
export const milestonesPanel=(p,ctx)=>actionPanel(p,ctx,{milestonesOnly:true});

export function channelsPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),results=h("div"),status=statusLine(),attribution=h("div");
  let current=null,last=null;
  const drawResults=()=>{
    if(!current)return;const r=channelResults(p,current);last=r;
    results.replaceChildren(h("div",{class:"ws-metrics"},metric("Exact-context eligible cohorts",String(r.eligible)),metric("Excluded by attribution",String(r.excludedAttribution)),metric("Other context / open / unconfirmed",String(r.excludedContext))),
      ((!r.key?h("div",{class:"callout warn"},"An exact comparison requires explicit employment and work arrangement and non-fallback market evidence."):null)??""),
      r.groups.length?table(["Sourcing channel","Cohorts","Contacts","Replies / contacts","Submissions / contacts","Starts / contacts","Sample"],r.groups.map(g=>[g.channel,String(g.cohorts),numText(g.counts.outreach),fmtRate(g.response),fmtRate(g.submitted),fmtRate(g.started),g.small?"Limited observations":"Descriptive only"])):h("p",{class:"muted"},"No attributable, closed and confirmed cohorts in the exact context."),
      h("p",{class:"note"},"Counts come from the existing cohort records; no additional prospect records are created. A single channel can receive attribution only when the entire cohort is documented as that initial channel. Mixed and unattributed cohorts are excluded. Differences are descriptive, not causal or a validated channel ranking."));
  };
  const showAttribution=()=>{
    const existing=new Map(p.workflow.channels.map(a=>[a.cohortId,a.channel]));
    attribution.replaceChildren(p.cohorts.length?table(["Contact window","Status","Unique contacts","Entire cohort initial channel"],p.cohorts.map(c=>[c.start+" – "+c.end,(c.closed?"Closed":"Open")+(c.dedup?" · confirmed":" · unconfirmed"),numText(c.counts.outreach),
      field("Channel for "+c.start,selectControl(CHANNELS,existing.get(c.id)||"Unattributed",v=>{
        if(v!=="Unattributed"&&v!=="Mixed channels"&&!window.confirm("Assign this channel only if every unique prospect in this cohort was initially sourced through this one documented channel.")){showAttribution();return;}
        p.workflow.channels=p.workflow.channels.filter(x=>x.cohortId!==c.id);if(v!=="Unattributed")p.workflow.channels.push({cohortId:c.id,channel:v});
        ctx.touch(p);drawResults();status.textContent="Attribution saved. No funnel totals were changed.";
      }))])):h("p",{class:"muted"},"Record a recruiting cohort before attributing sourcing outcomes."));
  };
  root.append(section("Sourcing channel attribution","Attribute whole existing cohorts, not individual candidates or duplicated counts.",attribution,btn("Open recruiting funnel",()=>ctx.openProject(p.id,"funnel")),status),
    section("Channel effectiveness — recorded outcomes","Closed, deduplication-confirmed exact-context cohorts only. Small samples are labeled.",results,
      btn("Export channel observations (internal CSV)",()=>{if(!last){status.textContent="Waiting for market context.";return;}downloadCsv("sourcing-channel-observations.csv",[["Channel","Cohorts","Contacts","Replies","Submitted","Starts","Response rate","Submission rate","Start rate","Limited sample"],...last.groups.map(g=>[g.channel,g.cohorts,g.counts.outreach,g.counts.replies,g.counts.submitted,g.counts.started,g.response,g.submitted,g.started,g.small?"Yes":"No"])]);})));
  showAttribution();(async()=>{try{current=await cohortSnapshot(p);if(root.isConnected&&ctx.isActive(p.id))drawResults();}catch(e){if(root.isConnected)status.textContent=e.message;}})();
  return root;
}
export function meetingPanel(p,ctx){
  let kind="Progress review",includeRange=false,includeAgreed=false,current=null;
  const preview=h("div"),status=statusLine();
  function draw(){current=meetingBrief(p,{kind,includeRange,includeAgreed});preview.replaceChildren(safePreview(current));}
  const root=h("div",{class:"ws-panels"},section("Prepare a client meeting","Create a kickoff, progress review or decision agenda from known intake facts. Private action titles and working notes are not included; use separately approved wording.",
    field("Meeting type",selectControl(["Kickoff","Progress review","Decision meeting"],kind,v=>{kind=v;draw();})),
    checkbox("Include proposed annual base range in meeting brief",v=>{includeRange=v;draw();}),
    checkbox("Include separately client-approved register items",v=>{includeAgreed=v;draw();}),h("div",{class:"btn-row"},btn("Review action register",()=>ctx.openProject(p.id,"actions")))),
    section("Meeting brief preview","Review the full draft before sharing. No client notification is sent.",preview,reportActions(()=>current,status,"search-meeting-brief","meeting brief"),status));
  draw();return root;
}
