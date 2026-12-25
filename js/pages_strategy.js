// Search strategy: intake, wage levers, geographic screen, employer research and comparison.
import { D, employers, area as areaOf } from "./data.js";
import { money, pctLabel } from "./math.js";
import { h, field, numberInput, num, seg, table, cell, kpis, pill } from "./ui.js";
import { model, modelNotes, basisLine, pageLink } from "./model.js";
import { scaffold, nextSteps } from "./pages_core.js";
import { stageSearchProject } from "./workspace_handoff.js";
import { stageStrategy, clearStrategyHandoff } from "./strategy_handoff.js";
import { MODES, JD_LIMIT, SCENARIO_LIMIT, analyzeDescription, starterBoolean, budgetPlan, rankMarkets,
  filterEmployers, buildSnapshot, planBrief, csvEncode } from "./strategy.js";

// Explicitly tab-memory only. Nothing from the intake, scenario targets, Boolean selections
// or snapshots is read from or written to URLs, storage, analytics or external services.
let intakeText="", intakeAnalysis=null, selectedSkills=new Set();
const settings={ target:null, mode:null, minEmployment:100, radius:60 };
let snapshots=[], nextSnapshot=1;

// Explicit consultant-workspace action. No project ID/name or notes go into URLs;
// the user is warned before replacing the previous private intake draft.
export function loadProjectStrategyDraft(project) {
  const i=project.intake || {};
  const n=Number(i.target);
  settings.target=Number.isFinite(n)&&n>0&&n<=10000000?n:null;
  settings.mode=i.work==="Remote"?"remote":i.work==="On-site"||i.work==="Hybrid"?"local":"explore";
  settings.minEmployment=100;settings.radius=60;
  intakeText=[i.mustHave?"Required qualifications:\n"+i.mustHave:"",i.preferred?"Preferred qualifications:\n"+i.preferred:""].filter(Boolean).join("\n\n").slice(0,JD_LIMIT);
  intakeAnalysis=null;selectedSkills.clear();
}


