import { D, area as areaOf, occ as occOf } from "./data.js";
import { roleSetup, model, basisLine, pageLink, syncNav } from "./model.js";
import { budgetPlan } from "./strategy.js";
import { loadProjectStrategyDraft } from "./pages_strategy.js";
import { clearStrategyHandoff } from "./strategy_handoff.js";
import { marketContext, INTAKE_TEXT_FIELDS, RELOCATION, MAX_COHORTS, newId } from "./workspace_store.js";
import { FUNNEL, EMPLOYMENT, WORK, PACKAGE_FIELDS, ECON_FIELDS, intakeReview, intakeText, localToday,
  isoDate, optionalNumber, funnelStats, validateCohortDraft, emptyCount, calibrate, packageValue, contractEconomics, fmtRate, fmtMoney, fmtHourly, rate } from "./workspace_calc.js";
import { h,field,table,cell,btn,statusLine,selectControl,textControl,numberControl,dateControl,numText,signedMoney,
  downloadCsv,copy,section,metric } from "./workspace_ui.js";

const marketLabel=p=>areaOf(p.market.area)?.short||p.market.area;
const roleLabel=p=>p.market.title||occOf(p.market.occ)?.name||p.market.occ;
const wageBand=p=>[p.market.lo,p.market.hi].filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
const moneyBand=p=>{const b=wageBand(p);return b.length?fmtMoney(b[0])+(b.at(-1)!==b[0]?"–"+fmtMoney(b.at(-1)):""):"Not entered";};
const pct=(r,n,d)=>fmtRate(r)+(d!=null?" ("+(n??"—")+"/"+d+")":"");
const today=()=>localToday();

export async function cohortSnapshot(project) {
  const params={...project.market},intake={...project.intake},m=await model(params);
  // Do not treat a default illustrative reference as an actual search target.
  const explicit=Number.isFinite(intake.target)&&intake.target>0?intake.target:null;
  const b=budgetPlan(m.row,m.factor,{lo:params.lo,hi:params.hi,target:explicit,level:params.lvl});
  const target=explicit??(b.band?b.working:null);
  return {occ:params.occ,area:params.area,title:params.title||m.o.name,areaLabel:areaOf(params.area)?.short||params.area,
    industry:params.ind||"",industryLabel:m.ind?.name||"All industries",level:params.lvl,basis:m.ag.basis,growth:m.ag.growth??null,
    year:D.meta.year,employment:intake.employment,work:intake.work,fallback:m.fallback,target,
    targetBasis:explicit!=null?"Entered target":b.band?"Range midpoint proxy":"Not entered",reference:b.reference,
    wageNote:basisLine(m),recorded:today()};
}

