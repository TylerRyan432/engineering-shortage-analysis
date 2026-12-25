import {localToday,fmtMoney,fmtHourly,fmtRate} from "./workspace_calc.js";
import {newId} from "./workspace_store.js";
import {OPS_LIMITS,OFFER_STATES,OFFER_UNITS,OFFER_REASONS,EVIDENCE_STATES,SIGNAL_TYPES,SIGNAL_STATUS,scopeOf,scopeLabel,sameScope,sanitizeOffer,offerIntelligence,sanitizeSignal,safeEvidenceUrl,candidateRef,shortlistRows,shortlistBrief,opportunityQueue} from "./workspace_ops.js";
import {reportActions,safePreview} from "./workspace_search_ops.js";
import {h,field,btn,statusLine,selectControl,textControl,numberControl,dateControl,section,metric,table,downloadCsv} from "./workspace_ui.js";

const emptyOffer=p=>({id:"",date:localToday(),scope:scopeOf(p),status:"Pending",unit:p.intake.employment==="W-2 contract"?"Hourly pay":"Annual base",offered:null,expected:null,reason:OFFER_REASONS[0]});
export function offersPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),editor=h("div"),results=h("div"),history=h("div"),status=statusLine();
  let draft=emptyOffer(p),unit=draft.unit,scopeFilter="current";
  const notify=m=>status.textContent=m;
  function format(v,u){return u==="Hourly pay"?fmtHourly(v):fmtMoney(v);}
  function drawForm(){
    const changed=(k,v)=>{draft[k]=v;};
    const max=draft.unit==="Hourly pay"?10000:10000000;
    editor.replaceChildren(h("h3",{},draft.id?"Edit anonymous offer observation":"Add anonymous offer observation"),h("p",{class:"note"},"Recorded scope: "+scopeLabel(draft.scope)),
      h("div",{class:"fields"},field("Offer observation date",dateControl(draft.date,v=>changed("date",v))),
        field("Offer decision status",selectControl(OFFER_STATES,draft.status,v=>{changed("status",v);if(v!=="Declined")draft.reason=OFFER_REASONS[0];drawForm();})),
        field("Compensation unit",selectControl(OFFER_UNITS,draft.unit,v=>{if(v!==draft.unit){draft.unit=v;draft.offered=null;draft.expected=null;drawForm();}})),
        field("Actual offered pay ($, optional)",numberControl(draft.offered,v=>changed("offered",v),{min:0.01,max,notify})),
        field("Stated expected pay ($, optional)",numberControl(draft.expected,v=>changed("expected",v),{min:0.01,max,notify})),
        draft.status==="Declined"?field("Voluntarily disclosed decline reason",selectControl(OFFER_REASONS,draft.reason,v=>changed("reason",v)),{cls:"span-2"}):null),
      h("div",{class:"btn-row"},btn(draft.id?"Save offer correction":"Record offer observation",()=>{
        try{
          if(!draft.id&&p.ops.offers.length>=OPS_LIMITS.offers)throw new Error("Offer observation limit reached.");
          const r=sanitizeOffer({...draft,id:draft.id||newId()});
          if(draft.id)p.ops.offers=p.ops.offers.map(x=>x.id===r.id?r:x);else p.ops.offers.push(r);
          unit=r.unit;draft=emptyOffer(p);ctx.touch(p);drawForm();drawResults();notify("Offer observation saved. Existing funnel counts were not changed.");
        }catch(e){notify(e.message);}
      },"btn"),draft.id?btn("Cancel offer edit",()=>{draft=emptyOffer(p);drawForm();notify("Edit cancelled.");}):null));
  }
  function drawResults(){
    const r=offerIntelligence(p,unit),show=p.ops.offers.filter(x=>scopeFilter==="all"||sameScope(x.scope,scopeOf(p))).slice().sort((a,b)=>b.date.localeCompare(a.date));
    results.replaceChildren(h("div",{class:"ws-metrics"},metric("Decided offers",String(r.decided)),metric("Acceptance among decided",fmtRate(r.acceptance),r.accepted+" accepted / "+r.decided+" decided"),
      metric("Pending / withdrawn",r.pending+" / "+r.withdrawn,"Excluded from acceptance denominator"),metric("Median stated offer gap",format(r.pairedMedianGap,unit),r.pairedN+" paired offered minus expected observations")),
      r.decided<10?h("div",{class:"callout warn"},"Small or empty sample: do not infer general acceptance likelihood. Observations are self-recorded; no causal salary effect is established."):h("span",{hidden:true}),
      table(["Outcome","Count","Median recorded offer","Pay observations"],[["Accepted",r.accepted,format(r.acceptedMedian,unit),r.acceptedN],["Declined",r.declined,format(r.declinedMedian,unit),r.declinedN]]),
      h("h3",{},"Recorded decline reasons"),r.reasons.length?table(["Reason","Count"],r.reasons):h("p",{class:"muted"},"No declined decisions in this unit and scope."));
    history.replaceChildren(show.length?table(["Observed","Scope / unit","Outcome","Offered","Expected","Decline reason","Actions"],show.map(x=>[x.date,scopeLabel(x.scope)+" · "+x.unit,x.status,format(x.offered,x.unit),format(x.expected,x.unit),x.reason,
      h("div",{class:"btn-row"},btn("Edit offer",()=>{draft={...x,scope:{...x.scope}};drawForm();notify("Editing recorded offer; frozen scope retained.");}),btn("Remove offer",()=>{if(window.confirm("Remove the anonymous offer observation? Funnel records are unaffected.")){p.ops.offers=p.ops.offers.filter(y=>y.id!==x.id);if(draft.id===x.id){draft=emptyOffer(p);drawForm();}ctx.touch(p);drawResults();}}))])):h("p",{class:"muted"},"No observations in this view."));
    // Sync summary selector when a new observation is recorded in a different pay unit.
    unitControl.value=unit;
  }
  const unitControl=selectControl(OFFER_UNITS,unit,v=>{unit=v;drawResults();});
  root.append(section("Offer acceptance & rejection intelligence","Record one anonymous observation per offer process; update the same row when its status changes. Do not record candidate names, contact details, employers of candidates, or sensitive reasons. Only record voluntarily disclosed, permitted compensation information.",
    editor,status),
    section("Observed offer outcomes — selected scope","Annual base and hourly pay are never pooled. The scope is frozen at entry; this is an internal, descriptive log independent of funnel data.",
      field("Pay unit for intelligence",unitControl),results),
    section("Anonymous offer log","All recorded observations can be edited or removed. Summaries use the current exact scope; the history can also show previously recorded scope.",field("Offer history scope",selectControl([["current","Current project scope"],["all","All recorded scopes"]],scopeFilter,v=>{scopeFilter=v;drawResults();})),
      history,btn("Export anonymous offer intelligence (internal CSV)",()=>downloadCsv("anonymous-offer-observations.csv",[["Observed date","Search scope","Unit","Status","Offered pay","Stated expected pay","Voluntarily disclosed decline reason"],...p.ops.offers.map(x=>[x.date,scopeLabel(x.scope),x.unit,x.status,x.offered,x.expected,x.reason])]))));
  drawForm();drawResults();return root;
}

