// Transparent, local-only recruiting intake and scenario calculations.
// These are heuristics using the existing bundled OEWS data, not a candidate availability model.
import { LEVELS, payAt, percentileOf, miles, money, pctLabel } from "./math.js";

export const MODES = {
  explore: "Market exploration", local: "On-site / hybrid", relocation: "Relocation sourcing", remote: "Remote sourcing"
};
export const JD_LIMIT = 12000;
export const SCENARIO_LIMIT = 4;

// Curated terms supplement the site's existing title mappings. Titles and duty clues
// are kept distinct; a term appearing in a JD is not proof of occupational fit.
const RULES = {
  "17-2011": [["aerospace engineer","aeronautical engineer","propulsion engineer","stress engineer"],["aircraft structures","aerodynamics","flight test","propulsion","spacecraft","airworthiness"]],
  "17-2021": [["agricultural engineer","biosystems engineer"],["irrigation systems","agricultural machinery","farm equipment"]],
  "17-2031": [["biomedical engineer","bioengineer","medical device engineer"],["medical devices","biocompatibility","design controls","iso 13485"]],
  "17-2041": [["chemical engineer","process engineer"],["mass transfer","chemical process","distillation","process simulation","aspen plus","piping and instrumentation"]],
  "17-2051": [["civil engineer","structural engineer","geotechnical engineer","traffic engineer","bridge engineer","transportation engineer","land development engineer"],["civil 3d","site grading","stormwater","geotechnical","roadway design","structural analysis","hydraulic modeling"]],
  "17-2061": [["computer hardware engineer","hardware engineer"],["fpga","embedded hardware","board bring up","computer architecture","digital logic"]],
  "17-2071": [["electrical engineer","controls engineer","automation engineer","power engineer","substation engineer"],["plc","scada","power distribution","electrical schematics","relay protection","power systems"]],
  "17-2072": [["electronics engineer","rf engineer","electronics design engineer"],["rf design","radio frequency","analog circuits","pcb layout","signal integrity","microwave design"]],
  "17-2081": [["environmental engineer","water treatment engineer"],["water treatment","wastewater treatment","air quality","environmental remediation","environmental permitting"]],
  "17-2111": [["safety engineer","ehs engineer","fire protection engineer"],["hazard analysis","process safety","osha","fire protection","safety systems"]],
  "17-2112": [["industrial engineer","manufacturing engineer","quality engineer","process engineer"],["lean manufacturing","six sigma","process improvement","time studies","production line","root cause analysis","ppap"]],
  "17-2121": [["marine engineer","naval architect"],["ship design","marine systems","shipbuilding","hydrodynamics"]],
  "17-2131": [["materials engineer","metallurgical engineer"],["metallurgy","material characterization","failure analysis","materials testing","heat treatment"]],
  "17-2141": [["mechanical engineer","mechanical design engineer","product design engineer","hvac engineer","mep mechanical engineer"],["solidworks","mechanical design","gd t","finite element analysis","thermal analysis","hvac","mechanical systems"]],
  "17-2151": [["mining engineer","geological engineer"],["mine planning","rock mechanics","mine ventilation","mineral extraction"]],
  "17-2161": [["nuclear engineer"],["reactor design","nuclear safety","radiation shielding","nuclear systems"]],
  "17-2171": [["petroleum engineer","reservoir engineer","drilling engineer"],["reservoir modeling","well design","oil and gas production","drilling operations"]],
  "17-2199": [["systems engineer","reliability engineer","robotics engineer","mechatronics engineer"],["systems engineering","requirements traceability","reliability analysis","systems integration","robotics"]],
  "11-9041": [["engineering manager","director of engineering","engineering director"],["manage engineering teams","engineering budgets","direct reports","engineering leadership"]],
  "17-3011": [["civil drafter","architectural drafter"],["civil drafting","architectural drafting","construction drawings","cad drafting"]],
  "17-3012": [["electrical drafter","electronics drafter","electrical designer"],["electrical drafting","wiring diagrams","electrical drawings"]],
  "17-3013": [["mechanical drafter","mechanical designer","cad designer"],["mechanical drafting","detail drawings","assembly drawings","cad drawings"]],
  "17-3019": [["drafter","drafting technician"],["drafting standards","technical drawings"]],
  "17-3021": [["aerospace technician","test technician","aerospace engineering technician"],["flight test instrumentation","aerospace testing","aircraft test equipment"]],
  "17-3022": [["civil engineering technician","civil technician"],["construction materials testing","field inspection","civil engineering drawings"]],
  "17-3023": [["electrical technician","electronics technician","electrical engineering technician"],["circuit troubleshooting","oscilloscope","electronics testing","electrical testing"]],
  "17-3024": [["mechatronics technician","electromechanical technician","electro mechanical technician"],["robot maintenance","electromechanical systems","industrial automation maintenance"]],
  "17-3025": [["environmental technician","environmental engineering technician"],["environmental sampling","water sampling","field sampling"]],
  "17-3026": [["industrial engineering technician","industrial technician"],["production monitoring","work measurement","manufacturing testing"]],
  "17-3027": [["mechanical engineering technician","mechanical technician"],["mechanical testing","prototype assembly","mechanical troubleshooting"]],
  "17-3028": [["calibration technician","metrology technician"],["calibration","metrology","measurement uncertainty"]],
  "17-3029": [["engineering technician"],["engineering test support","prototype testing"]],
  "17-3031": [["survey technician","mapping technician"],["survey field crew","total station","survey equipment","mapping data"]],
  "11-9021": [["construction manager","construction project manager"],["construction scheduling","subcontractor management","construction budget"]],
  "13-1051": [["cost estimator","construction estimator","estimator"],["quantity takeoff","bid preparation","cost estimating","takeoffs"]],
  "47-1011": [["construction superintendent","superintendent","construction foreman","site supervisor"],["jobsite supervision","field crews","site safety","daily construction reports"]],
  "47-4011": [["building inspector","construction inspector"],["building codes","construction inspection","code compliance"]],
  "17-1022": [["land surveyor","professional surveyor","surveyor"],["boundary survey","land surveying","legal descriptions","survey plats"]],
  "13-1082": [["project management specialist","project engineer","project manager"],["project controls","project schedules","stakeholder management","project budgets"]],
  "17-1011": [["architect","project architect","architectural designer"],["architectural design","building design","revit","building information modeling"]]
};