export function intakePanel(p,ctx){
  const status=statusLine(),review=h("div"),preview=h("pre",{class:"ws-preview"}),marketSummary=h("p",{class:"note"});
  const notify=msg=>status.textContent=msg;
  function refresh(){
    const checks=intakeReview(p);
    review.replaceChildren(h("div",{class:"ws-review-head"},h("strong",{},checks.filter(x=>x.done).length+" of "+checks.length+" intake items documented"),
      h("span",{class:"note"},"Documentation progress, not a feasibility score.")),
      h("div",{class:"ws-review-list"},checks.map(x=>h("div",{class:"ws-review-item "+(x.done?"done":"open")},
        h("span",{class:"ws-dot","aria-hidden":"true"},x.done?"✓":"?"),h("div",{},h("strong",{},x.label),x.done?null:h("p",{class:"note"},x.question))))));
    preview.textContent=intakeText(p,marketLabel(p),roleLabel(p));
    marketSummary.textContent=roleLabel(p)+" · "+marketLabel(p)+" · "+moneyBand(p);
  }
  function updateIntake(key,v){p.intake[key]=v;ctx.touch(p);refresh();}
  function updateMarket(patch){
    const next=marketContext({...p.market,...patch});Object.keys(p.market).forEach(k=>delete p.market[k]);Object.assign(p.market,next);
    ctx.touch(p);syncNav({...p.market,lo:undefined,hi:undefined});refresh();
  }
  const budgetFields=[
    ["lo","Proposed annual base from ($)"],["hi","Proposed annual base to ($)"]
  ].map(([k,l])=>field(l,numberControl(p.market[k],v=>updateMarket({[k]:v}),{min:1,step:1000,label:l,notify})));
  const setup=section("Client intake","Record the actual hiring requirements. Use a neutral project label and avoid candidate names, contact details or confidential information that your company does not permit in local tools.",
    roleSetup(p.market,updateMarket,{levelLabel:"Experience scope"}),
    h("h3",{class:"ws-subhead"},"Commercial and hiring constraints"),
    h("div",{class:"fields"},...budgetFields,
      field("Expected annual hiring target ($)",numberControl(p.intake.target,v=>updateIntake("target",v),{min:1,step:1000,label:"Hiring target",notify})),
      field("Open positions",numberControl(p.intake.openings,v=>updateIntake("openings",v),{min:1,max:10000,integer:true,label:"Open positions",notify})),
      field("Engagement type",selectControl(EMPLOYMENT,p.intake.employment,v=>updateIntake("employment",v))),
      field("Work arrangement",selectControl(WORK,p.intake.work,v=>updateIntake("work",v))),
      field("Relocation support",selectControl(RELOCATION,p.intake.relocation,v=>updateIntake("relocation",v))),
      field("Desired start date",dateControl(p.intake.targetStart,v=>updateIntake("targetStart",v))),
      ...INTAKE_TEXT_FIELDS.map(([k,l])=>field(l,textControl(p.intake[k],v=>updateIntake(k,v),{max:1600,multiline:true}),{cls:k==="process"||k==="pitch"?"span-2":"span-4"}))
    ),status,
    h("p",{class:"note"},"For contract roles, annual base is only an occupational wage comparator; use the contract economics panel for hourly rates and actual assumptions."));
  const actions=section("Use this intake in the existing tools","Market-only navigation does not add the project label, notes, comparison target or pay band to a link. Opening with the proposed range uses the existing shared salary URL behavior.",marketSummary,
    h("div",{class:"btn-row"},btn("Review feasibility from intake",()=>ctx.openProject(p.id,"feasibility"),"btn"),btn("Compare salary ceilings from intake",()=>ctx.openProject(p.id,"sensitivity")),btn("Prepare client meeting from intake",()=>ctx.openProject(p.id,"meeting"))),
    h("div",{class:"btn-row"},btn("Open market benchmark",()=>{location.hash=pageLink("price",p.market,{includeBand:false});}),
      btn("Open search strategy (market only)",()=>{if(!window.confirm("Open a market-only strategy and reset the existing private strategy intake draft? Saved strategy scenarios remain."))return;loadProjectStrategyDraft({});location.hash=pageLink("strategy",p.market,{includeBand:false});}),
      btn("Open strategy with intake and pay range",()=>{
        // Explicit opt-in: existing Strategy page keeps a proposed band in the URL.
        if(!window.confirm("Open strategy with this proposed salary range in the address bar? The private target and qualifications stay in tab memory. This replaces the previous strategy intake draft; saved strategy scenarios remain."))return;
        loadProjectStrategyDraft(p);
        location.hash=pageLink("strategy",p.market);
      },"btn"),
      btn("Open client report with range",()=>{
        if(!window.confirm("Open the existing report with the proposed salary range in its URL? Project notes and other private data will not be transferred. Review any existing report draft text before sharing."))return;
        clearStrategyHandoff();location.hash=pageLink("report",p.market);
      })),
    h("details",{class:"more"},h("summary",{},"Preview intake discussion summary (internal)"),h("p",{class:"note"},"Includes the private project label, entered target and intake notes. Do not send this internal summary without reviewing and removing restricted material; use the client meeting brief for an approved client-facing agenda."),preview),
    h("div",{class:"btn-row ws-actions"},btn("Copy intake discussion summary",()=>copy(preview.textContent,status))),h("p",{class:"note"},"Internal copy: includes entered target, project label and intake notes."),status);
  refresh();
  return h("div",{class:"ws-panels"},setup,section("Questions to confirm","Use this as an intake checklist rather than promising a fill.",review),actions);
}