export function shortlistPanel(p,ctx){
  const root=h("div",{class:"ws-panels"}),status=statusLine(),criteriaArea=h("div"),candidateArea=h("div"),editor=h("div"),matrix=h("div"),preview=h("div"),scopeInfo=h("div");
  let active=p.ops.candidates[0]?.id||"",includeEvidence=false,client=null;
  const notify=m=>status.textContent=m,critName=h("input",{type:"text",maxlength:100,autocomplete:"off",placeholder:"e.g. 3D CAD proficiency"});
  let priority="Essential";
  const save=()=>{if(!p.ops.criteria.length&&!p.ops.candidates.length)p.ops.shortlistScope=null;ctx.touch(p);};
  const freezeScope=()=>{p.ops.shortlistScope ||= scopeOf(p);};
  function refreshPreview(){
    const scope=p.ops.shortlistScope;
    scopeInfo.replaceChildren(scope?h("p",{class:"note"},"Recorded comparison scope: "+scopeLabel(scope)):h("p",{class:"note"},"The search scope is recorded when the first criterion or candidate is added."),
      scope&&!sameScope(scope,scopeOf(p))?h("div",{class:"callout warn"},"The project intake has changed. This comparison remains labeled with its original scope. Start a new project to compare candidates for the revised scope."):h("span",{hidden:true}));

    if(!p.ops.criteria.length||!p.ops.candidates.length){client=null;matrix.replaceChildren(h("p",{class:"muted"},"Add job-related criteria and at least one anonymous candidate."));preview.replaceChildren(h("p",{class:"muted"},"No client comparison available."));return;}
    matrix.replaceChildren(table(["Job-related criterion",...p.ops.candidates.map(candidateRef)],shortlistRows(p,false)));
    client=shortlistBrief(p,includeEvidence);preview.replaceChildren(safePreview(client));
  }
  function showCriteria(){
    criteriaArea.replaceChildren(p.ops.criteria.length?table(["Criterion","Importance","Action"],p.ops.criteria.map(c=>[c.name,c.priority,btn("Remove criterion",()=>{
      if(window.confirm("Remove this criterion and its candidate evidence?")){p.ops.criteria=p.ops.criteria.filter(x=>x.id!==c.id);for(const a of p.ops.candidates)delete a.assessments[c.id];save();showCriteria();showEditor();refreshPreview();}
    })])):h("p",{class:"muted"},"No criteria added."));
  }
  function showCandidates(){
    candidateArea.replaceChildren(p.ops.candidates.length?h("div",{class:"btn-row"},p.ops.candidates.map(c=>btn(candidateRef(c),()=>{active=c.id;showCandidates();showEditor();},active===c.id?"btn":"btn ghost"))):h("p",{class:"muted"},"No anonymous candidate references."));
  }
  function showEditor(){
    const can=p.ops.candidates.find(x=>x.id===active);
    if(!can){editor.replaceChildren();return;}
    const parts=p.ops.criteria.map(c=>{
      const a=can.assessments[c.id]||(can.assessments[c.id]={state:"Not verified",evidence:"",share:false});
      const statusSelect=selectControl(EVIDENCE_STATES,a.state,v=>{
        if(v!=="Not verified"&&!a.evidence.trim()){statusSelect.value=a.state;notify("Enter job-related evidence before marking a finding.");return;}
        a.state=v;save();refreshPreview();
      });
      const approved=h("input",{type:"checkbox"});approved.checked=a.share;
      approved.addEventListener("change",()=>{if(approved.checked&&!a.evidence.trim()){approved.checked=false;notify("Enter evidence before marking it client-shareable.");return;}a.share=approved.checked;save();refreshPreview();});
      return h("div",{class:"ws-op-editor"},h("strong",{},c.priority+" · "+c.name),
        h("div",{class:"fields"},field("Finding — "+c.name,statusSelect),field("Job-related evidence — "+c.name,textControl(a.evidence,v=>{if(v!==a.evidence){a.evidence=v;a.state="Not verified";a.share=false;statusSelect.value=a.state;approved.checked=false;}save();refreshPreview();},{max:240,multiline:true}),{cls:"span-3"}),
          h("label",{class:"ws-check span-4"},approved,"Mark this specific evidence note as approved for client sharing")));
    });
    editor.replaceChildren(h("h3",{},"Evidence for "+candidateRef(can)),...parts,btn("Remove selected anonymous candidate",()=>{if(window.confirm("Remove this anonymous candidate and its evidence?")){p.ops.candidates=p.ops.candidates.filter(x=>x.id!==can.id);active=p.ops.candidates[0]?.id||"";save();showCandidates();showEditor();refreshPreview();}}));
  }
  const shareBox=h("input",{type:"checkbox",onchange:e=>{includeEvidence=e.currentTarget.checked;refreshPreview();}});
  root.append(section("Anonymous candidate shortlist builder","Compare evidence against job-related criteria; the tool does not rank, score, identify or recommend candidates. Generated numeric references are project-local. Do not enter names, contact information, demographic or sensitive personal characteristics, personal identifiers or confidential résumé text.",
    scopeInfo,h("div",{class:"fields"},field("New job-related criterion",critName,{cls:"span-2"}),field("Criterion importance",selectControl(["Essential","Preferred"],priority,v=>priority=v)),
      h("div",{class:"btn-row"},btn("Add job-related criterion",()=>{const name=critName.value.trim().slice(0,100);if(!name){notify("Enter a job-related criterion.");return;}if(p.ops.criteria.length>=OPS_LIMITS.criteria){notify("Criterion limit reached.");return;}
        if(p.ops.criteria.some(x=>x.name.toLowerCase()===name.toLowerCase())){notify("Criterion already exists.");return;}
        freezeScope();p.ops.criteria.push({id:newId(),name,priority});critName.value="";save();showCriteria();showEditor();refreshPreview();notify("Criterion added.");},"btn"))),criteriaArea,
    h("div",{class:"btn-row"},btn("Add anonymous candidate",()=>{if(p.ops.candidates.length>=OPS_LIMITS.candidates||p.ops.nextCandidate>1000000){notify("Anonymous candidate limit reached.");return;}
      freezeScope();const can={id:newId(),number:p.ops.nextCandidate++,assessments:{}};p.ops.candidates.push(can);active=can.id;save();showCandidates();showEditor();refreshPreview();notify(candidateRef(can)+" added.");},"btn")),candidateArea,editor,status),
    section("Evidence matrix","Findings are displayed as entered. Unknown evidence remains unverified; no overall rank, suitability prediction or protected-characteristic decision.",matrix),
    section("Client-approved shortlist preview","By default only criterion labels and finding statuses are shared. Each evidence note must be marked approved, and inclusion must be enabled below. Check all criteria and notes before export.",
      h("label",{class:"ws-check"},shareBox,"Include individually approved evidence notes in this preview and report"),preview,reportActions(()=>client,status,"anonymous-candidate-comparison","shortlist")));
  showCriteria();showCandidates();showEditor();refreshPreview();return root;
}