const SIGNALS = [
  ["Professional license", ["professional engineer","pe license","p e license","licensed pe","professional licensure","professional land surveyor"], "Is the license legally or contractually required at start, or can it be obtained later?"],
  ["Security clearance", ["security clearance","active clearance","secret clearance","top secret clearance"], "Confirm the exact clearance requirement and whether it must already be active."],
  ["Degree", ["bachelor s degree","bachelors degree","bachelor degree","master s degree","masters degree","bs degree","b s degree","engineering degree","degree in engineering","bachelor of science"], "Can demonstrably equivalent experience meet this requirement?"],
  ["Industry credential", ["pmp certification","pmp","six sigma","pmp certified","leed","iso 13485","nicet","eit certification","engineer in training"], "Which credentials are essential at hire, and which can be earned after starting?"],
  ["Worksite", ["on site","onsite","hybrid","remote","in office"], "Confirm required days on site and whether remote exceptions are possible."],
  ["Travel / schedule", ["travel required","percent travel","overnight travel","second shift","third shift","night shift","weekend","rotating shift","on call"], "What travel or shift requirements are non-negotiable?"],
  ["CAD / design tools", ["solidworks","autocad","civil 3d","revit","creo","catia","nx cad","inventor","gd t"], "Which software skills are necessary on day one versus transferable from comparable tools?"],
  ["Simulation / analysis", ["ansys","abaqus","nastran","matlab","simulink","finite element analysis","fea","computational fluid dynamics","cfd"], "Which analysis competencies must be demonstrated, independent of a specific tool?"],
  ["Controls / electrical", ["plc","scada","allen bradley","siemens tia portal","eplan","altium","fpga","pcb","labview"], "Which platforms are essential, and can comparable controls experience transfer?"],
  ["Manufacturing / quality", ["ppap","apqp","six sigma","lean manufacturing","cnc","8d","root cause analysis","as9100","iso 9001"], "Which production processes or quality standards are essential?"],
  ["Construction / project tools", ["primavera p6","procore","bluebeam","microsoft project","quantity takeoff","bim"], "Which project tools or construction methods are mandatory?"],
  ["Industry experience", ["aerospace","defense","medical device","semiconductor","oil and gas","nuclear","automotive","pharmaceutical","data center"], "Would adjacent regulated-industry experience satisfy the underlying technical need?"]
];

