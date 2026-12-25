import { h,field,btn,statusLine,selectControl,numberControl,textControl,dateControl,section,metric,table,download,downloadCsv,copy,numText } from "./workspace_ui.js";
import { clientAssessment, reportSettings, planSettings, insightHistory, activityPlan, GOALS, followUpQueue, calendarFile } from "./workspace_insights.js";
import { fmtRate, fmtMoney, localToday, isoDate } from "./workspace_calc.js";
import { cohortSnapshot } from "./workspace_panels.js";
import { reportHtml, createProjectPdf, assessmentText } from "./workspace_report.js";
import { openClientPresentation } from "./workspace_presentation.js";

export function executivePanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),preview=h("div",{class:"ws-client-preview","aria-live":"polite"},"Preparing project benchmark…"),status=statusLine();
  p.clientReport=reportSettings(p.clientReport);let assessment=null,revision=0;
  const actions=h("div",{class:"btn-row ws-actions"});
  const change=(key,v)=>{p.clientReport=reportSettings({...p.clientReport,[key]:v});ctx.touch(p);draw();};
  async function draw(){
    const rev=++revision;assessment=null;
    actions.replaceChildren(h("span",{class:"note"},"Preparing client preview…"));
    try{
      const a=await clientAssessment(p);
      if(rev!==revision||!root.isConnected||!ctx.isActive(p.id))return;
      assessment=a;
      preview.replaceChildren(h("div",{class:"ws-report-head"},h("span",{class:"note"},a.brand),h("h2",{},"Search market brief"),h("h3",{},a.title),h("p",{class:"muted"},a.location+" · "+a.asOf),
        a.preparedFor?h("p",{},"Prepared for "+a.preparedFor):null,a.preparedBy?h("p",{},"Prepared by "+a.preparedBy):null),
        h("div",{class:"ws-assessment"},h("h3",{},a.headline),h("p",{},a.assessment)),
        h("div",{class:"ws-metrics"},a.rows.slice(0,p.clientReport.includeTarget?5:4).map(([k,v])=>metric(k,v))),
        table(["Benchmark & intake assumptions","Value"],a.rows),
        h("h3",{},"Decisions to confirm"),a.decisions.length?h("ol",{class:"ws-decisions"},a.decisions.map(x=>h("li",{},x))):h("p",{},"Review assumptions with the hiring team."),
        h("div",{class:"ws-report-note"},h("strong",{},"Benchmark and limitations"),h("p",{},a.basis),a.source?h("p",{},"Source: "+a.source):null,h("ul",{},a.notes.map(x=>h("li",{},x)))));
      actions.replaceChildren(btn("Present executive brief",()=>openClientPresentation(assessment,status),"btn"),btn("Download project brief (PDF)",()=>{try{if(assessment)createProjectPdf(assessment).save("project-market-brief.pdf");}catch(e){status.textContent=e.message;}},"btn"),
        btn("Download print-ready HTML",()=>{if(assessment)download("project-market-brief.html",reportHtml(assessment),"text/html;charset=utf-8");}),
        btn("Copy executive summary",()=>{if(assessment)copy(assessmentText(assessment),status);}));
    }catch(e){if(root.isConnected&&rev===revision)preview.textContent="Could not build a report: "+e.message;}
  }
  const checked=h("input",{type:"checkbox"});checked.checked=p.clientReport.includeTarget;
  checked.addEventListener("change",()=>change("includeTarget",checked.checked));
  root.append(section("Executive brief","Client-ready decision support. Defaults to public market estimates and entered project assumptions; no project label, raw intake notes, candidate data, funnel, employer pipeline, private rate or margin information is included.",
    h("div",{class:"fields"},field("Report brand / organization",textControl(p.clientReport.brand,v=>change("brand",v),{max:80}),{cls:"span-2"}),
      field("Prepared for (optional)",textControl(p.clientReport.preparedFor,v=>change("preparedFor",v),{max:100}),{cls:"span-2"}),
      field("Prepared by (optional)",textControl(p.clientReport.preparedBy,v=>change("preparedBy",v),{max:100}),{cls:"span-2"}),
      h("label",{class:"ws-check span-2"},checked,"Explicitly include expected annual hiring target")),h("p",{class:"note"},"Use approved organization branding and review the preview. HTML is a standalone printable document; PDF does not include the private workspace."),actions,status),section("Client preview","The same approved content is used in PDF, printable HTML and clipboard.",preview));
  draw();return root;
}
function historyRows(his){
  return [["Selected project",his.own],["Other comparable projects",his.peers],["Combined observed sample",his.combined]].map(([label,s])=>[label,s.cohorts,numText(s.counts.outreach),fmtRate(s.response),fmtRate(s.submitted),fmtRate(s.acceptance),fmtRate(s.started)]);
}
export function performancePanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),status=statusLine();
  root.append(section("Performance & activity plan","Loading exact comparable cohort context…"));
  (async()=>{
    try{
      const context=await cohortSnapshot(p);
      if(!root.isConnected||!ctx.isActive(p.id))return;
      const history=insightHistory(p,ctx.store.state.projects,context);
      p.activityPlan=planSettings(p.activityPlan);
      const output=h("div"),source=h("p",{class:"note"});let scope="combined";
      const calc=()=>activityPlan(history[scope],p.activityPlan);
      function refresh(){
        const r=calc();source.textContent="Observed goal conversion: "+fmtRate(r.observed)+" ("+r.success+" / "+r.n+" unique contacted); "+history[scope].cohorts+" eligible cohorts.";
        output.replaceChildren(...(r.rows.length?[
          h("div",{class:"ws-metrics"},metric("Desired future outcomes",String(r.p.count)),metric("Illustrative unique contacts",numText(r.rows[0].total)),metric("Contacts / week",numText(r.rows[0].weekly),"Even allocation over "+r.p.weeks+" weeks")),
          table(["Stage","Observed goal / stage","Planning quantity","Per week (rounded up)"],r.rows.map(x=>[x.label,fmtRate(x.conversion)+" ("+r.success+"/"+x.stageCount+")",numText(x.total),numText(x.weekly)]),{numCols:[2,3]})
        ]:[h("div",{class:"callout"},r.reason)]));
      }
      const update=(key,v)=>{p.activityPlan=planSettings({...p.activityPlan,[key]:v});ctx.touch(p);refresh();};
      root.replaceChildren(section("Search performance trends","Compare actual unique-prospect cohorts with identical current occupation, geography, industry, experience, engagement, work arrangement, wage year and aging basis. Only closed and deduplication-confirmed cohorts are included.",
        h("div",{class:"ws-metrics"},metric("Project eligible cohorts",String(history.own.cohorts)),metric("Other comparable cohorts",String(history.peers.cohorts)),metric("Project starts / outreach",fmtRate(history.own.started)),metric("Other project starts / outreach",fmtRate(history.peers.started))),
        !history.key?h("div",{class:"callout warn"},"Set explicit engagement/work arrangement and use available local wage evidence to enable comparable cohort metrics."):null,
        history.overlaps?h("div",{class:"callout warn"},"Cross-project contact windows overlap. Counts assume your manual deduplication confirmations are accurate."):null,
        table(["Observed sample","Cohorts","Contacted","Reply / contact","Submission / contact","Accept / offer","Start / contact"],historyRows(history),{numCols:[1,2,3,4,5,6]}),
        h("p",{class:"note"},"Other projects exclude the selected project. Sample sizes are not proof of statistical reliability; "+history.excluded+" selected-project cohorts excluded by context or validation."),
        h("h3",{},"Selected project by first-contact month"),
        history.trend.length?table(["Contact month","Cohorts","Outreach","Replies","Submissions","Offers","Starts","Starts / contact"],history.trend.map(t=>[t.month,t.cohorts,t.counts.outreach,t.counts.replies,t.counts.submitted,t.counts.offers,t.counts.started,fmtRate(t.started)]),{numCols:[1,2,3,4,5,6,7]}):h("p",{class:"muted"},"No matching historical cohorts. Record real recruiting results first."),
        h("p",{class:"note"},"A cohort spanning multiple months is attributed entirely to its first-contact month. These are eventual cohort outcomes, not activity by outcome date or time-to-fill."),
        btn("Export performance metrics (CSV)",()=>downloadCsv("observed-search-performance.csv",[["Observed sample","Cohorts","Contacted","Reply / contact","Submission / contact","Accept / offer","Start / contact"],...historyRows(history),[],["Contact month","Cohorts","Outreach","Replies","Submissions","Offers","Starts","Starts / contact"],...history.trend.map(t=>[t.month,t.cohorts,t.counts.outreach,t.counts.replies,t.counts.submitted,t.counts.offers,t.counts.started,t.started])]))),
        section("Recruiting activity target","Work backward from a desired number of outcomes using observed cohort ratios. Requires two eligible cohorts, at least 30 contacted and three observed goal outcomes; this is a conservative display gate, not evidence of statistical reliability.",
          h("div",{class:"fields"},field("Observed sample",selectControl([["combined","Selected + other comparable projects"],["own","Selected project only"],["peers","Other comparable projects only"]],scope,v=>{scope=v;refresh();}),{cls:"span-2"}),
            field("Goal stage",selectControl(GOALS,p.activityPlan.goal,v=>update("goal",v))),
            field("Desired future outcomes",numberControl(p.activityPlan.count,v=>update("count",v),{min:1,max:10000,integer:true,notify:x=>status.textContent=x})),
            field("Planning period (weeks)",numberControl(p.activityPlan.weeks,v=>update("weeks",v??4),{min:1,max:52,integer:true,notify:x=>status.textContent=x}))),
          source,output,h("p",{class:"note"},"Upstream quantities = goal ÷ observed goal-to-stage ratio, rounded up. Weekly values divide by the planning weeks and round up. They are workload scenarios, not a probability, deadline, staffing capacity estimate or fill prediction."),
          btn("Export activity plan (CSV)",()=>{const r=calc();if(!r.rows.length){status.textContent="No eligible plan to export.";return;}downloadCsv("illustrative-activity-plan.csv",[["Goal",r.p.goal],["Outcomes",r.p.count],["Weeks",r.p.weeks],["Observed numerator",r.success],["Observed contacted",r.n],["Scope",scope],[],["Stage","Observed goal-to-stage ratio","Illustrative quantity","Weekly allocation"],...r.rows.map(x=>[x.label,x.conversion,x.total,x.weekly])]);}),status));
      refresh();
    }catch(e){if(root.isConnected)root.replaceChildren(section("Performance & activity plan","Could not load context: "+e.message));}
  })();
  return root;
}
export function developmentPanel(p,ctx){
  const output=h("div"),status=statusLine();
  let scope="all",bucket="due",horizon=7,includeClosed=false;
  const queue=()=>followUpQueue(scope==="current"?[p]:ctx.store.state.projects,localToday(),horizon,{includeClosed});
  const filtered=rows=>bucket==="due"?rows.filter(r=>["Overdue","Today","Upcoming"].includes(r.bucket)):bucket==="all"?rows:rows.filter(r=>r.bucket===bucket);
  function draw(){
    const rows=queue(),shown=filtered(rows);
    output.replaceChildren(h("div",{class:"ws-metrics"},metric("Overdue",String(rows.filter(x=>x.bucket==="Overdue").length)),metric("Due today",String(rows.filter(x=>x.bucket==="Today").length)),metric("Next "+horizon+" days",String(rows.filter(x=>x.bucket==="Upcoming").length)),metric("Unscheduled",String(rows.filter(x=>x.bucket==="Unscheduled").length))),
      shown.length?table(["Account / project","Stage / priority","Next action","Follow-up","Action"],shown.map(r=>{
        const date=dateControl(r.due,v=>{
          if(v&&!isoDate(v)){status.textContent="Invalid date.";date.value=r.due;return;}
          const project=ctx.store.state.projects.find(x=>x.id===r.projectId),a=project?.accounts.find(x=>x.id===r.accountId);
          if(!a)return;a.dueDate=v;ctx.touch(project);status.textContent="Follow-up date updated.";draw();
        });
        return [h("div",{},h("strong",{},r.name),h("div",{class:"note"},r.project)),r.stage+" · "+r.priority,r.next,
          h("div",{},h("strong",{},r.bucket),field("Due date",date)),h("div",{class:"btn-row"},btn("Open pipeline",()=>ctx.openProject(r.projectId,"accounts")),btn("Clear due date",()=>{if(!window.confirm("Clear this follow-up date? The account and research note are retained."))return;const project=ctx.store.state.projects.find(x=>x.id===r.projectId),a=project?.accounts.find(x=>x.id===r.accountId);if(a){a.dueDate="";ctx.touch(project);draw();}}))];
      })):h("div",{class:"callout"},"No accounts in this view. Add leads in Employer pipeline, then set a follow-up date."));
  }
  const closed=h("input",{type:"checkbox"});closed.addEventListener("change",()=>{includeClosed=closed.checked;draw();});
  const panel=section("Business development dashboard","Prioritize your own manual research follow-ups across projects. Dates are visible here when you open the tool; the static site does not run background notifications.",
    h("div",{class:"fields"},field("Account scope",selectControl([["all","All projects"],["current","Selected project"]],scope,v=>{scope=v;draw();})),field("Follow-up view",selectControl([["due","Overdue, today and upcoming"],["all","All active accounts"],...["Overdue","Today","Upcoming","Later","Unscheduled"].map(x=>[x,x])],bucket,v=>{bucket=v;draw();}),{cls:"span-2"}),
      field("Upcoming window",selectControl([[7,"7 days"],[14,"14 days"],[30,"30 days"]],7,v=>{horizon=Number(v);draw();})),h("label",{class:"ws-check span-4"},closed,"Include closed projects")),
    output,h("div",{class:"btn-row"},btn("Export follow-ups (CSV)",()=>downloadCsv("internal-follow-up-queue.csv",[["Employer","Project","Priority","Stage","Due","Bucket","Next action"],...filtered(queue()).map(r=>[r.name,r.project,r.priority,r.stage,r.due,r.bucket,r.next])])),
      btn("Download calendar reminders (.ics)",()=>{const rows=filtered(queue()).filter(r=>r.due);if(!rows.length){status.textContent="No scheduled follow-ups in this view.";return;}download("engineering-follow-ups.ics",calendarFile(rows),"text/calendar;charset=utf-8");status.textContent="Calendar file prepared. Import it into your calendar and configure alerts if desired; employer names and notes are not included."; })),status);
  draw();return h("div",{class:"ws-panels"},panel);
}
