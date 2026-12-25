import {businessAgenda,agendaCalendar} from "./workspace_business_agenda.js";
import {h,field,btn,selectControl,section,metric,table,download,downloadCsv} from "./workspace_ui.js";
export function businessAgendaPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),results=h("div");
  let scope="all",kind="All",bucket="All",query="",closed=false;
  const rows=()=>businessAgenda(ctx.store.state.projects,{projectId:scope==="current"?p.id:null,kind,bucket,query,includeClosed:closed});
  const draw=()=>{
    const r=rows();results.replaceChildren(h("div",{class:"ws-metrics"},metric("Matching follow-ups",String(r.length)),metric("Overdue",String(r.filter(x=>x.bucket==="Overdue").length)),metric("Due today",String(r.filter(x=>x.bucket==="Due today").length)),metric("Next 7 days",String(r.filter(x=>x.bucket==="Next 7 days").length))),
      r.length?table(["Account / project","Type / record","Evidence status","Due date","Next research action","Review"],r.map(x=>[h("div",{},h("strong",{},x.name),h("div",{class:"note"},x.project)),x.kind+" · "+x.detail,x.verification,x.due?x.due+" · "+x.bucket:x.bucket,x.next,btn(x.target==="accounts"?"Review account pipeline":"Review opportunity watchlist",()=>ctx.openProject(x.projectId,x.target,{recordId:x.recordId}))])):
      h("p",{class:"muted"},"No matching active follow-ups. Add or schedule real account or opportunity records."));
  };
  root.append(section("Combined business development agenda","Review saved account follow-ups and separately recorded opportunity-research actions in one queue. They are distinct records, not unique companies, verified openings or confirmed buying intent. Closed opportunities and account follow-ups marked not pursuing are excluded; independent research records retain their own status.",
    h("div",{class:"fields"},field("Agenda scope",selectControl([["all","All projects"],["current","Selected project"]],scope,v=>{scope=v;draw();})),field("Agenda record type",selectControl(["All","Account follow-up","Opportunity research"],kind,v=>{kind=v;draw();})),field("Agenda due filter",selectControl(["All","Overdue","Due today","Next 7 days","Later","Unscheduled"],bucket,v=>{bucket=v;draw();})),field("Find company, project or event",h("input",{type:"search",oninput:e=>{query=e.currentTarget.value;draw();}})),h("label",{class:"ws-check span-4"},h("input",{type:"checkbox",onchange:e=>{closed=e.currentTarget.checked;draw();}}),"Include closed projects")),
    results,h("div",{class:"btn-row"},btn("Export combined business agenda (internal CSV)",()=>downloadCsv("business-development-agenda.csv",[["Project","Company","Record type","Record detail","Evidence status","Due date","Next action"],...rows().map(x=>[x.project,x.name,x.kind,x.detail,x.verification,x.due,x.next])])),btn("Download business agenda reminders",()=>download("business-agenda.ics",agendaCalendar(rows()),"text/calendar;charset=utf-8"))),
    h("p",{class:"note"},"Calendars use neutral event titles. Review and update the original record in its pipeline or watchlist; no communications are sent.")));
  draw();return root;
}