const formatInt=n=>n==null?"—":Math.round(n).toLocaleString("en-US");
const formatMoney=n=>n==null?"—":money(n);
const gapText=n=>n==null?"Unavailable":n<0.01?"Meets reference":money(n)+" below";
const scopeLabel=id=>areaOf(id)?.short || "Selected metro";
const rangeLabel=b=>b ? b[0]===b[1]?money(b[0]):money(b[0])+"–"+money(b[1]) : "Not entered";
function btn(label,action,cls="btn ghost small") { return h("button",{class:cls,type:"button",onclick:action},label); }
function download(filename, text, type="text/plain;charset=utf-8") {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=h("a",{href:url,download:filename});
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function copyText(text,status) {
  try { await navigator.clipboard.writeText(text); status.textContent="Copied."; }
  catch { window.prompt("Copy this text",text); status.textContent="Copy dialog opened."; }
}
function select(options,value,onChange) {
  return h("select",{onchange:e=>onChange(e.currentTarget.value)},options.map(([v,l])=>h("option",{value:v,selected:v===value},l)));
}
function intakePanel(params, refresh) {
  const output=h("div",{class:"intake-output","aria-live":"polite"});
  const status=h("p",{class:"note",role:"status"});
  const ta=h("textarea",{maxlength:JD_LIMIT,rows:6,placeholder:"Paste duties, required qualifications and preferred qualifications. Remove personal or confidential information first.",autocomplete:"off"});
  ta.value=intakeText;
  function draw() {
    output.replaceChildren();
    if (!intakeAnalysis) return;
    const a=intakeAnalysis;
    output.append(h("h3",{},"Review suggested occupations"),
      h("p",{class:"note"},"Matches use a curated title/duty vocabulary and the existing title mappings, not an AI classification or a validated O*NET skills model. Review the duties before changing the benchmark."));
    if (!a.suggestions.length) output.append(h("div",{class:"callout warn"},"No supported occupation matched clearly. Choose the occupation manually; do not force a benchmark."));
    else output.append(h("div",{class:"strategy-match-list"},a.suggestions.map(s=>h("div",{class:"strategy-match"},
      h("div",{},h("h4",{},s.name),h("p",{class:"note"},s.code+" · "+(s.titleEvidence?"Title clue present":"Duty clues only")),
        s.titles.length?h("p",{class:"small"},"Title clues: "+s.titles.join(", ")):null,
        s.duties.length?h("p",{class:"small"},"Duty clues: "+s.duties.join(", ")):null),
      btn("Use this benchmark",()=>{
        if(s.code===params.occ) { status.textContent="This occupation is already selected."; return; }
        // Private intake and plan settings remain in this tab; the link contains only market context.
        location.hash=pageLink("strategy",{...params,occ:s.code,title:"",cmp:"",ind:""});
      })))));
    output.append(h("h3",{},"Requirements to confirm"),
      h("p",{class:"note"},"Required/preferred labels reflect explicit words or section headings only. Mixed or negated language is marked Review. No requirement is automatically enforced."));
    if(!a.signals.length) output.append(h("p",{class:"muted"},"No curated requirement signals found. Review the original description with the client."));
    else output.append(h("div",{class:"strategy-match-list"},a.signals.map(s=>h("div",{class:"strategy-signal"},
      h("h4",{},s.label),h("div",{class:"strategy-tags"},s.matches.map(m=>h("span",{class:"strategy-tag "+(m.kind==="Required"?"required":"")},m.term+" · "+m.kind))),
      h("p",{class:"small"},s.question)))));
  }
  ta.addEventListener("input",()=>{
    intakeText=ta.value;
    if(intakeAnalysis){intakeAnalysis=null;selectedSkills.clear();output.replaceChildren();refresh({});}
    status.textContent=ta.value.trim()?"Description edited; analyze when ready.":"";
  });
  const clear=()=>{ta.value="";intakeText="";intakeAnalysis=null;selectedSkills.clear();status.textContent="Intake cleared from tab memory.";draw();};
  const actions=h("div",{class:"btn-row"},
    btn("Analyze description",()=>{
      if(!ta.value.trim()){status.textContent="Paste a description first.";return;}
      intakeText=ta.value.slice(0,JD_LIMIT);
      intakeAnalysis=analyzeDescription(intakeText,D.meta);
      selectedSkills.clear();status.textContent="Analysis complete. Review the suggested mappings below.";draw();refresh({});
    },"btn"),
    btn("Clear intake",()=>{clear();refresh({});}));
  draw();
  const panel=h("details",{class:"more strategy-intake",open:Boolean(intakeText)},
    h("summary",{},"Optional: analyze a job description"),
    h("p",{class:"note"},"Text and extracted terms stay in this tab's memory until cleared or reloaded. They are excluded from links, saved comparisons and client briefs."),
    field("Job description",ta),actions,status,output);
  panel.clearIntake=clear;return panel;
}
function strategyInputs(params,onChange) {
  settings.mode ||= params.area==="99"?"explore":"local";
  const lo=numberInput(params.lo,{placeholder:"e.g. 105000"}),hi=numberInput(params.hi,{placeholder:"e.g. 140000"});
  const target=numberInput(settings.target,{placeholder:"Range midpoint if blank"});
  const min=numberInput(settings.minEmployment,{step:50,min:1}),radius=numberInput(settings.radius,{step:5,min:1});
  min.max="1000000";radius.max="500";target.max="10000000";
  [lo,hi].forEach(i=>{i.max="10000000";i.addEventListener("change",()=>{
    for(const f of [lo,hi]) {const n=num(f);f.value=n>0&&n<=10000000?Math.round(n):"";}
    onChange({lo:num(lo)||"",hi:num(hi)||""});
  });});
  target.addEventListener("change",()=>{
    const v=num(target);settings.target=v>0&&v<=10000000?v:null;target.value=settings.target??"";onChange({});
  });
  min.addEventListener("change",()=>{settings.minEmployment=Math.max(1,Math.min(1000000,Math.round(num(min)||100)));min.value=settings.minEmployment;onChange({});});
  radius.addEventListener("change",()=>{settings.radius=Math.max(1,Math.min(500,Math.round(num(radius)||60)));radius.value=settings.radius;onChange({});});
  const mode=select(Object.entries(MODES),settings.mode,v=>{settings.mode=v;radius.disabled=v!=="local";onChange({});});
  radius.disabled=settings.mode!=="local";
  const intake=intakePanel(params,onChange);
  const resetStatus=h("span",{class:"note",role:"status"});
  return h("div",{class:"strategy-inputs"},
    intake,
    h("h2",{class:"strategy-section-title"},"Search constraints"),
    h("div",{class:"fields"},
      field("Proposed base salary from ($)",lo),field("To ($)",hi),field("Expected hiring salary ($)",target,{hint:"(private, optional)"}),
      field("Sourcing scope",mode),
      field("Minimum metro employment",min,{hint:"(reported jobs, not candidates)"}),
      field("Center-to-center radius (mi)",radius,{hint:"(on-site / hybrid only)"}),
      h("div",{class:"span-2 strategy-reset"},btn("Clear private salary target",()=>{target.value="";settings.target=null;onChange({});}))),
    h("div",{class:"btn-row strategy-actions"},btn("Clear private strategy workspace",()=>{
      intake.clearIntake();snapshots=[];nextSnapshot=1;clearStrategyHandoff();
      settings.target=null;settings.mode=params.area==="99"?"explore":"local";settings.minEmployment=100;settings.radius=60;
      target.value="";mode.value=settings.mode;min.value=100;radius.value=60;radius.disabled=settings.mode!=="local";
      resetStatus.textContent="Private intake, target and saved comparisons cleared. Market context and proposed range retained.";onChange({});
    }),resetStatus),
    h("p",{class:"note"},"The expected hiring salary is the realistic search target, not the approved ceiling. Without a salary or range the tool uses an illustrative benchmark, never a presumed client budget."));
}
function marketTable(rows,mode) {
  const headers=["Metro","Reported employment","Wage percentile","Assumed reference","Gap to reference","Concentration"];
  if(mode==="local"||mode==="relocation") headers.push("Center distance");
  return table(headers,rows.map(r=>[
    r.name,cell(formatInt(r.employment),r.employment),cell(pctLabel(r.rank),r.rank.pct??(r.rank.direction==="above"?r.rank.bound+0.5:r.rank.direction==="below"?r.rank.bound-0.5:null)),cell(money(r.reference),r.reference),
    cell(pill(gapText(r.gap),r.aligned?"good":"warn"),r.gap),cell(r.lq==null?"—":r.lq.toFixed(2)+"×",r.lq),
    ...(["local","relocation"].includes(mode)?[cell(r.distance==null?"—":formatInt(r.distance)+" mi",r.distance)]:[])
  ]),{numCols:[1,2,3,4,5,6],sortable:true});
}
function marketPanel(result,s) {
  const out=h("div",{class:"card"});
  out.append(h("h2",{},"Where to source"),
    h("p",{class:"muted small"}, "Filter by reported employment. Markets meeting P"+s.referencePct+" come first, largest employment first; below-reference markets are ordered by smallest pay gap. This is a screening order, not a prediction of candidate responsiveness."));
  if(result.blocked) {out.append(h("div",{class:"callout warn"},result.blocked));return out;}
  if(!result.rows.length) {out.append(h("div",{class:"callout warn"},"No metros meet these filters. Try a lower employment floor or, for local sourcing, a wider radius. This does not prove there are no candidates."));return out;}
  const top=result.rows.slice(0,3);
  out.append(h("div",{class:"grid cols-3 strategy-market-top"},top.map(r=>h("div",{class:"strategy-market"},
    h("h3",{},r.name),pill(r.aligned?"Meets wage reference":"Below wage reference",r.aligned?"good":"warn"),
    h("div",{class:"strategy-market-number"},formatInt(r.employment)),
    h("p",{class:"note"},"Reported occupation employment"),
    h("p",{class:"small"},r.aligned?"Comparison pay: "+money(s.target):"Reference gap: "+money(r.gap)),
    h("a",{href:pageLink("price",{occ:s.marketParams.occ,title:s.marketParams.title,cmp:s.marketParams.cmp,area:r.id,ind:s.marketParams.ind,lvl:s.marketParams.lvl,basis:s.marketParams.basis,g:s.marketParams.g},{includeBand:false})},"Review market benchmark →")))));
  const region=h("div",{class:"strategy-table"},marketTable(result.rows.slice(0,12),s.mode));
  let expanded=false;
  const more=btn("Show all "+result.rows.length+" markets",e=>{
    expanded=!expanded;region.replaceChildren(marketTable(expanded?result.rows:result.rows.slice(0,12),s.mode));
    e.currentTarget.textContent=expanded?"Show first 12":"Show all "+result.rows.length+" markets";
    e.currentTarget.setAttribute("aria-expanded",String(expanded));
  });
  more.setAttribute("aria-expanded","false");
  const actions=h("div",{class:"btn-row strategy-actions"},result.rows.length>12?more:null,btn("Export filtered markets (CSV)",()=>{
    download("sourcing-markets.csv",csvEncode([["Metro","Mode","Employment","Comparison salary","Wage percentile","Reference percentile","Reference wage","Gap","Concentration","Center distance miles","Source year","Wage basis","Employment floor","Radius miles"],
      ...result.rows.map(r=>[r.name,MODES[s.mode],r.employment,s.target,pctLabel(r.rank),s.referencePct,Math.round(r.reference),Math.round(r.gap),r.lq,r.distance,s.sourceYear,s.basis,s.minEmployment,s.mode==="local"?s.radius:null])]),"text/csv;charset=utf-8");
  }));
  out.append(region,actions,h("p",{class:"note"},s.mode==="local"?"Distances are between metro centers, not driving times, ZIP-level commute estimates or guaranteed candidate travel.":s.mode==="relocation"?"Relocation screening compares origin-market wages with the proposed destination salary. It does not adjust for buying power or willingness to move. Use Compare locations for that analysis.":s.mode==="remote"?"Confirm employer-approved remote states, time zones, and location-based salary policy before outreach.":"This is market exploration, not a remote or relocation assumption."));
  return out;
}
function employerPanel(e,params) {
  const card=h("div",{class:"card"});
  let scope=params.area==="99"?"99":params.area,query="",min=1,include=false;
  const results=h("div",{class:"strategy-table","aria-live":"polite"});
  const scopeSelect=select(params.area==="99"?[["99","National filings"]]:[[params.area,scopeLabel(params.area)+" filings"],["99","National filings"]],scope,v=>{scope=v;draw();});
  const q=h("input",{type:"search",placeholder:"Employer or filed title",autocomplete:"off",oninput:event=>{query=event.currentTarget.value;draw();}});
  const minInput=numberInput(1,{step:1,min:1});minInput.addEventListener("change",()=>{min=Math.max(1,Math.round(num(minInput)||1));minInput.value=min;draw();});
  const staff=h("input",{type:"checkbox",onchange:event=>{include=event.currentTarget.checked;draw();}});
  function rows(){return filterEmployers(e.rows,{area:scope,query,minFilings:min,includeStaffing:include});}
  function draw(){
    const data=rows(), filings=data.reduce((sum,r)=>sum+Number(r.filings),0);
    results.replaceChildren(h("p",{class:"note"},data.length+" employer records · "+formatInt(filings)+" filings matching filters · showing up to 12."),
      h("div",{},data.length===0?h("div",{class:"callout warn"},"No matching filed records in this scope. Different filters or national scope may help. This is not evidence of no employers or hiring."):
      [filings<20||data.length<5?h("div",{class:"callout warn"},"Limited sample. Treat these as research leads only."):null,
      table(["Employer","Filings","Median filed wage","Common filed title"],data.slice(0,12).map(r=>[r.employer,cell(formatInt(r.filings),r.filings),cell(formatMoney(r.median),r.median),r.title]),{numCols:[1,2],sortable:true})]));
  }
  card.append(h("h2",{},"Employer research leads"),
    ((e.available===false?h("div",{class:"callout warn"},"The employer file for this occupation is missing or could not be loaded. The absence of displayed filings is not a market finding."):null)??""),
    h("p",{class:"note"},"DOL wage filings · "+e.period+". Not verified openings, actual hires, or direct competitors. Staffing flags are heuristic. Research each employer before outreach."),
    h("div",{class:"fields"},field("Filing scope",scopeSelect,{cls:"span-2"}),field("Filter employers or filed titles",q),field("Minimum filings",minInput),
      h("label",{class:"strategy-check span-4"},staff,"Include likely staffing and IT-services firms")),
    results,h("div",{class:"btn-row strategy-actions"},btn("Export filtered employer leads (CSV)",()=>{
      download("employer-research-leads.csv",csvEncode([["Employer","Scope","Filings","Median filed wage","Common filed title","Staffing flag","LCA period"],
        ...rows().map(r=>[r.employer,scopeLabel(scope),r.filings,r.median,r.title,r.staffing?"Likely staffing":"Not flagged",e.period])]),"text/csv;charset=utf-8");
    })));
  draw();return card;
}
function booleanPanel(code) {
  const choice=h("div",{class:"strategy-tags"}), status=h("p",{class:"note",role:"status"}),text=h("textarea",{rows:3,"aria-label":"Editable Boolean query"});
  const terms=[...new Set((intakeAnalysis?.signals||[]).filter(s=>["CAD / design tools","Simulation / analysis","Controls / electrical","Manufacturing / quality","Construction / project tools"].includes(s.label)).flatMap(s=>s.matches.map(m=>m.term)))];
  const available=new Set(terms);
  selectedSkills=new Set([...selectedSkills].filter(s=>available.has(s)));
  function generate(){text.value=starterBoolean(code,D.meta,[...selectedSkills]);}
  function draw(){
    choice.replaceChildren(...terms.map(t=>{
      const check=h("input",{type:"checkbox",onchange:e=>{
        if(e.currentTarget.checked){if(selectedSkills.size<4)selectedSkills.add(t);else e.currentTarget.checked=false;}else selectedSkills.delete(t);
        generate();draw();
      }});
      check.checked=selectedSkills.has(t);check.disabled=selectedSkills.size>=4&&!check.checked;
      return h("label",{class:"strategy-check strategy-option"},check,t);
    }));
  }
  draw();generate();
  return h("div",{class:"card"},h("h2",{},"Starter sourcing query"),
    h("p",{class:"note"},"Title synonyms are generated from the selected occupation. Optionally add up to four recognized technical terms (OR alternatives). Keep the query broad initially; validate syntax in your sourcing platform."),
    terms.length?h("div",{},h("h3",{},"Optional technical terms from intake"),choice):h("p",{class:"muted small"},"Analyze a job description to surface optional skill keywords."),
    text,h("div",{class:"btn-row strategy-actions"},btn("Copy Boolean query",()=>copyText(text.value,status)),btn("Regenerate query",()=>{generate();status.textContent="Query reset from selections."; })),status);
}
function scenarioPanel(current) {
  const region=h("div",{class:"card"}), status=h("p",{class:"note",role:"status"});
  function draw(){
    const list=[{id:0,...current},...snapshots];
    region.replaceChildren(h("h2",{},"Compare search scenarios"),
      h("p",{class:"note"},"Save up to "+SCENARIO_LIMIT+" snapshots while you adjust salary, location or experience. Snapshots are tab-memory only, contain no job description, and reset on reload."),
      h("div",{class:"btn-row strategy-actions"},
        btn("Save current scenario",()=>{
          if(snapshots.length>=SCENARIO_LIMIT){status.textContent="Four snapshots saved. Remove one to add another.";return;}
          snapshots.push({...current,id:nextSnapshot++});status.textContent="Scenario saved.";draw();
        },"btn"),
        snapshots.length?btn("Clear saved scenarios",()=>{snapshots=[];status.textContent="Saved scenarios cleared.";draw();}):null,
        btn("Export comparison (CSV)",()=>{
          download("search-scenarios.csv",csvEncode([["Scenario","Role","Requested market","Wage benchmark geography","Industry","Level","Wage basis","Proposed range","Comparison salary","Salary basis","Reference percentile","Reference pay","Gap","Sourcing scope","Employment floor","Radius miles","Qualifying metros","Aligned metros"],
            ...list.map(s=>[s.id?"Scenario "+s.id:"Current",s.title,s.requestedLabel,s.location,s.industry,s.level,s.basis,rangeLabel(s.budget),Math.round(s.target||0)||null,s.targetBasis,s.referencePct,s.reference==null?null:Math.round(s.reference),s.gap==null?null:Math.round(s.gap),MODES[s.mode],s.minEmployment,s.mode==="local"?s.radius:null,s.markets,s.aligned])]),"text/csv;charset=utf-8");
        })),
      status,
      table(["Scenario","Market & role","Scope / level","Target salary","Reference pay","Gap","Aligned markets","Action"],list.map(s=>[
        s.id?"Scenario "+s.id:"Current",
        h("div",{},h("strong",{},s.requestedLabel),h("div",{class:"note"},s.title+(s.fallback?" · national wage fallback":""))),
        h("div",{},MODES[s.mode],h("div",{class:"note"},s.level+" · "+s.industry),h("div",{class:"note"},s.wageMode+" · May "+s.sourceYear)),
        h("div",{},formatMoney(s.target),h("div",{class:"note"},s.targetBasis),s.outside?h("div",{class:"note"},"Outside proposed range"):null),
        formatMoney(s.reference),gapText(s.gap),s.markets==null?"Not evaluated":s.aligned+" / "+s.markets,
        s.id?btn("Remove",()=>{snapshots=snapshots.filter(x=>x.id!==s.id);status.textContent="Scenario removed.";draw();}):"—"
      ]),{numCols:[3,4,5,6]}),
      h("p",{class:"note"},"Counts depend on each scenario’s role, wage basis, scope and filters; compare like-for-like before drawing conclusions."));
  }
  draw();return region;
}
function briefPanel(s,params) {
  const text=planBrief(s,{requestedLabel:s.requestedLabel});
  const status=h("p",{class:"note",role:"status"});
  return h("div",{class:"card"},h("h2",{},"Client discussion brief"),
    h("p",{class:"note"},"Preview before sharing. Includes entered pay assumptions and market results; excludes raw job descriptions, skill selections, employer records and saved scenarios."),
    h("details",{class:"more"},h("summary",{},"Preview client-ready summary"),h("pre",{class:"strategy-preview"},text)),
    h("div",{class:"btn-row strategy-actions"},btn("Copy discussion brief",()=>copyText(text,status),"btn"),btn("Download text brief",()=>download("client-search-brief.txt",text)),
      btn("Open report with sourcing strategy",()=>{
        if(!stageStrategy(params,s)){status.textContent="Enter a proposed pay range before adding the strategy to a client report.";return;}
        location.hash=pageLink("report",params);
      }),
      btn("Open report without strategy",()=>{clearStrategyHandoff();location.hash=pageLink("report",params);}),
      btn("Save search as new workspace project",()=>{
        if(!window.confirm("Create a project with the selected market, proposed range and entered private salary target? The raw job description and previous scenario snapshots will not be copied. The workspace's existing local-saving setting applies."))return;
        stageSearchProject(params,{target:s.targetBasis==="Entered search target"?s.target:null,mode:s.mode});
        location.hash=pageLink("workspace",params,{includeBand:false});
      })),
    h("p",{class:"note"},"Adding the sourcing strategy to the PDF explicitly includes your entered comparison salary and top three screened metros. It is staged only for the matching search context. Adding a report to a combined report saves that reviewed section in tab session storage."),status);
}

export function strategy(app,params) {
  scaffold(app,{id:"strategy",title:"Build a search strategy",sub:"Turn a role benchmark into a practical client intake, compensation decision and sourcing plan. Compare alternate search scenarios before committing to the brief.",params,
    extra:onChange=>strategyInputs(params,onChange),
    render:async()=>{
      // Capture the input state before async data loads. The scaffold ignores superseded renders.
      const request={...params}, cfg={...settings};
      const m=await model(request);
      const b=budgetPlan(m.row,m.factor,{lo:request.lo,hi:request.hi,target:cfg.target,level:request.lvl});
      const marketResult=rankMarkets(m.rows,D.areaById,{mode:cfg.mode,destination:request.area,minEmployment:cfg.minEmployment,radius:cfg.radius,target:b.working,pct:b.pct,factor:m.factor});
      const s={...buildSnapshot({model:m,params:request,budget:b,marketResult,mode:cfg.mode,minEmployment:cfg.minEmployment,radius:cfg.radius,sourceYear:D.meta.year,basis:basisLine(m)}),
        requestedLabel:scopeLabel(request.area),wageMode:m.ag.basis==="published"?"Unaged BLS":m.ag.basis==="manual"?"Manual aging":"ECI estimate",
        marketParams:Object.fromEntries(["occ","title","cmp","area","ind","lvl","basis","g"].map(k=>[k,request[k]]))};
      const topCard=h("div",{class:"card strategy-answer"},h("div",{class:"strategy-answer-head"},
        h("div",{},h("p",{class:"note"},"COMPENSATION DECISION"),h("h2",{},m.title+" · "+s.requestedLabel)),
        b.gap==null?pill("Reference unavailable","warn"):b.illustrative?pill("Illustrative only","neutral"):b.outside?pill("Outside range","warn"):pill(b.gap<0.01?"Meets assumed reference":"Below assumed reference",b.gap<0.01?"good":"warn")),
        ...modelNotes(m),
        kpis([["Comparison salary",formatMoney(b.working),b.basis],["Reference",formatMoney(b.reference),"Assumed P"+b.pct+" · "+m.lvl.label],
          ["Pay gap",b.gap==null?"—":money(b.gap),"To assumed reference"],["Aligned markets",s.markets==null?"—":s.aligned+" / "+s.markets,"Filtered metros, not candidates"]]),
        h("p",{},"Proposed base range: "+rangeLabel(b.band)+(b.percentile?" · Comparison salary "+b.percentile.phrase+".":".")),
        b.outside?h("div",{class:"callout warn"},"The entered search target is outside the proposed pay band. Confirm approval before using it in outreach."):null,
        b.illustrative?h("div",{class:"callout"},"No salary or range entered. The comparison uses an illustrative "+m.lvl.label.toLowerCase()+" reference so you can explore; enter the client's actual numbers to assess constraints."):null,
        h("p",{class:"note"},basisLine(m)+" Reference is the midpoint of the assumed experience-level percentile band, or median for any level. It is not observed pay by years of experience."));
      const decisions=h("div",{class:"card"},h("h2",{},"What to discuss with the client"),
        h("div",{class:"strategy-decision-grid"},
          h("div",{},h("h3",{},"Compensation"),h("p",{},b.reference==null?"The reference is unavailable; gather more comparable wage evidence.":b.gap>=0.01?"Discuss moving the realistic search target toward "+money(b.roundedReference)+" (rounded up to assumed reference), or revise the role's scope.":"Confirm the realistic hiring target versus the approved ceiling; competitive wages do not guarantee a fill."),
            b.ceilingGap!=null&&b.ceilingGap>=0.01?h("p",{class:"note"},"Even the range ceiling is "+money(b.ceilingGap)+" below the assumed reference."):null),
          h("div",{},h("h3",{},"Geography"),h("p",{},marketResult.blocked|| (marketResult.rows.length===0?"No market passes the current filters. Test widening the geographic scope or lowering the employment threshold.":s.aligned===0?"None of the screened metros meet the wage reference; test pay or scope changes.":"Start with the top aligned markets, then verify commute, relocation or remote policy."))),
          h("div",{},h("h3",{},"Requirements"),h("p",{},"Separate non-negotiable credentials and essential duties from software, adjacent industries and experience that can be taught."))));
      let e;
      try { e=await employers(m.code); } catch {e={period:D.meta.lca_period,rows:[],available:false};}
      return [topCard,decisions,marketPanel(marketResult,s),booleanPanel(m.code),employerPanel(e,request),scenarioPanel(s),briefPanel(s,request),nextSteps(request,"strategy")];
    }});
}
