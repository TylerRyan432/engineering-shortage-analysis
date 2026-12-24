import {D,area} from "./data.js";
import {LEVELS} from "./math.js";
import {WORK,localToday,fmtMoney,fmtRate} from "./workspace_calc.js";
import {newId,duplicateProject,marketContext,RELOCATION} from "./workspace_store.js";
import {cohortSnapshot} from "./workspace_panels.js";
import {OPS_LIMITS,WEEK_FIELDS,emptyWeeklyNotes,feasibility,feasibilityText,tradeoff,defaultWeek,captureWeekly,priorWeekly,weeklyBrief,bottlenecks} from "./workspace_ops.js";
import {reportHtml,createProjectPdf,assessmentText} from "./workspace_report.js";
import {h,field,btn,statusLine,selectControl,textControl,numberControl,dateControl,section,metric,table,copy,download,downloadCsv,numText,signedMoney} from "./workspace_ui.js";

export function reportActions(build,status,stem,prefix){
  const ready=()=>{const a=build();if(!a){status.textContent="Prepare a report preview first.";return null;}return a;};
  return h("div",{class:"btn-row ws-actions"},btn("Download "+prefix+" PDF",()=>{try{const a=ready();if(a)createProjectPdf(a).save(stem+".pdf");}catch(e){status.textContent=e.message;}},"btn"),
    btn("Download "+prefix+" HTML",()=>{const a=ready();if(a)download(stem+".html",reportHtml(a),"text/html;charset=utf-8");}),
    btn("Copy "+prefix,()=>{const a=ready();if(a)copy(assessmentText(a),status);}));
}
export function safePreview(a){
  return h("div",{class:"ws-client-preview"},h("div",{class:"ws-report-head"},h("span",{class:"note"},a.brand),h("h2",{},a.reportTitle),h("h3",{},a.title),h("p",{class:"muted"},a.location+" · "+a.asOf),
      a.preparedFor?h("p",{},"Prepared for "+a.preparedFor):null,a.preparedBy?h("p",{},"Prepared by "+a.preparedBy):null),
    h("div",{class:"ws-assessment"},h("h3",{},a.headline),h("p",{},a.assessment)),
    table([a.tableTitle||"Recorded evidence","Value"],a.rows),
    h("h3",{},a.decisionTitle||"Decisions to confirm"),a.decisions.length?h("ul",{class:"ws-decisions"},a.decisions.map(x=>h("li",{},x))):h("p",{class:"muted"},"No client-approved notes added."),
    h("div",{class:"ws-report-note"},h("strong",{},"Source and limitations"),h("p",{},a.basis),h("ul",{},a.notes.map(x=>h("li",{},x)))));
}
export function feasibilityPanel(p,ctx){
  const status=statusLine(),region=h("div",{class:"ws-panels","aria-live":"polite"},h("p",{class:"note"},"Preparing decision flags…"));let result=null;
  const root=h("div",{},section("Search feasibility assessment","Use documented conditions and market evidence to make intake decisions. These flags are not a numerical feasibility score, candidate availability, or validated probability of filling the role.",
    region,h("div",{class:"btn-row"},btn("Review client intake",()=>ctx.openProject(p.id,"intake")),btn("Open trade-off simulator",()=>ctx.openProject(p.id,"tradeoffs"),"btn"),btn("Copy feasibility discussion",()=>{if(result)copy(feasibilityText(result),status);else status.textContent="Waiting for market evidence.";})),status));
  (async()=>{try{const f=await feasibility(p);if(!root.isConnected||!ctx.isActive(p.id))return;result=f;
    region.replaceChildren(h("div",{class:"ws-metrics"},metric("Proposed annual base",f.range),metric("Market median",fmtMoney(f.median),f.fallback?"National fallback":f.location),metric("Assumed wage reference",fmtMoney(f.reference),"Not measured by years of experience"),metric("Open review items",String(f.flags.filter(x=>x.state!=="Documented").length),"Documentation and decision flags")),
      h("div",{class:"ws-flag-list"},f.flags.map(x=>h("div",{class:"ws-flag"},h("div",{class:"ws-flag-title"},h("strong",{},x.factor),h("span",{class:"ws-flag-status "+x.state.toLowerCase()},x.state)),h("p",{},x.evidence),h("p",{class:"note"},x.action)))),
      h("p",{class:"note"},f.source));
  }catch(e){if(root.isConnected)region.replaceChildren(h("div",{class:"callout warn"},"Could not assess market: "+e.message));}})();
  return root;
}
export function tradeoffPanel(p,ctx){
  const result=h("div",{class:"ws-panels"}),status=statusLine(),actions=h("div",{class:"btn-row"}),root=h("div",{class:"ws-panels"});
  let rev=0,last=null,adjacent=false;
  const draft={area:p.market.area,level:p.market.lvl,lo:p.market.lo??null,hi:p.market.hi??null,work:p.intake.work,relocation:p.intake.relocation};
  const fieldChange=(k,v)=>{draft[k]=v;draw();};
  const notify=m=>status.textContent=m;
  const box=h("input",{type:"checkbox",onchange:e=>{adjacent=e.currentTarget.checked;draw();}});
  const comparisonRows=t=>[
    ["Hiring market",t.base.area,t.alt.area],["Source geography",t.base.benchmark+(t.base.fallback?" (fallback)":""),t.alt.benchmark+(t.alt.fallback?" (fallback)":"")],
    ["Experience reference",t.base.level,t.alt.level],["Proposed annual base",t.base.range,t.alt.range],["Market median",fmtMoney(t.base.median),fmtMoney(t.alt.median)],
    ["Assumed wage reference",fmtMoney(t.base.reference),fmtMoney(t.alt.reference)],["Ceiling shortfall to reference",fmtMoney(t.base.gap),fmtMoney(t.alt.gap)],
    ["Reported occupational employment",numText(t.base.employment),numText(t.alt.employment)],["Work arrangement",p.intake.work,draft.work],["Relocation assistance",p.intake.relocation,draft.relocation]
  ];
  async function draw(){
    const seq=++rev,data={...draft};last=null;
    actions.replaceChildren(h("span",{class:"note"},"Recalculating…"));
    try{
      const t=await tradeoff(p,data);
      if(!root.isConnected||!ctx.isActive(p.id)||seq!==rev)return;
      last=t;
      result.replaceChildren(h("div",{class:"ws-metrics"},metric("Original ceiling shortfall",fmtMoney(t.base.gap)),metric("Alternative ceiling shortfall",fmtMoney(t.alt.gap)),
        metric("Change in shortfall",signedMoney(t.change),"Negative = smaller modeled wage gap")),
        (t.base.fallback||t.alt.fallback)?h("div",{class:"callout warn"},"At least one market has national fallback. Local shortfall and employment are suppressed for that market."):h("span",{hidden:true}),
        t.contract?h("div",{class:"callout warn"},"Annual salary benchmark is a comparator only for contract engagements; use contract economics for actual hourly pay and rate decisions."):h("span",{hidden:true}),
        table(["Comparison","Current project","Alternate assumptions"],comparisonRows(t)),
        h("h3",{},"Revised sourcing considerations"),
        h("ul",{class:"ws-decisions"},[
          draft.work==="Remote"?"Confirm eligible remote states, hours and pay policy.":draft.work==="Hybrid"?"Confirm on-site days and acceptable commuting radius.":draft.work==="On-site"?"Target the approved hiring geography and feasible commute.":"Confirm work arrangement.",
          adjacent?"Review transferable engineering duties with the hiring manager; broaden industry only where skills match.":"Maintain the original industry scope unless the hiring team approves an exception.",
          draft.relocation==="Available"?"Consider additional relocation sourcing markets; confirm support terms.":"Confirm relocation policy and avoid assuming willingness to relocate."
        ].map(x=>h("li",{},x))),
        h("p",{class:"note"},"Current: "+t.base.basis),h("p",{class:"note"},"Alternate: "+t.alt.basis),h("p",{class:"note"},"Employment is reported occupation employment, not an available-candidate count. Work, relocation and adjacent backgrounds change discussion criteria only; no modeled probability or talent-pool multiplier."));
      actions.replaceChildren(btn("Copy alternate comparison",()=>{if(last)copy(["Illustrative hiring trade-offs",...comparisonRows(last).map(x=>x.join(" | ")),"Current: "+last.base.basis,"Alternate: "+last.alt.basis,"Adjacent background discussion: "+(adjacent?"Consider, subject to approval":"Maintain scope"),"Not a fill prediction or verified candidate supply."].join("\n"),status);}),
        btn("Save alternative as new project",()=>{if(!last)return;
          try{const alt=duplicateProject(p);alt.label=(p.label+" (alternate)").slice(0,100);alt.market=marketContext({...p.market,area:draft.area,lvl:draft.level,lo:draft.lo,hi:draft.hi});
            alt.intake.work=draft.work;alt.intake.relocation=draft.relocation;
            // Original entered target may not remain valid under the revised budget. Clear it.
            alt.intake.target=null;
            if(adjacent)alt.intake.flex=(alt.intake.flex+"\nConsider adjacent backgrounds, subject to client approval.").trim().slice(0,1600);
            ctx.store.add(alt);ctx.openProject(alt.id,"intake",`Saved "${alt.label}" as a new project. The original project is unchanged.`);}catch(e){notify(e.message);}},"btn"));
    }catch(e){if(root.isConnected&&seq===rev){result.replaceChildren(h("div",{class:"callout warn"},e.message));actions.replaceChildren();}}
  }
  root.append(section("Hiring trade-off simulator","Compare a hypothetical alternate market, salary and scope against the current intake. The original project is not changed. Save a separate project only when you want to preserve the alternate assumptions.",
    h("div",{class:"fields"},field("Alternate hiring market",selectControl(D.areas.map(a=>[a.id,a.short]),draft.area,v=>fieldChange("area",v)),{cls:"span-2"}),
      field("Alternate experience scope",selectControl(Object.entries(LEVELS).map(([k,v])=>[k,v.label]),draft.level,v=>fieldChange("level",v))),
      field("Alternate annual base from ($)",numberControl(draft.lo,v=>fieldChange("lo",v),{min:1,step:1000,notify})),
      field("Alternate annual base to ($)",numberControl(draft.hi,v=>fieldChange("hi",v),{min:1,step:1000,notify})),
      field("Alternate work arrangement",selectControl(WORK,draft.work,v=>fieldChange("work",v))),
      field("Alternate relocation support",selectControl(RELOCATION,draft.relocation,v=>fieldChange("relocation",v))),
      h("label",{class:"ws-check span-4"},box,"Consider job-related transferable skills from adjacent industries")),status),
    section("Current vs alternate","Recalculated from the installed wage data and selected wage basis. Compare pay references, not candidate availability.",result,actions));
  draw();return root;
}
export function weeklyPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),status=statusLine(),preview=h("div"),saved=h("div"),draft={...defaultWeek(),notes:emptyWeeklyNotes()},fields=h("div");
  let selected=null,current=null;
  function refresh(){
    try{
      const s=selected||captureWeekly(p,{id:"preview",...draft});
      const prior=priorWeekly(s,p.ops.weekly);current=weeklyBrief(p,s,prior);
      preview.replaceChildren(safePreview(current));
    }catch(e){current=null;preview.replaceChildren(h("div",{class:"callout warn"},e.message));}
  }
  function form(){
    fields.replaceChildren(h("div",{class:"fields"},field("Reporting window start",dateControl(draft.start,v=>{draft.start=v;selected=null;refresh();})),
      field("Reporting window end",dateControl(draft.end,v=>{draft.end=v;selected=null;refresh();})),
      ...WEEK_FIELDS.map(([k,l])=>field(l,textControl(draft.notes[k],v=>{draft.notes[k]=v;selected=null;refresh();},{max:600,multiline:true}),{cls:"span-2"}))));
  }
  function drawSaved(){
    const rows=p.ops.weekly.slice().reverse();
    saved.replaceChildren(rows.length?table(["Captured","Contact window","Scope","Cohorts","Actions"],rows.map(s=>[s.captured,s.start+" – "+s.end,(D.occByCode.get(s.scope.occ)?.name||s.scope.occ)+" · "+(area(s.scope.area)?.short||s.scope.area),String(s.cohorts),
      h("div",{class:"btn-row"},btn("View snapshot",()=>{selected=s;refresh();status.textContent="Viewing immutable saved snapshot from "+s.captured+".";}),btn("Delete snapshot",()=>{if(window.confirm("Delete this saved weekly snapshot? The recruiting cohorts remain unchanged.")){p.ops.weekly=p.ops.weekly.filter(x=>x.id!==s.id);if(selected?.id===s.id)selected=null;ctx.touch(p);drawSaved();refresh();}}))])):h("p",{class:"muted"},"No saved weekly snapshots. Capture one to compare with a future reporting date."));
  }
  root.append(section("Weekly client progress report","Capture cumulative recorded outcomes as of today. The reporting window counts only first-contact cohorts wholly inside that window. Later-stage event dates are not stored in the funnel, and changes between snapshots may reflect edits rather than new activity.",
    fields,h("div",{class:"btn-row"},btn("Preview current search update",()=>{selected=null;refresh();notify("Draft preview.");}),btn("Save weekly snapshot",()=>{try{
      if(p.ops.weekly.length>=OPS_LIMITS.weekly)throw new Error("Weekly snapshot limit reached. Export or delete an older report first.");
      const snap=captureWeekly(p,{id:newId(),...draft});p.ops.weekly.push(snap);ctx.touch(p);selected=snap;drawSaved();refresh();status.textContent="Saved as-of snapshot. Future cohort edits will not change captured counts. Branding and comparisons use current settings and remaining saved snapshots.";
    }catch(e){status.textContent=e.message;}},"btn")),status,
    h("p",{class:"note"},"Only explicitly entered client-approved notes are included. Avoid personal details and sensitive business information. Review preview before sharing.")),
    section("Saved client updates","Select a prior snapshot to reprint it. An earlier same-scope snapshot is used for net-change comparisons; today's draft is never treated as historical evidence.",saved),
    section("Client-ready preview","Outputs share only the displayed report fields; private intake notes, offer observations, candidate evaluations, margins and employer records are excluded.",preview,reportActions(()=>current,status,"weekly-search-update","weekly update")));
  const notify=m=>status.textContent=m;
  form();drawSaved();refresh();return root;
}
export function bottleneckPanel(p,ctx){
  const root=h("div",{class:"ws-panels"},section("Search bottleneck diagnostics","Loading comparable historical cohorts…"));
  (async()=>{try{
    const c=await cohortSnapshot(p);if(!root.isConnected||!ctx.isActive(p.id))return;
    const r=bottlenecks(p,ctx.store.state.projects,c);
    const rowData=r.transitions.map(t=>[t.stage,t.n+" / "+t.d+" · "+fmtRate(t.r),t.pn+" / "+t.pd+" · "+fmtRate(t.pr),t.delta==null?"—":(t.delta>=0?"+":"")+(t.delta*100).toFixed(1)+" pp",t.state,t.action]);
    root.replaceChildren(section("Search bottleneck diagnostics","Review observed stage-to-stage conversion against other projects with the exact same benchmark context, not industry averages or expected fill rates.",
      h("div",{class:"ws-metrics"},metric("Eligible project cohorts",String(r.own)),metric("Other comparable cohorts",String(r.peers)),metric("Excluded project cohorts",String(r.excluded)),metric("Review flags",String(r.transitions.filter(x=>x.state==="Review lower observed rate").length))),
      !r.key?h("div",{class:"callout warn"},"No exact comparable context: specify work/engagement and ensure local wage evidence is available."):null,
      r.overlaps?h("div",{class:"callout warn"},"Comparable date windows overlap across projects. Unique prospects may overlap too; comparisons are descriptive, not independent samples."):null,
      table(["Stage transition","Project observation","Other projects","Difference","Flag","Discussion question"],rowData),
      h("p",{class:"note"},"A review flag requires at least two cohorts and 30 stage-entry observations in each sample plus a project rate at least 10 percentage points below the other projects. These are display heuristics, not validated statistical or causal thresholds. Observed stage losses may reflect selection, timing, or other factors. No stage is automatically assigned a cause."),
      btn("Export bottleneck diagnostics (internal CSV)",()=>downloadCsv("search-bottleneck-review.csv",[["Stage","Project numerator","Project denominator","Other numerator","Other denominator","Difference","Flag","Discussion"],...r.transitions.map(t=>[t.stage,t.n,t.d,t.pn,t.pd,t.delta,t.state,t.action])]))));
  }catch(e){if(root.isConnected)root.replaceChildren(section("Search bottleneck diagnostics","Could not prepare observations: "+e.message));}})();return root;
}