function cohortCsv(p){
  return [["Project","Cohort start","Cohort end","Closed","Deduplicated","Occupation","Market","Experience level","Employment type","Work arrangement","Wage basis","Wage year","Benchmark recorded date","Wage reference","Comparison target","Target basis","National fallback",...FUNNEL.map(([,l])=>l),"Accepted base median (reported)","Accepted base sample count"],
    ...p.cohorts.map(c=>[p.label,c.start,c.end,c.closed?"Yes":"No",c.dedup?"Confirmed":"Unconfirmed",c.snapshot.title,c.snapshot.areaLabel,c.snapshot.level,c.snapshot.employment,c.snapshot.work,c.snapshot.basis,c.snapshot.year,c.snapshot.recorded,c.snapshot.reference,c.snapshot.target,c.snapshot.targetBasis,c.snapshot.fallback?"Yes":"No",...FUNNEL.map(([k])=>c.counts[k]),c.acceptedMedian,c.acceptedN])];
}
export function funnelPanel(p,ctx){
  const content=h("div",{class:"ws-panels"}),status=statusLine();
  let edit=null;
  function draw(){
    const isEdit=Boolean(edit),saved=edit??{id:null,start:today(),end:today(),closed:false,dedup:false,counts:emptyCount(),acceptedMedian:null,acceptedN:null};
    const start=h("input",{type:"date"});start.value=saved.start;
    const end=h("input",{type:"date"});end.value=saved.end;
    const closed=h("input",{type:"checkbox"});closed.checked=saved.closed;
    const dedup=h("input",{type:"checkbox"});dedup.checked=saved.dedup;
    const inputs={};
    const live=h("div",{class:"ws-funnel-preview","aria-live":"polite"});
    const meter=()=>{
      const stats=funnelStats(Object.fromEntries(FUNNEL.map(([k])=>[k,inputs[k].value])),{closed:closed.checked});
      const max=stats.counts.outreach||1;
      live.replaceChildren(h("div",{class:"ws-funnel-bars"},FUNNEL.map(([k,l])=>h("div",{class:"ws-funnel-row"},
        h("span",{},l),h("div",{class:"ws-bar-track"},h("div",{class:"ws-bar",style:{width:Math.min(100,100*(stats.counts[k]??0)/max)+"%"}})),h("strong",{},stats.counts[k]??"—")))),
        h("div",{class:"ws-metrics"},[0,3,5,7].map(i=>{const r=stats.metrics[i];return metric(r.label,pct(r.value,r.n,r.d));})));
    };
    const countFields=FUNNEL.map(([k,l])=>{
      const n=h("input",{type:"number",inputmode:"numeric",min:0,max:1000000,step:1,placeholder:"Not recorded"});n.value=saved.counts[k]??"";
      inputs[k]=n;n.addEventListener("input",meter);return field(l,n);
    });
    closed.addEventListener("change",meter);
    const emp=saved.snapshot?.employment||p.intake.employment;
    const median=h("input",{type:"number",min:1,max:10000000,step:1,placeholder:"Optional annual base"});median.value=saved.acceptedMedian??"";
    const sample=h("input",{type:"number",min:1,max:1000000,step:1,placeholder:"Observed accepts"});sample.value=saved.acceptedN??"";
    const fs=h("fieldset",{class:"ws-fieldset"},h("div",{class:"fields"},field("First outreach window starts",start),field("First outreach window ends",end),...countFields,
      ...(emp==="Direct hire"?[field("Reported accepted annual base median ($)",median),field("Number of accepted salaries observed",sample)]:[])),
      h("label",{class:"ws-check"},closed,"Closed cohort (record all stages; use zero if observed zero)"),
      h("label",{class:"ws-check"},dedup,"I confirm unique prospects within this cohort and no double-counting across saved cohorts/projects."));
    const saveBtn=btn(isEdit?"Update cohort":"Save new cohort",async()=>{
      const raw={id:saved.id,start:start.value,end:end.value,closed:closed.checked,dedup:dedup.checked,
        counts:Object.fromEntries(FUNNEL.map(([k])=>[k,inputs[k].value])),acceptedMedian:median.value,acceptedN:sample.value};
      const check=validateCohortDraft(raw,p.cohorts,{employment:emp});
      if(check.errors.length){status.textContent=check.errors.join(" ");return;}
      if(!isEdit&&p.cohorts.length>=MAX_COHORTS){status.textContent="Cohort limit reached; export and remove unused cohorts.";return;}
      fs.disabled=true;saveBtn.disabled=true;status.textContent="Saving cohort and freezing the market context…";
      try{
        const snapshot=isEdit?saved.snapshot:await cohortSnapshot(p);
        if(!content.isConnected||!ctx.isActive(p.id))return;
        const record={id:isEdit?saved.id:newId(),...check.cohort,snapshot};
        if(isEdit){p.cohorts=p.cohorts.map(c=>c.id===record.id?record:c);if(p.workflow)p.workflow.channels=p.workflow.channels.filter(a=>a.cohortId!==record.id);}else p.cohorts.push(record);
        ctx.touch(p);edit=null;status.textContent=isEdit?"Cohort updated; its original wage assumptions are unchanged. Reconfirm any sourcing-channel attribution.":"Cohort saved with frozen market assumptions.";draw();
      }catch(e){status.textContent="Could not save the cohort: "+e.message+". Check the benchmark data and try again.";fs.disabled=false;saveBtn.disabled=false;}
    },"btn");
    meter();
    const sorted=p.cohorts.slice().sort((a,b)=>b.start.localeCompare(a.start));
    const total=p.cohorts.reduce((n,c)=>n+(c.counts.outreach??0),0);
    const observed=section("Recruiting funnel history","Each cohort is a distinct group of prospects first contacted within the stated date window. Count unique people, not messages or interviews. Stages are nested subsets. Open cohorts can have unknown stages; close only after their measurement window has matured.",
      h("div",{class:"ws-metrics"},metric("Saved cohorts",String(p.cohorts.length)),metric("Recorded outreach",numText(total),"Not independently deduplicated"),metric("Closed + confirmed",String(p.cohorts.filter(c=>c.closed&&c.dedup).length))),
      sorted.length?table(["Contact window","Market snapshot","Status","Contacted","Replies","Submitted","Offers / accepted","Starts","Action"],sorted.map(c=>[
        c.start+" – "+c.end,h("div",{},c.snapshot.title,h("div",{class:"note"},c.snapshot.areaLabel+" · "+c.snapshot.work),h("div",{class:"note"},c.snapshot.targetBasis+" · "+fmtMoney(c.snapshot.target)+(c.snapshot.fallback?" · national fallback":"")),h("div",{class:"note"},"Benchmark recorded "+c.snapshot.recorded),c.acceptedN?h("div",{class:"note"},"Reported accepted base median "+fmtMoney(c.acceptedMedian)+" (n="+c.acceptedN+")"):null),
        (c.closed?"Closed":"Open")+(c.dedup?" · unique confirmed":" · unconfirmed"),c.counts.outreach??"—",c.counts.replies??"—",c.counts.submitted??"—",
        (c.counts.offers??"—")+" / "+(c.counts.accepted??"—"),c.counts.started??"—",
        h("div",{class:"btn-row"},btn("Edit cohort",()=>{edit=c;status.textContent="Editing original cohort. Market snapshot is unchanged.";draw();}),btn("Delete cohort",()=>{if(window.confirm("Delete this recruiting cohort?")){p.cohorts=p.cohorts.filter(x=>x.id!==c.id);if(p.workflow)p.workflow.channels=p.workflow.channels.filter(a=>a.cohortId!==c.id);if(edit?.id===c.id)edit=null;ctx.touch(p);draw();}}))
      ]),{numCols:[3,4,5,6,7]}):h("div",{class:"callout"},"No recruiting outcomes recorded. Add a real aggregate cohort below; no demo data or predicted rates are inserted."),
      sorted.length?btn("Export cohort history (CSV)",()=>downloadCsv("recruiting-cohorts.csv",cohortCsv(p))):null);
    const entry=section(isEdit?"Edit cohort":"Record a recruiting cohort",isEdit?"The original market context and wage reference are preserved. Corrections change the counts, not the historical assumptions.":"The current project role, work model and entry-date wage benchmark will be frozen when saved, not reconstructed historical wages. Do not enter individual candidate data.",
      fs,live,h("div",{class:"btn-row ws-actions"},saveBtn,isEdit?btn("Cancel edit",()=>{edit=null;status.textContent="Edit cancelled.";draw();}):null),status);
    content.replaceChildren(observed,entry);
  }
  draw();return content;
}

