import {D,area,occ} from "./data.js";
import {LEVELS} from "./math.js";
import {fmtMoney,localToday} from "./workspace_calc.js";
import {scopeOf,sameScope,scopeLabel} from "./workspace_ops.js";
import {newId,serializeBundle} from "./workspace_store.js";
import {MAX_MARKETS,MAX_BENCHMARKS,MAX_PACKS,VACANCY_FIELDS,PACK_SECTIONS,defaultVacancy,saveVacancy,vacancyMath,vacancyBrief,sensitivity,sensitivityBrief,marketShortlist,marketShortlistBrief,makeBenchmark,compareBenchmark,decisionPack,sanitizePacket} from "./workspace_decisions.js";
import {safePreview,reportActions} from "./workspace_search_ops.js";
import {h,field,btn,statusLine,selectControl,numberControl,section,metric,table,downloadCsv,numText,signedMoney} from "./workspace_ui.js";
const ceilingOf=p=>{const a=[p.market.lo,p.market.hi].filter(x=>Number.isFinite(x)&&x>0);return a.length?Math.max(...a):null;};
const checkbox=(text,fn,checked=false)=>{const input=h("input",{type:"checkbox",onchange:e=>fn(e.currentTarget.checked)});input.checked=checked;return h("label",{class:"ws-check"},input,text);};
const waiting=()=>h("p",{class:"note"},"Loading installed wage evidence…");
const no=(x)=>x==null?"—":String(x);
export function sensitivityPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),region=h("div"),preview=h("div"),status=statusLine();
  let ceiling=ceilingOf(p),step=5000,current=null,rev=0;
  const notify=m=>status.textContent=m;
  async function refresh(){
    const seq=++rev;current=null;preview.replaceChildren();region.replaceChildren(waiting());
    if(ceiling==null||step==null){region.replaceChildren(h("p",{class:"muted"},"Enter an annual salary ceiling and test increment."));return;}
    try{
      const r=await sensitivity(p,ceiling,step);
      if(!root.isConnected||!ctx.isActive(p.id)||seq!==rev)return;
      current=sensitivityBrief(p,r);
      region.replaceChildren(h("div",{class:"ws-metrics"},r.levels.map(l=>metric(l.label+" assumed reference",fmtMoney(l.reference),"P"+l.pct+(r.fallback?" · national fallback":"")))),
        r.fallback?h("div",{class:"callout warn"},"Local wage evidence unavailable. National comparator shown; local ranks and gaps suppressed."):"",
        r.contract?h("div",{class:"callout warn"},"Annual wage comparator only; annual shortfalls and ranks are suppressed for hourly contract engagements."):"",
        table(["Tested annual ceiling","Approximate wage rank",...r.levels.map(l=>l.label+" shortfall")],r.rows.map(x=>[fmtMoney(x.pay),x.phrase,...x.gaps.map(fmtMoney)])),
        h("p",{class:"note"},r.basis),h("p",{class:"note"},"The rows are baseline − increment, baseline, baseline + increment and baseline + two increments; positive ceilings only. Shortfalls are descriptive differences, not fill probabilities or salary prescriptions."));
      preview.replaceChildren(safePreview(current));
    }catch(e){if(root.isConnected&&seq===rev)region.replaceChildren(h("div",{class:"callout warn"},e.message));}
  }
  root.append(section("Salary sensitivity matrix","Show the effect of a specified salary ceiling across four assumed experience references without changing the project assumptions.",
    h("div",{class:"fields"},field("Test annual salary ceiling ($)",numberControl(ceiling,v=>{ceiling=v;refresh();},{min:1,step:1000,notify})),
      field("Illustrative salary increment ($)",numberControl(step,v=>{step=v;refresh();},{min:1,step:1000,notify}))),region,status),
    section("Client comparison preview","The selected ceiling and benchmark assumptions appear in the report; the private expected target does not.",preview,reportActions(()=>current,status,"salary-sensitivity","salary comparison"),
      btn("Prepare decision pack with this comparison",()=>{if(!current){notify("Prepare the comparison preview first.");return;}ctx.openProject(p.id,"decisionpack",{sensitivityInputs:{ceiling,step}});},"btn")));
  refresh();return root;
}
export function sourcingMarketsPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),results=h("div"),selected=h("div"),preview=h("div"),status=statusLine();
  const options=D.areas.filter(a=>a.id!==p.market.area).map(a=>[a.id,a.short]);
  let picked=options[0]?.[0]||"",current=null,rev=0;
  function displaySelections(){
    selected.replaceChildren(p.decision.markets.length?h("div",{class:"btn-row"},p.decision.markets.map(a=>h("div",{class:"ws-selection-chip"},h("span",{},area(a)?.short||a),btn("Remove "+(area(a)?.short||a),()=>{p.decision.markets=p.decision.markets.filter(x=>x!==a);ctx.touch(p);displaySelections();refresh();})))):h("p",{class:"muted"},"No alternate markets saved."));
  }
  async function refresh(){
    const seq=++rev;current=null;results.replaceChildren(waiting());preview.replaceChildren();
    try{
      const r=await marketShortlist(p,p.decision.markets);
      if(!root.isConnected||!ctx.isActive(p.id)||seq!==rev)return;
      current=marketShortlistBrief(p,r);
      results.replaceChildren(table(["Hiring / sourcing market","Wage source","Median / reference","Ceiling shortfall","Reported employment","Center distance","Price index"+(r.rppYear?" ("+r.rppYear+")":"")],r.records.map(x=>[
        x.location,x.fallback?"National fallback":x.sourceArea,fmtMoney(x.median)+" / "+fmtMoney(x.reference),fmtMoney(x.gap),numText(x.emp),x.dist==null?"—":Math.round(x.dist)+" mi",no(x.rpp)])),
        ((r.records.some(x=>x.fallback)?h("div",{class:"callout warn"},"Some areas lack a published wage row; national comparators are shown and local gap/employment suppressed."):null)??""),
        ((r.contract?h("div",{class:"callout warn"},"Annual comparators only; contract wage shortfalls are suppressed."):null)??""),
        h("p",{class:"note"},"Proposed annual ceiling/comparator: "+fmtMoney(r.ceiling)+". Employment is not available candidates. Distances are approximate metro-center straight-line distances, not commutes. Price index is bundled BEA RPP, not a personal budget."),
        r.records.map(x=>h("p",{class:"note"},x.location+": "+x.basis)));
      preview.replaceChildren(safePreview(current));
    }catch(e){if(root.isConnected&&seq===rev)results.replaceChildren(h("div",{class:"callout warn"},e.message));}
  }
  root.append(section("Curated sourcing market shortlist","Keep the hiring market and up to five alternate sourcing markets together. The saved list recalculates for the current project role; it is not an automatic target ranking.",
    h("div",{class:"fields"},field("Alternate sourcing market",selectControl(options,picked,v=>picked=v),{cls:"span-2"}),h("div",{class:"btn-row"},btn("Add sourcing market",()=>{
      if(!picked||p.decision.markets.includes(picked)||picked===p.market.area){status.textContent="Choose a different, unsaved market.";return;}
      if(p.decision.markets.length>=MAX_MARKETS){status.textContent="Alternate market limit reached.";return;}
      p.decision.markets.push(picked);ctx.touch(p);displaySelections();refresh();status.textContent="Comparison market saved.";
    },"btn"))),selected,status,results),
    section("Client sourcing market comparison","Review the selected markets and salary ceiling before sharing.",preview,reportActions(()=>current,status,"sourcing-market-shortlist","sourcing comparison")));
  displaySelections();refresh();return root;
}
export function vacancyPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),result=h("div"),preview=h("div"),status=statusLine(),savedInfo=h("div"),draftFields=h("div");
  const saved=p.decision.vacancy;
  let draft=saved&&sameScope(saved.scope,scopeOf(p))?{...saved.values}:{...defaultVacancy(),base:ceilingOf(p),openings:p.intake.openings??null},current=null;
  const alert=m=>status.textContent=m;
  const block=p.intake.employment!=="Direct hire";
  function updateSaved(){
    const s=p.decision.vacancy;
    savedInfo.replaceChildren(s?h("p",{class:"note"},"Saved "+s.captured+" · "+scopeLabel(s.scope)):h("p",{class:"note"},"No scenario saved. Drafts are not automatically added to the project."),
      ((s&&!sameScope(s.scope,scopeOf(p))?h("div",{class:"callout warn"},"Saved assumptions belong to an earlier scope. A fresh draft is shown. Enter current assumptions and explicitly resave before including them in a decision pack."):null)??""));
  }
  function refresh(){
    current=null;preview.replaceChildren();
    if(block){result.replaceChildren(h("div",{class:"callout warn"},"Confirm direct-hire engagement in Client intake for this annual illustration. Use Contract economics for hourly engagements."));return;}
    try{
      const r=vacancyMath(draft);current=vacancyBrief(p,draft);
      result.replaceChildren(h("div",{class:"ws-metrics"},metric("Hypothetical vacancy cost avoided",fmtMoney(r.avoidable)),metric("Incremental cost",fmtMoney(r.incremental),"Over entered horizon"),metric("Illustrative net difference",signedMoney(r.net)),metric("Break-even working days",r.breakeven==null?"—":r.breakeven.toFixed(1),"Not a time-to-fill or expected time saving")),
        table(["Cost component","Entered/model result"],[["Annual base increase (all openings)",fmtMoney(r.baseIncrease)],["Recurring cost over horizon",fmtMoney(r.recurring)],["Additional one-time cost",fmtMoney(r.oneTime)],["Entered net cost across openings / day",fmtMoney(r.daily)]]),
        h("p",{class:"note"},"Avoided days are hypothetical. A larger offer has not been shown to cause a faster hire. Do not count the same vacancy cost or salary savings twice."));
      preview.replaceChildren(safePreview(current));
    }catch(e){result.replaceChildren(h("p",{class:"note"},e.message+" Enter each assumption explicitly, including 0 for no incremental burden or one-time cost."));}
  }
  function fields(){
    draftFields.replaceChildren(h("div",{class:"fields"},VACANCY_FIELDS.map(([k,label,min,max,integer])=>field(label,numberControl(draft[k],v=>{draft[k]=v;refresh();},{min,max,integer,step:integer?1:0.01,notify:alert})))));
  }
  root.append(section("Cost of vacancy and compensation trade-off","Hypothetical incremental cost illustration for direct-hire salary changes. Enter a client-validated net opportunity cost, a scenario duration, and every assumption; this is not financial advice, a promise of savings or time-to-fill.",
    savedInfo,draftFields,result,h("div",{class:"btn-row"},btn("Save vacancy scenario",()=>{
      if(!current){alert("Complete a valid scenario first.");return;}
      try{p.decision.vacancy=saveVacancy(p,draft);ctx.touch(p);updateSaved();alert("Scenario assumptions saved.");}catch(e){alert(e.message);}
    },"btn"),btn("Clear saved vacancy scenario",()=>{if(window.confirm("Remove the saved assumptions? This does not change other project data.")){p.decision.vacancy=null;ctx.touch(p);draft={...defaultVacancy(),base:ceilingOf(p),openings:p.intake.openings??null};fields();refresh();updateSaved();alert("Saved vacancy scenario cleared.");}}),block?btn("Review client intake",()=>ctx.openProject(p.id,"intake")):null),status),
    section("Client scenario preview","Only entered scenario values and arithmetic are shared. Review with the client before export.",preview,reportActions(()=>current,status,"vacancy-cost-scenario","vacancy scenario")));
  fields();refresh();updateSaved();return root;
}
export function benchmarkPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),currentView=h("div",{},waiting()),history=h("div"),status=statusLine();
  let current=null;
  const reflect=()=>{
    if(current)currentView.replaceChildren(h("div",{class:"ws-metrics"},metric("Published median",fmtMoney(current.publishedMedian),current.fallback?"National fallback":"May "+current.year),
      metric("Selected modeled / unaged median",fmtMoney(current.median)),metric("Assumed experience reference",fmtMoney(current.reference),LEVELS[current.lvl].label),metric("Captured basis",current.basis==="published"?"Unaged BLS":current.basis.toUpperCase())),
      h("p",{class:"note"},current.evidence),((current.fallback?h("div",{class:"callout warn"},"Requested local wage row is unavailable. This snapshot records the national fallback; no local comparison will be calculated."):null)??""));
    const rows=p.decision.benchmarks.slice().reverse();
    history.replaceChildren(rows.length?table(["Capture / scope","Source evidence","Published median","Modeled median / reference","Difference vs current","Actions"],rows.map(s=>{
      const cmp=current?compareBenchmark(current,s):null;
      return [h("div",{},h("strong",{},s.captured),h("div",{class:"note"},(occ(s.occ)?.name||s.occ)+" · "+(area(s.area)?.short||s.area)+" · "+LEVELS[s.lvl].label),h("div",{class:"note"},s.ind?"Industry "+s.ind:"All industries")),
        h("div",{},s.evidence,h("div",{class:"note"},s.fallback?"National fallback":"May "+s.year+" · "+s.basis+" · factor "+s.factor.toFixed(4))),
        fmtMoney(s.publishedMedian),fmtMoney(s.median)+" / "+fmtMoney(s.reference),cmp?.compatible?h("div",{},h("strong",{},"Published: "+signedMoney(cmp.rawChange)),h("div",{},"Selected: "+signedMoney(cmp.modelChange)),h("div",{class:"note"},cmp.releaseDifference?"Different wage release years":"Same wage release year")):"Not comparable",
        btn("Remove benchmark capture",()=>{if(window.confirm("Remove this saved benchmark record?")){p.decision.benchmarks=p.decision.benchmarks.filter(x=>x.id!==s.id);ctx.touch(p);reflect();}})];
    })):h("p",{class:"muted"},"No saved benchmark captures. Capture the installed source and assumptions to preserve today's reference."));
  };
  root.append(section("Wage benchmark archive","Capture the installed source geography, wage year, aging assumptions, published median and modeled reference. Captures preserve your calculation basis; they are not live salary observations.",
    currentView,h("div",{class:"btn-row"},btn("Capture current benchmark",()=>{
      if(!current){status.textContent="Waiting for current wage data.";return;}
      if(p.decision.benchmarks.length>=MAX_BENCHMARKS){status.textContent="Benchmark capture limit reached.";return;}
      const withoutId=({id,...rest})=>JSON.stringify(rest);
      if(p.decision.benchmarks.some(x=>withoutId(x)===withoutId(current))){status.textContent="Identical benchmark already captured.";return;}
      p.decision.benchmarks.push({...current,id:newId()});ctx.touch(p);reflect();status.textContent="Benchmark basis and values captured.";
    },"btn")),status),
    section("Saved benchmark evidence","Differences are only displayed for matching occupation, requested geography, industry, experience and wage basis assumptions, with non-fallback sources. Changes may reflect new releases or aging factors, not realized wage growth.",history,
      btn("Export benchmark evidence (CSV)",()=>downloadCsv("wage-benchmark-captures.csv",[["Captured","Occupation","Requested area","Wage source geography","Industry","Level","Basis","Year","Fallback","Published median","Modeled median","Assumed reference","Growth assumption","Aging months","Combined factor","Source evidence"],...p.decision.benchmarks.map(s=>[s.captured,s.occ,s.area,s.sourceArea,s.ind,s.lvl,s.basis,s.year,s.fallback?"Yes":"No",s.publishedMedian,s.median,s.reference,s.growth,s.months,s.factor,s.evidence])]))));
  reflect();(async()=>{try{current=await makeBenchmark(p,newId());if(root.isConnected&&ctx.isActive(p.id))reflect();}catch(e){if(root.isConnected)currentView.replaceChildren(h("div",{class:"callout warn"},e.message));}})();return root;
}
export function decisionPackPanel(p,ctx,{sensitivityInputs=null}={}){
  const root=h("div",{class:"ws-panels"}),preview=h("div"),archive=h("div"),status=statusLine(),selection=new Set();
  let current=null,rev=0,includeAgreed=false,fromArchive=false;
  let comparison={ceiling:sensitivityInputs?.ceiling??ceilingOf(p),step:sensitivityInputs?.step??5000};
  if(sensitivityInputs)selection.add("sensitivity");
  const comparisonForm=h("div",{class:"ws-comparison-inputs",hidden:!selection.has("sensitivity")});
  const reset=()=>{current=null;fromArchive=false;rev++;preview.replaceChildren(h("p",{class:"muted"},"Build a new preview after changing section selections or comparison assumptions."));};
  const show=(r)=>{current=r;preview.replaceChildren(safePreview(r));};
  comparisonForm.append(h("div",{class:"fields"},field("Packet test annual ceiling ($)",numberControl(comparison.ceiling,v=>{comparison.ceiling=v;reset();},{min:1,step:1000,notify:m=>status.textContent=m})),field("Packet comparison increment ($)",numberControl(comparison.step,v=>{comparison.step=v;reset();},{min:1,step:1000,notify:m=>status.textContent=m}))),
    h("p",{class:"note"},"Explicit hypothetical ceilings only. This does not modify the project budget or include the private hiring target."));
  function listSaved(){
    const rows=p.decision.packs.slice().reverse();
    archive.replaceChildren(rows.length?table(["Captured","Report scope / recipient","Rows","Actions"],rows.map(s=>[s.captured,s.report.title+" · "+s.report.location+(s.report.preparedFor?" · "+s.report.preparedFor:""),String(s.report.rows.length),
      h("div",{class:"btn-row"},btn("View archived packet",()=>{rev++;fromArchive=true;show(s.report);status.textContent="Archived copy loaded. Review its original scope, dates, recipient and values before sharing.";}),btn("Remove archived packet",()=>{if(window.confirm("Remove the archived client packet?")){p.decision.packs=p.decision.packs.filter(x=>x.id!==s.id);ctx.touch(p);listSaved();if(current===s.report)reset();}}))])):h("p",{class:"muted"},"No approved packets archived."));
  }
  root.append(section("Client decision pack builder","Choose the report sections the client actually needs. Nothing is included until selected. A combined report is prepared from current assumptions and selected saved evidence; no client message is sent.",
    h("div",{class:"ws-checklist"},PACK_SECTIONS.map(([key,label])=>checkbox(label,checked=>{if(checked)selection.add(key);else selection.delete(key);comparisonForm.hidden=!selection.has("sensitivity");reset();},selection.has(key)))),
    comparisonForm,
    checkbox("For meeting section: include separately client-approved register wording",v=>{includeAgreed=v;reset();}),
    h("p",{class:"note"},"Weekly and shortlist sections require an exact current-scope record. Saved packets can contain approved notes or compensation data; keep them private until reviewed and authorized."),
    h("div",{class:"btn-row"},btn("Build decision pack preview",async()=>{
      const seq=++rev;current=null;fromArchive=false;preview.replaceChildren(h("p",{class:"note"},"Preparing selected sections…"));
      try{const r=await decisionPack(p,[...selection],{includeAgreed,sensitivityInputs:{...comparison}});if(root.isConnected&&ctx.isActive(p.id)&&seq===rev){show(r);status.textContent="Preview prepared; review all included content before sharing.";}}
      catch(e){if(root.isConnected&&seq===rev){preview.replaceChildren(h("div",{class:"callout warn"},e.message));status.textContent=e.message;}}
    },"btn")),
    status),
    section("Client-ready packet preview","PDF, self-contained printable HTML and clipboard export all use the displayed report model.",
      preview,reportActions(()=>current,status,"client-search-decision-pack","decision pack"),
      btn("Archive reviewed packet",()=>{
        if(!current||fromArchive){status.textContent="Build and review a new packet first.";return;}
        if(p.decision.packs.length>=MAX_PACKS){status.textContent="Packet archive limit reached. Export or delete an older packet.";return;}
        if(!window.confirm("Archive exactly the currently displayed client packet, including selected compensation and approved wording? Keep this only on an authorized device."))return;
        try{
          const packet=sanitizePacket({id:newId(),captured:localToday(),report:current});
          // Check the complete backup size before appending an archived report.
          const trial={...ctx.store.state,projects:ctx.store.state.projects.map(q=>q.id===p.id?{...q,decision:{...q.decision,packs:[...q.decision.packs,packet]}}:q)};
          serializeBundle(trial);p.decision.packs.push(packet);ctx.touch(p);listSaved();status.textContent="Reviewed packet archived. Future project changes will not alter its content.";
        }catch(e){status.textContent=e.message;}
      })),
    section("Archived client decision packets","Archived content and branding are frozen. Exporting an old packet does not refresh its values.",archive));
  reset();listSaved();return root;
}