export function normalizeText(value) {
  return String(value ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
const tokenMatch = (normalized, phrase) => {
  const p = normalizeText(phrase);
  return Boolean(p && (" " + normalized + " ").includes(" " + p + " "));
};
const unique = (a) => [...new Set(a)];

function sectionKind(line) {
  const s = normalizeText(line);
  if (/^(required|minimum|essential|mandatory)( qualifications| requirements| skills| experience)?$/.test(s)) return "Required";
  if (/^(preferred|desired|nice to have|bonus)( qualifications| requirements| skills| experience)?$/.test(s)) return "Preferred";
  if (/^(job description|duties|responsibilities|about us|benefits|qualifications|overview|compensation|what you ll do|job summary)$/.test(s)) return "Review";
  return null;
}
export function requirementKind(line, section = "Review") {
  const s = normalizeText(line);
  // A line can mention two requirements or negation. Never infer which term
  // is required from mixed or negated language.
  if (/\b(not required|not necessary|no requirement|not mandatory|optional|not preferred)\b/.test(s)) return "Review";
  const req = /\b(required|must|mandatory|minimum|essential)\b/.test(s);
  const pref = /\b(preferred|desired|nice to have|a plus|bonus)\b/.test(s);
  if (req && pref) return "Review";
  if (req) return "Required";
  if (pref) return "Preferred";
  return section;
}

export function analyzeDescription(text, meta) {
  const raw = String(text ?? "").slice(0, JD_LIMIT);
  const normalized = normalizeText(raw);
  const suggestions = [];
  for (const occ of meta.occupations) {
    const [extraTitles, clues] = RULES[occ.code] || [[],[]];
    const mapped = meta.titles.filter(t => t.occ === occ.code).map(t => t.title);
    const titleTerms = unique([...extraTitles, ...mapped, occ.name]);
    const titles = titleTerms.filter(t => tokenMatch(normalized,t));
    const duties = clues.filter(t => tokenMatch(normalized,t));
    if (!titles.length && !duties.length) continue;
    // Do not count repetitions or nested title phrases as independent evidence.
    const maximal = titles.filter(t => !titles.some(other => normalizeText(other).length > normalizeText(t).length && tokenMatch(normalizeText(other),t)));
    const titleEvidence = maximal.length > 0;
    suggestions.push({ code:occ.code, name:occ.name, titles: maximal, duties, titleEvidence,
      rank: (titleEvidence ? 4 : 0) + Math.min(duties.length,3) });
  }
  suggestions.sort((a,b) => b.rank-a.rank || b.duties.length-a.duties.length || a.name.localeCompare(b.name));
  const signals = new Map();
  let section = "Review";
  for (const line of raw.split(/\r?\n|;/)) {
    const trimmed = line.trim(); if (!trimmed) continue;
    const heading = sectionKind(trimmed);
    if (heading) { section=heading; continue; }
    const kind = requirementKind(trimmed,section), s = normalizeText(trimmed);
    if (/\b(experience|background|minimum|at least)\b/.test(s)) {
      const years=[...trimmed.matchAll(/\b\d{1,2}(?:\s*(?:-|–|to)\s*\d{1,2})?\s*\+?\s*years?\b/gi)].map(m=>m[0].toLowerCase());
      if (years.length) {
        const label="Years of experience";
        if (!signals.has(label)) signals.set(label,{label,question:"Which specific duties and demonstrated capabilities justify the experience threshold? Confirm the minimum versus preferred experience.",terms:new Map()});
        const entry=signals.get(label);
        for(const term of years){const kinds=entry.terms.get(term)||new Set();kinds.add(kind);entry.terms.set(term,kinds);}
      }
    }
    for (const [label, terms, question] of SIGNALS) {
      let found=terms.filter(t=>tokenMatch(s,t));
      if (!found.length) continue;
      if (!signals.has(label)) signals.set(label,{ label, question, terms:new Map() });
      const entry = signals.get(label);
      for (const t of found) {
        const kinds=entry.terms.get(t) || new Set(); kinds.add(kind); entry.terms.set(t,kinds);
      }
    }
  }
  const extracted = [...signals.values()].map(s => ({
    label:s.label, question:s.question,
    matches:[...s.terms].map(([term,kinds])=>({ term, kind:kinds.size===1 ? [...kinds][0] : "Review" }))
  }));
  return { suggestions:suggestions.slice(0,5), signals:extracted, truncated:String(text??"").length>JD_LIMIT };
}

export function starterBoolean(code, meta, selected = []) {
  const aliases=RULES[code]?.[0] || [];
  const mapped=meta.titles.filter(t=>t.occ===code).map(t=>t.title);
  const titleTerms=unique([...aliases,...mapped].map(t=>String(t).toLowerCase().replace(/["()]/g," ").replace(/\s+/g," ").trim())).filter(Boolean).slice(0,6);
  if (!titleTerms.length) titleTerms.push(meta.occupations.find(o=>o.code===code)?.name || "engineer");
  const quote=t=>'"'+String(t).replace(/["\r\n]/g," ").trim().slice(0,100)+'"';
  const extra=unique(selected.map(t=>String(t).trim()).filter(Boolean)).slice(0,4);
  return "(" + titleTerms.map(quote).join(" OR ") + ")" + (extra.length ? " AND (" + extra.map(quote).join(" OR ") + ")" : "");
}

const finitePositive = x => x != null && Number.isFinite(Number(x)) && Number(x)>0;
export function referencePercentile(level) {
  const band=LEVELS[level]?.band;
  return band ? (band[0]+band[1])/2 : 50;
}
export function budgetPlan(row,factor,{lo,hi,target,level="any"}={}) {
  const values=[lo,hi].filter(finitePositive).map(Number).sort((a,b)=>a-b);
  const band=values.length ? [values[0],values.at(-1)] : null;
  const pct=referencePercentile(level);
  const reference=payAt(pct,row,factor);
  const explicit=finitePositive(target) ? Number(target) : null;
  const working=explicit ?? (band ? (band[0]+band[1])/2 : (reference != null ? Math.round(reference) : null));
  const basis=explicit != null ? "Entered search target" : band ? (band[0]===band[1] ? "Entered base salary" : "Range midpoint") : "Illustrative reference (no budget entered)";
  const outside=band && explicit!=null && (explicit<band[0] || explicit>band[1]);
  return {band,pct,reference,working,basis,outside:Boolean(outside),illustrative:!band&&explicit==null,
    percentile:working!=null ? percentileOf(working,row,factor) : null,
    gap:working!=null&&reference!=null ? Math.max(0,reference-working) : null,
    ceilingGap:band&&reference!=null ? Math.max(0,reference-band[1]) : null,
    roundedReference:reference!=null ? Math.ceil((reference-0.00001)/1000)*1000 : null};
}

const coords=a=>a&&Number.isFinite(a.lat)&&Number.isFinite(a.lon);
export function rankMarkets(rows,areaMap,{mode="explore",destination="99",minEmployment=100,radius=60,target,pct=50,factor=1}={}) {
  const home=areaMap.get(destination);
  if (["local","relocation"].includes(mode) && (!home||home.id==="99"))
    return {rows:[],blocked:"Select a specific hiring metro to evaluate on-site, hybrid or relocation sourcing."};
  if (mode==="local"&& !coords(home)) return {rows:[],blocked:"The selected metro has no usable center coordinates for radius screening."};
  if (!finitePositive(target)) return {rows:[],blocked:"Enter a comparison salary to evaluate metro wage alignment."};
  const out=[];
  for (const [id,r] of rows) {
    const a=areaMap.get(id);
    if (id==="99" || !a || !finitePositive(r.emp) || Number(r.emp)<minEmployment) continue;
    if (mode==="relocation" && id===destination) continue;
    const dist=coords(a)&&coords(home) ? miles(home.lat,home.lon,a.lat,a.lon) : null;
    if (mode==="local" && (dist==null || dist>radius)) continue;
    const median=payAt(50,r,factor), reference=payAt(pct,r,factor);
    if (median==null || reference==null) continue;
    const gap=Math.max(0,reference-target);
    out.push({id,name:a.short,employment:Number(r.emp),lq:r.lq,median,reference,rank:percentileOf(target,r,factor),
      gap,aligned:gap<0.01,distance:dist});
  }
  out.sort((a,b)=>Number(b.aligned)-Number(a.aligned) || (a.aligned&&b.aligned ? b.employment-a.employment : a.gap-b.gap || b.employment-a.employment) || a.name.localeCompare(b.name));
  return {rows:out,blocked:null};
}

export function filterEmployers(rows,{area="99",query="",minFilings=1,includeStaffing=false}={}) {
  const q=normalizeText(query);
  return rows.filter(r=>r.area===area && Number(r.filings)>=minFilings && (includeStaffing||!r.staffing) &&
    (!q || normalizeText(r.employer+" "+r.title).includes(q)))
    .sort((a,b)=>b.filings-a.filings || String(a.employer).localeCompare(String(b.employer)));
}

export function buildSnapshot({model,params,budget,marketResult,mode,minEmployment,radius,sourceYear,basis}) {
  const requested=String(params.area || "99");
  return { occupation:model.o.name, title:model.title, requested, location:model.a.short, fallback:model.fallback,
    industry:model.ind?.name||"All industries", level:model.lvl.label, sourceYear, basis, mode, minEmployment, radius,
    budget:budget.band ? [...budget.band] : null, target:budget.working, targetBasis:budget.basis, outside:budget.outside,
    reference:budget.reference, referencePct:budget.pct, gap:budget.gap, ceilingGap:budget.ceilingGap,
    percentile:budget.percentile ? pctLabel(budget.percentile) : "Unavailable",
    markets:marketResult.blocked ? null : marketResult.rows.length,
    aligned:marketResult.blocked ? null : marketResult.rows.filter(r=>r.aligned).length,
    top:marketResult.rows.slice(0,3).map(r=>({name:r.name,employment:r.employment,gap:r.gap,aligned:r.aligned})),
    blocked:marketResult.blocked
  };
}
export function planBrief(s,{requestedLabel=s.requested}={}) {
  const range=s.budget ? s.budget[0]===s.budget[1] ? money(s.budget[1]) : money(s.budget[0])+"–"+money(s.budget[1]) : "Not provided";
  const lines=[
    "ENGINEERING SEARCH STRATEGY", s.title+" | "+requestedLabel, "",
    "Market benchmark: "+s.occupation+" · "+s.industry+" · "+s.level,
    s.basis,
    ...(s.fallback?["Requested metro does not have a published estimate in the bundled data; compensation comparison is national, not local."]:[]),
    "Proposed annual base pay: "+range,
    "Comparison salary: "+money(s.target)+" ("+s.targetBasis+"). Market percentile: "+s.percentile+".",
    "Assumed reference: P"+s.referencePct+" = "+money(s.reference)+". "+(s.gap==null?"Reference gap unavailable.":s.gap<0.01?"Comparison salary meets the assumed reference.":"Gap to assumed reference: "+money(s.gap)+"."),
    ...(s.outside?["The entered target is outside the stated range; confirm approval before outreach."]:[]),
    "", "SOURCING SCREEN | "+MODES[s.mode],
    s.blocked||("Metro filters: at least "+s.minEmployment.toLocaleString()+" employed in the occupation"+(s.mode==="local"?", within "+s.radius+" center-to-center miles":"")+". "+s.aligned+" of "+s.markets+" qualifying metros meet the reference at the comparison salary."),
    ...(s.top.length?["Illustrative first markets:",...s.top.map(r=>"• "+r.name+" — "+r.employment.toLocaleString()+" reported employment; "+(r.aligned?"meets reference":"gap "+money(r.gap)))]:[]),
    "", "DECISIONS TO CONFIRM",
    "• Confirm hiring target, approved ceiling, total rewards and flexibility.",
    "• Separate essential skills, licenses and worksite requirements from trainable preferences.",
    "• Confirm acceptable adjacent industries and geographic restrictions before outreach.",
    "", "Method: Existing OEWS wage and employment estimates; experience-level reference is an assumed percentile, not measured pay by experience. Market ordering uses wage alignment and employment; employment is not available candidates. Relocation interest, individual qualifications and time to fill are not predicted."
  ];
  return lines.join("\n");
}

export function csvEncode(rows) {
  return rows.map(row=>row.map(value=>{
    if (value==null) return "";
    let s=String(value);
    // Spreadsheet cells with user- or dataset-sourced text cannot become formulas.
    if (typeof value==="string" && /^[\s]*[=+\-@\t\r]/.test(s)) s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }).join(",")).join("\r\n");
}