export function calibrationPanel(p,ctx){
  const root=h("div",{class:"ws-panels"},section("Historical search calibration","Preparing comparisons using the current project benchmark…"));
  (async()=>{
    try {
      const current=await cohortSnapshot(p);
      if(!root.isConnected||!ctx.isActive(p.id))return;
      const c=calibrate(ctx.store.state.projects,current);
      const reportRows=c.groups.map(g=>[g.label,g.cohorts,g.counts.outreach,...g.metrics.map(m=>pct(m.value,m.n,m.d)+(m.small?" · small":""))]);
      const header=["Observed compensation group","Cohorts","Outreach","Response","Submission / screen","Interview / submitted","Offer / interview","Acceptance","Starts / outreach"];
      root.replaceChildren(section("Historical search calibration","Pool only closed, deduplication-confirmed cohorts with the same occupation, requested metro, selected industry, level, engagement type, work arrangement, wage mode, growth assumption and source year. National fallback for a missing metro is excluded.",
        h("p",{class:"note"},"Current context: "+current.title+" · "+current.areaLabel+" · "+current.level+" · "+current.work+" · "+current.employment+" · "+current.basis+" ("+current.year+")."),
        !c.key?h("div",{class:"callout warn"},"This project has an unspecified work/engagement type or a national fallback. Confirm the intake and market before comparing like-for-like outcomes."):null,
        h("div",{class:"ws-metrics"},metric("Recorded cohorts",String(c.all)),metric("Exact context matches",String(c.matched)),metric("Eligible closed cohorts",String(c.eligible)),metric("Matched outreach",numText(c.totals.counts.outreach))),
        c.eligible?h("div",{class:"ws-metrics"},c.totals.metrics.map(m=>metric(m.label,fmtRate(m.value),(m.n??"—")+"/"+(m.d??"—")+(m.small?" · small denominator":"")))):h("div",{class:"callout"},"No eligible historical comparisons yet. Record and close real comparable cohorts, confirm deduplication, then return here."),
        c.overlappingProjects?h("div",{class:"callout warn"},"Some eligible cohorts from different projects overlap in time. Pooling assumes your deduplication confirmations are accurate; no person-level verification is possible."):null,
        h("p",{class:"note"},"Rates are pooled numerators divided by pooled denominators, not averages of percentages. Low denominator (<30) is a display caution, not a statistical validation threshold.")),
        section("Observed wage alignment and funnel rates","Direct-hire groups use an explicitly entered expected salary divided by the frozen assumed wage reference; 90% and 110% are descriptive bins, not validated hiring thresholds. Midpoint proxies, contract rates and missing reference data go into Not comparable.",
          reportRows.length?table(header,reportRows,{numCols:[1,2,3,4,5,6,7,8]}):h("p",{class:"muted"},"No eligible groups to compare."),
          h("p",{class:"note"},"These are observational historical results; they do not establish that salary caused the outcomes or predict a future fill, response rate or time to hire. Cohort accepted-base medians are not averaged."),
          c.eligible?btn("Export observed calibration (CSV)",()=>downloadCsv("historical-calibration.csv",[["Group","Cohorts","Outreach",...c.totals.metrics.flatMap(m=>[m.label+" numerator",m.label+" denominator",m.label+" rate"])],...c.groups.map(g=>[g.label,g.cohorts,g.counts.outreach,...g.metrics.flatMap(m=>[m.n,m.d,m.value])])])):null));
    }catch(e){if(root.isConnected)root.replaceChildren(section("Historical search calibration","Could not load the current market context: "+e.message));}
  })();
  return root;
}