export function opportunitiesPanel(p,ctx,{recordId=null,accountId=null}={}){
  const root=h("div",{class:"ws-panels"}),editor=h("div",{class:"ws-record-editor",tabindex:"-1"}),results=h("div"),status=statusLine();
  let owner=p,scope="all",filter="All",type="All",query="",includeClosed=false;
  const empty=(project)=>({id:"",accountId:project.accounts.length===1?project.accounts[0].id:"",company:project.accounts.length===1?project.accounts[0].name:"",type:SIGNAL_TYPES[0],title:"",source:"",sourceUrl:"",observed:localToday(),eventDate:"",dueDate:"",note:"",reviewed:false,status:"Research",action:""});
  let draft=empty(owner);
  if(recordId){const existing=p.ops.signals.find(s=>s.id===recordId);if(existing){draft={...existing};status.textContent="Opened the selected research signal for review. No changes saved yet.";}else status.textContent="That research signal is no longer present in this project. Review the watchlist.";}
  else if(accountId){const account=p.accounts.find(a=>a.id===accountId);if(account){draft.accountId=account.id;draft.company=account.name;status.textContent="Selected account: "+account.name+". Enter the authorized source; no signal has been saved.";}else{draft.accountId="";draft.company="";status.textContent="That account is no longer present. Select an existing employer before recording evidence.";}}
  const notify=m=>status.textContent=m;
  function drawForm(){
    const options=owner.accounts.map(a=>[a.id,a.name]);
    if(!draft.accountId&&options.length)options.unshift(["","Choose an employer account"]);
    if(draft.accountId&&!owner.accounts.some(a=>a.id===draft.accountId))options.unshift([draft.accountId,draft.company+" (account removed)"]);
    const set=(k,v)=>{if(["type","title","source","sourceUrl","observed","eventDate","note"].includes(k)&&v!==draft[k]){draft.reviewed=false;reviewed.checked=false;}draft[k]=v;};
    const reviewed=h("input",{type:"checkbox"});reviewed.checked=draft.reviewed;reviewed.addEventListener("change",()=>draft.reviewed=reviewed.checked);
    editor.replaceChildren(h("h3",{},draft.id?"Edit research signal":"Record business event for selected project"),
      h("p",{class:"note"},"Project: "+owner.label+" · Record only authorized public or licensed evidence. No web scraping or intent feed is connected."),
      options.length?h("div",{class:"fields"},
        field("Saved employer account",selectControl(options,draft.accountId,v=>{if(v!==draft.accountId){draft.reviewed=false;reviewed.checked=false;}draft.accountId=v;draft.company=owner.accounts.find(a=>a.id===v)?.name||draft.company;}),{cls:"span-2"}),
        field("Business event type",selectControl(SIGNAL_TYPES,draft.type,v=>set("type",v)),{cls:"span-2"}),
        field("Event headline / description",textControl(draft.title,v=>set("title",v),{max:150}),{cls:"span-4"}),
        field("Authorized source name / document",textControl(draft.source,v=>set("source",v),{max:150}),{cls:"span-2"}),
        field("Public source URL (optional, no query or credentials)",textControl(draft.sourceUrl,v=>set("sourceUrl",v),{max:500,type:"url"}),{cls:"span-2"}),
        field("Source observed date",dateControl(draft.observed,v=>set("observed",v))),field("Event date (optional)",dateControl(draft.eventDate,v=>set("eventDate",v))),
        field("Research stage",selectControl(SIGNAL_STATUS,draft.status,v=>set("status",v))),
        field("Follow-up date (optional)",dateControl(draft.dueDate,v=>set("dueDate",v))),
        field("Evidence summary (internal, no personal information)",textControl(draft.note,v=>set("note",v),{max:600,multiline:true}),{cls:"span-4"}),
        h("label",{class:"ws-check span-4"},reviewed,"I reviewed the named authorized source and documented evidence (not verified by this site)."),
        field("Next research action",textControl(draft.action,v=>set("action",v),{max:240}),{cls:"span-4"})):
        h("div",{class:"callout"},"Add a company in Employer pipeline before recording events."),
      h("div",{class:"btn-row"},options.length?btn(draft.id?"Save research signal":"Record research signal",()=>{
        try{
          if(!draft.id&&!owner.accounts.some(a=>a.id===draft.accountId))throw new Error("Select a saved employer account first.");
          if(!draft.id&&owner.ops.signals.length>=OPS_LIMITS.signals)throw new Error("Research signal limit reached.");
          if(draft.reviewed&&!draft.note.trim())throw new Error("Reviewed source requires an evidence summary.");
          if(draft.status==="Reviewed source"&&!draft.reviewed)throw new Error("Confirm you reviewed the source first.");
          const r=sanitizeSignal({...draft,id:draft.id||newId()});
          // Detect repeated records in a project to avoid duplicate leads. No automatic cross-project deduplication.
          if(owner.ops.signals.some(s=>s.id!==r.id&&s.accountId===r.accountId&&s.type===r.type&&s.observed===r.observed&&s.title.toLowerCase()===r.title.toLowerCase()))throw new Error("An equivalent signal already exists for this account and date.");
          if(draft.id)owner.ops.signals=owner.ops.signals.map(x=>x.id===r.id?r:x);else owner.ops.signals.push(r);
          ctx.touch(owner);owner=p;draft=empty(owner);drawForm();drawResults();notify("Signal saved as research evidence, not a verified hiring opportunity.");
        }catch(e){notify(e.message);}
      },"btn"):btn("Open employer pipeline",()=>ctx.openProject(owner.id,"accounts")),draft.id?btn("Cancel signal edit",()=>{owner=p;draft=empty(p);drawForm();}):null,btn("Return to business agenda",()=>ctx.openProject(p.id,"businessagenda"))));
  }
  const queue=()=>opportunityQueue(ctx.store.state.projects,{scope:scope==="current"?p.id:null,status:filter,type,query,includeClosed});
  function drawResults(){
    const rows=queue();
    results.replaceChildren(h("div",{class:"ws-metrics"},metric("Matching signals",String(rows.length)),metric("Reviewed evidence",String(rows.filter(x=>x.reviewed).length),"Consultant-reviewed, not externally verified"),metric("Due / overdue",String(rows.filter(x=>x.status!=="Closed"&&["Due today","Overdue"].includes(x.due)).length)),metric("Research only",String(rows.filter(x=>!x.reviewed).length))),
      rows.length?table(["Event / employer","Source evidence","Status","Follow-up / action","Actions"],rows.map(x=>[
        h("div",{},h("strong",{},x.company),h("div",{class:"note"},x.project+(x.linked?"":" · account no longer linked")),h("div",{},x.type+": "+x.title)),
        h("div",{},h("strong",{},x.source),h("div",{class:"note"},"Observed "+x.observed+(x.eventDate?" · Event "+x.eventDate:"")),h("div",{class:"note"},x.reviewed?"Consultant reviewed":"Not reviewed"),x.sourceUrl?h("a",{href:safeEvidenceUrl(x.sourceUrl),target:"_blank",rel:"noopener noreferrer",referrerpolicy:"no-referrer"},"Open recorded source"):null),
        x.status,h("div",{},x.dueDate?x.due+" · "+x.dueDate:"Unscheduled",h("div",{class:"note"},x.action||"No action recorded")),
        h("div",{class:"btn-row"},btn("Edit signal",()=>{const q=ctx.store.state.projects.find(y=>y.id===x.projectId);if(!q)return;owner=q;draft={...q.ops.signals.find(s=>s.id===x.id)};drawForm();editor.focus?.({preventScroll:true});editor.scrollIntoView?.({block:"start"});notify("Editing recorded business event.");}),
          btn("Remove signal",()=>{if(window.confirm("Delete this recorded business event? The underlying employer account remains.")){const q=ctx.store.state.projects.find(y=>y.id===x.projectId);if(!q)return;q.ops.signals=q.ops.signals.filter(s=>s.id!==x.id);ctx.touch(q);if(draft.id===x.id){owner=p;draft=empty(p);drawForm();}drawResults();}}))
      ])):h("p",{class:"muted"},"No matching business events. Save an employer and record a real, authorized evidence source."));
  }
  const closed=h("input",{type:"checkbox",onchange:e=>{includeClosed=e.currentTarget.checked;drawResults();}});
  root.append(section("Business development opportunity intelligence","Build a dated company research watchlist from authorized evidence such as expansions, awards and disclosed postings. These are research signals—not confirmed openings, demand forecasts, buying intent or permission to contact the company.",
    editor,status),
    section("Cross-project opportunity watchlist","Filter business events and track their next research actions. The site does not independently verify any report or source.",
      h("div",{class:"fields"},field("Opportunity scope",selectControl([["all","All projects"],["current","Selected project"]],scope,v=>{scope=v;drawResults();})),
        field("Opportunity stage",selectControl(["All",...SIGNAL_STATUS],filter,v=>{filter=v;drawResults();})),field("Opportunity type",selectControl(["All",...SIGNAL_TYPES],type,v=>{type=v;drawResults();})),
        field("Search employer, event, source",h("input",{type:"search",placeholder:"Filter watchlist",oninput:e=>{query=e.currentTarget.value;drawResults();}})),h("label",{class:"ws-check span-4"},closed,"Include closed projects")),
      results,btn("Export opportunity watchlist (internal CSV)",()=>downloadCsv("opportunity-research-watchlist.csv",[["Project","Company","Type","Headline","Source","Public URL","Observed date","Event date","Consultant reviewed","Stage","Due date","Evidence note","Next research action"],...queue().map(x=>[x.project,x.company,x.type,x.title,x.source,x.sourceUrl,x.observed,x.eventDate,x.reviewed?"Yes (self-attested)":"No",x.status,x.dueDate,x.note,x.action])]))));
  drawForm();drawResults();return root;
}