export function packagesPanel(p,ctx){
  const summary=h("div"),status=statusLine();
  const results=()=>p.packages.map(packageValue);
  function comparisonRows(){
    const values=results(),val=(v,key)=>v.valid?fmtMoney(v[key]):"—";
    return [
      ["Annual base",...values.map(v=>v.valid?fmtMoney(v.fields.base):"—")],
      ["Target annual bonus",...values.map(v=>v.valid?fmtMoney(v.targetBonus):"—")],
      ["Modeled annual bonus",...values.map(v=>v.valid?(fmtMoney(v.modeledBonus)+(v.payoutAssumed?" (target)":"")):"—")],
      ["Known recurring cash",...values.map(v=>val(v,"annualCash"))],
      ["Known recurring package value",...values.map(v=>val(v,"recurringValue"))],
      ["Known first-year package value",...values.map(v=>val(v,"firstYear"))],
      ["Annual paid time off (days)",...values.map(v=>v.fields.pto??"—")],
      ["Completeness",...values.map(v=>v.valid?v.complete?"Components entered":v.missing.length+" component(s) not entered":"Enter annual base")],
      ["Recurring value difference vs current",...values.map((v,i)=>i===0?"Baseline":values[0].valid&&values[0].complete&&v.valid&&v.complete?signedMoney(v.recurringValue-values[0].recurringValue):"Incomplete")]
    ];
  }
  const update=()=>summary.replaceChildren(table(["Metric",...p.packages.map(x=>x.label)],comparisonRows(),{numCols:[1,2,3]}));
  const forms=p.packages.map((pkg,i)=>{const heading=h("summary",{},pkg.label);return h("details",{class:"ws-package",open:i===0},heading,
    h("div",{class:"fields ws-package-fields"},field("Scenario name",textControl(pkg.label,v=>{pkg.label=v.trim()||"Scenario "+(i+1);heading.textContent=pkg.label;ctx.touch(p);update();}, {max:70}),{cls:"span-2"}),
      ...PACKAGE_FIELDS.map(([k,l,min,max])=>field(l,numberControl(pkg[k],v=>{pkg[k]=v;ctx.touch(p);update();},{label:l,min,max,step:k==="bonusPct"||k==="payoutPct"?0.1:k==="pto"?1:1,notify:m=>status.textContent=m})))));});
  update();
  return h("div",{class:"ws-panels"},section("Total rewards comparison","Compare annual cash, estimated annual employer-provided value and first-year additions. Enter the actual or proposed values; use zero when an item is known to be absent. Blank means not provided, not a verified zero.",summary,
    h("p",{class:"note"},"Target bonus and annual equity value are assumptions, not guaranteed income. If bonus payout is unspecified, the modeled bonus uses target payout. Paid time off is shown separately to avoid counting base salary twice. Benefits are estimated employer-provided value, not take-home pay or a tax calculation. Relocation support is one-time value, not necessarily cash."),
    h("div",{class:"btn-row"},btn("Export package comparison (CSV)",()=>downloadCsv("compensation-packages.csv",[["Metric",...p.packages.map(s=>s.label)],...comparisonRows(),[],["Input",...p.packages.map(s=>s.label)],...PACKAGE_FIELDS.map(([k,l])=>[l,...p.packages.map(s=>s[k])])])),
      btn("Copy package comparison",()=>copy([["Metric",...p.packages.map(s=>s.label)],...comparisonRows()].map(r=>r.join(" | ")).join("\n")+"\nKnown components only; target bonus/equity are modeled, PTO separate, and values are not take-home pay.",status))),status),
    section("Edit package assumptions","Expand each scenario to enter the package. Data remains in this workspace; review the exported comparison before sharing.",forms));
}

export function economicsPanel(p,ctx){
  const results=h("div"),status=statusLine(),inputByKey={};
  const notify=m=>status.textContent=m;
  function compareRows(r){
    const d=r.direct,c=r.contract;
    return [
      ["Salary / gross wages for period",fmtMoney(d?.wages),fmtMoney(c?.grossPay)],
      ["Recurring employer load / contract labor load",fmtMoney(d?.load),fmtMoney(c?.load)],
      ["Other stated costs",fmtMoney(d?.other),fmtMoney(c?.other)],
      ["Contract bill revenue to client", "—",fmtMoney(c?.revenue)],
      ["One-time direct placement / conversion fee",fmtMoney(d?.fee),fmtMoney(c?.conversion)],
      ["Client total cost for period",fmtMoney(d?.clientCost),fmtMoney(c?.clientCost)]
    ];
  }
  function update(){
    const r=contractEconomics(p.economics),d=r.direct,c=r.contract;
    results.replaceChildren(r.errors.length?h("div",{class:"callout warn"},r.errors.join(" ")):nullAsNode(),
      h("div",{class:"ws-metrics"},
        metric("Direct-hire client cost",fmtMoney(d?.clientCost),d?.optionalOmitted?"Optional costs not entered":"For selected period"),
        metric("Contract client cost",fmtMoney(c?.clientCost),c?.optionalOmitted?"Optional costs not entered":"Includes entered conversion fee"),
        metric("Contract minus direct",signedMoney(r.delta),"Positive = contract costs more in this model"),
        metric("Equal-client-cost bill rate",fmtHourly(r.breakEven),"Under entered hours and conversion assumption")),
      (!d||!c)?h("p",{class:"note"},"Enter the required pay, fee, burden and hours assumptions (including explicit 0 for no fee or no load). Blank optional costs are omitted."):nullAsNode(),
      // Contract load/gross pay are internal only; the copy-client action below uses a narrower output.
      table(["Internal cost components","Direct hire","W-2 contract"],compareRows(r),{numCols:[1,2]}),
      h("p",{class:"note"},"Contract client cost is bill revenue plus the stated conversion fee; wages and labor load are internal staffing costs, not additional client charges in this model."),
      h("h3",{class:"ws-subhead"},"Internal staffing economics"),
      h("div",{class:"ws-metrics"},
        metric("Contract bill revenue",fmtMoney(c?.revenue),"Excludes conversion fee"),
        metric("Loaded contract labor cost",fmtMoney(c?.laborCost),"Pay + modeled burden + other entered costs"),
        metric("Gross contribution",fmtMoney(c?.contribution),"Before agency overhead / other unmodeled costs"),
        metric("Gross margin",fmtRate(c?.margin),"Contribution ÷ bill revenue"),
        metric("Hourly pay-rate markup",fmtRate(c?.rateMarkup),"(Bill rate − pay rate) ÷ pay rate"),
        metric("Loaded-cost markup",fmtRate(c?.loadedMarkup),"Contribution ÷ loaded labor cost"),
        metric("Loaded labor / billed hour",fmtHourly(c?.loadedPerBilledHour)),
        metric("Hours billed / paid",c?numText(c.billed)+" / "+numText(c.paid):"—")));
  }
  // replaceChildren does not ignore null like h(); keep empty branches inert.
  function nullAsNode(){return h("span",{hidden:true});}
  function fields(keys){return h("div",{class:"fields ws-econ-fields"},ECON_FIELDS.filter(([k])=>keys.includes(k)).map(([k,l,min,max])=>{
    const n=numberControl(p.economics[k],v=>{p.economics[k]=v;ctx.touch(p);update();},{min,max,label:l,step:k==="weeks"||k.endsWith("Hours")?0.5:k.endsWith("Rate")?0.01:0.1,notify});inputByKey[k]=n;return field(l,n);
  }));}
  const horizon=fields(["weeks"]);
  const direct=fields(["directBase","directBurden","directFee","directOther"]);
  const contract=fields(["payRate","billRate","paidHours","billedHours","contractBurden","contractOther","conversion"]);
  update();
  return h("div",{class:"ws-panels"},section("Direct-hire versus W-2 contract economics","Internal consultant model. Compare a common period using your actual fee, hourly pay, bill-rate, burden and hours assumptions. No confidential internal economics are placed in links.",h("div",{class:"ws-inline"},horizon,btn("Use entered project salary",()=>{
    const vals=wageBand(p),v=p.intake.target??(vals.length?(vals[0]+vals.at(-1))/2:null);
    if(v==null){notify("Enter a project salary or realistic target on Intake first.");return;}
    p.economics.directBase=v;inputByKey.directBase.value=v;ctx.touch(p);update();notify("Annual direct-hire salary set from the project target or range midpoint.");
  })),
    h("div",{class:"grid cols-2"},h("div",{class:"ws-subcard"},h("h3",{},"Direct hire"),direct,h("p",{class:"note"},"Annual salary is prorated by weeks/52; the percentage placement fee is calculated on full annual base and charged once.")),
      h("div",{class:"ws-subcard"},h("h3",{},"Contract"),contract,h("p",{class:"note"},"Use blended paid and billable hours/rates for the period. Gross contribution excludes conversion fee and unmodeled agency overhead."))),status),
    section("Cost model and commercial comparison","All amounts are gross, before tax. No overtime, benefits eligibility, labor-law compliance, independent contractor classification, tax treatment or financing is calculated. Enter actual employer-approved assumptions; this is not a quote or legal/payroll guidance.",results,
      h("div",{class:"btn-row"},btn("Export internal economics (CSV)",()=>{
        const r=contractEconomics(p.economics),d=r.direct,c=r.contract;
        downloadCsv("internal-contract-economics.csv",[["Assumption","Value"],...ECON_FIELDS.map(([k,l])=>[l,p.economics[k]]),[],["Metric","Direct hire","Contract"],...compareRows(r),["Contract contribution",null,c?.contribution],["Contract gross margin",null,c?.margin],["Equal-client-cost bill rate",null,r.breakEven],["Cost difference",null,r.delta],["Validation",r.errors.join("; ")]]);
      }),btn("Copy client cost comparison",()=>{
        const r=contractEconomics(p.economics);
        if(!r.direct||!r.contract){notify("Complete both cost models before copying a client comparison.");return;}
        const msg=["ILLUSTRATIVE CLIENT COST COMPARISON",
          "Comparison period: "+r.fields.weeks+" weeks.",
          "Direct hire: "+fmtMoney(r.direct.clientCost)+" (salary for period, entered employer load, placement fee and entered one-time costs).",
          "Contract: "+fmtMoney(r.contract.clientCost)+" (entered billed hours × bill rate, plus entered conversion fee).",
          "Contract minus direct: "+signedMoney(r.delta)+".",
          "Based on stated assumptions; optional blank costs are omitted. Not a quote or payroll calculation. Confirm all client-facing assumptions before use."].join("\n");
        copy(msg,status);
      })),status));
}
