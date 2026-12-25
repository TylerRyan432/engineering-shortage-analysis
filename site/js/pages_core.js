// Home, Price a role, Check an offer.
import { MODES } from "./modes.js";
import { stageSearchProject } from "./workspace_handoff.js";
import { D, employers } from "./data.js";
import { LEVELS, bandCoverage, payAt, percentileOf, positioning, tone, payOptions, ordinal, money, k, round, reachText, pctLabel } from "./math.js";
import { h, field, numberInput, num, kpis, table, payChart, pill, combo } from "./ui.js";
import { roleSetup, model, modelNotes, basisLine, writeParams, carry, DEFAULT, pageLink, clearPrivate, normalizeParams, syncNav } from "./model.js";

const ICONS = {
  price: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  offer: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
  locations: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>',
  strategy: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h10M4 18h7M17 15v6m-3-3h6"/></svg>',
  workspace: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M9 6V3h6v3M3 12h18m-11 0v3h4v-3"/></svg>',
  report: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
};
export const scenarioCards = (params=null,filter=null) => [
  ["price", "Price a role", "What should we pay? Market pay by experience level, where a proposed range lands, and what it would take to compete."],
  ["offer", "Check an offer", "Is this offer or counteroffer competitive? Where it ranks, the raise it gives the candidate, and what to move to."],
  ["locations", "Compare locations", "Where the talent is, what it costs in each metro, and relocation and remote pay comparisons on a map."],
  ["strategy", "Search strategy", "Map a job description, assess the search target, compare sourcing markets and test alternate scenarios."],
  ["workspace", "Consultant workspace", "Save searches, record funnel outcomes, compare packages and contract costs, and build an employer research pipeline."],
  ["report", "Client report", "A decision brief for the hiring manager and HR: bottom line, pay options, competitors and next steps, as a PDF."],
].filter(([id])=>!filter||filter.includes(id)).map(([id, t, d]) => h("a", { class: "card scenario", href: params?pageLink(id,params):`#/${id}` }, h("div", { class: "icon", html: ICONS[id] }), h("h3", {}, t), h("p", { class: "muted" }, d), h("span", { class: "go" }, "Start →")));

export function home(app) {
  const m = D.meta;
  const fams = m.families.map((f) => `${m.occupations.filter((o) => o.family === f).length} ${f.toLowerCase()}`);
  let role = "t:Mechanical engineer", where = "99";
  const roleItems = m.titles.map((t) => ({ value: "t:" + t.title, label: t.title, group: "Common job titles" }))
    .concat(m.occupations.map((o) => ({ value: "o:" + o.code, label: o.name, group: o.family })));
  const links=[];
  const chosenParams = () => {
    const p = { area: where };
    if (role.startsWith("t:")) { const t = m.titles.find((x) => x.title === role.slice(2)); Object.assign(p, { title: t.title, occ: t.occ, cmp: t.compare || "" }); }
    else p.occ = role.slice(2);
    return p;
  };
  const go = page => { location.hash = pageLink(page,chosenParams()); };
  const scopeLink=(page,label,cls)=>{const a=h("a",{class:cls,href:pageLink(page,chosenParams())},label);links.push([a,page]);return a;};
  const refreshLinks=()=>{for(const [a,page] of links)a.href=pageLink(page,chosenParams());syncNav(chosenParams());};
  const totalFilings = m.occupations.reduce((s, o) => s + (o.filings || 0), 0);
  const indCells = Object.values(D.industries).reduce((s, v) => s + v.length, 0);
  app.append(
    h("section", { class: "hero" }, h("div", { class: "wrap" },
      h("span", { class: "eyebrow" }, "Engineering & construction pay intelligence"),
      h("h1", {}, "Plan engineering searches with market evidence."),
      h("p", { class: "lead" }, `Benchmark pay, assess hiring constraints, compare sourcing markets and create client-ready reports for ${m.occupations.length} engineering, technician and construction occupations across ${D.areas.length - 1} metro areas. Built on public federal data and explicit modeling assumptions.`),
      h("div", { class: "quick" },
        field("Job title", combo({ items: roleItems, value: role, onPick: (v) => {role=v;refreshLinks();} })),
        field("Location", combo({ items: D.areas.map((a) => ({ value: a.id, label: a.id === "99" ? "United States (national)" : a.short, keys: a.name })), value: where, onPick: (v) => {where=v;refreshLinks();} })),
        h("div", {class:"home-quick-actions"}, h("button", { class: "btn", onclick: () => go("strategy") }, "Build search plan"), h("button",{class:"btn ghost",onclick:()=>go("price")},"See market pay"))))),
    h("section", { class: "section" }, h("div", { class: "wrap" },
      h("h2", {}, "Choose how you want to work"),
      h("div", { class: "grid cols-3 mode-cards" }, MODES.map(mode=>h("div",{class:"card mode-card"},h("h3",{},mode.label),h("p",{class:"muted"},mode.description),scopeLink(mode.id,"Open "+mode.label,"btn"),h("div",{class:"mode-card-links"},mode.tools.map(([id,label])=>scopeLink(id,label)))))))),
    h("section", { class: "section", style: { paddingTop: 0 } }, h("div", { class: "wrap" },
      h("div", { class: "card stats" },
        h("div", { class: "stat" }, h("b", {}, m.occupations.length), h("span", {}, fams.join(", "))),
        h("div", { class: "stat" }, h("b", {}, (D.areas.length - 1).toLocaleString()), h("span", {}, "metro areas with location, distance and price level")),
        h("div", { class: "stat" }, h("b", {}, indCells.toLocaleString()), h("span", {}, "occupation-by-industry pay benchmarks")),
        h("div", { class: "stat" }, h("b", {}, totalFilings.toLocaleString()), h("span", {}, `employer wage filings (${m.lca_period.split(",")[0]})`))))),
    h("section", { class: "section", style: { paddingTop: 0 } }, h("div", { class: "wrap" },
      h("h2", {}, "How it works"),
      h("div", { class: "grid cols-3 steps" },
        h("div", { class: "card" }, h("h3", {}, "Pick the role and place"), h("p", { class: "muted" }, "Search a job title or occupation, a metro area and, if it matters, the industry. Titles map to the BLS occupation that best matches the duties.")),
        h("div", { class: "card" }, h("h3", {}, "See where pay lands"), h("p", { class: "muted" }, "Market percentiles aged to today, typical pay by experience level, and where any range or offer ranks against them.")),
        h("div", { class: "card" }, h("h3", {}, "Decide and share"), h("p", { class: "muted" }, "Compare pay options, sourcing markets and employer research leads, then prepare a client-ready PDF."))))));
}

export function marketHub(app,params){
  const role=params.title||D.meta.occupations.find(o=>o.code===params.occ)?.name||params.occ;
  const market=D.areas.find(a=>a.id===params.area)?.name||"United States";
  app.append(pageHead("Market Intelligence","Find the right compensation benchmark, check a proposed offer, compare locations or create a report."),
    h("section",{class:"section"},h("div",{class:"wrap"},h("div",{class:"card market-context"},h("div",{},h("span",{class:"note"},"Selected market context"),h("h2",{},role+" · "+market),h("p",{class:"note"}, "BLS OEWS May "+D.meta.year+" wage snapshot. Adjusted estimates and assumptions are labeled in each tool.")),h("a",{class:"btn ghost",href:pageLink("price",params)},"Change role or market")),h("div",{class:"grid scenario-grid"},scenarioCards(params,["price","offer","locations","report"])))));
}
function pageHead(title, sub) { return h("section", { class: "page-head" }, h("div", { class: "wrap" }, h("h1", {}, title), h("p", {}, sub))); }
export function nextSteps(params, here) {
  const opts = [["price", "Price this role"], ["offer", "Check an offer"], ["locations", "Compare locations"], ["strategy", "Build a search strategy"], ["workspace", "Open consultant workspace"], ["report", "Build a client report"]].filter(([id]) => id !== here);
  return h("div", { class: "card" }, h("h3", {}, "Keep going with this role"),
    h("div", { class: "next" }, opts.map(([id, t]) => h("a", { class: "btn ghost", href: pageLink(id, params) }, t + " →"))));
}

// a page = head + setup card + results that refresh on change
export function scaffold(app, { id, title, sub, params, extra, render, levelLabel }) {
  const results = h("div", { class: "wrap results", "aria-live": "polite" });
  let timer, revision = 0;
  const refresh = () => { clearTimeout(timer); const seq = ++revision; results.setAttribute("aria-busy", "true"); results.inert = true; timer = setTimeout(async () => {
    if (!results.isConnected) return;
    results.setAttribute("aria-busy", "true");
    try { const out = await render(); if (seq === revision && results.isConnected) results.replaceChildren(...[].concat(out)); }
    catch (e) { console.error(e); if (seq === revision && results.isConnected) results.replaceChildren(h("div", { class: "callout warn" }, "Something went wrong loading this view: " + e.message)); }
    finally { if (seq === revision) { results.setAttribute("aria-busy", "false"); results.inert = false; } }
  }, 120); };
  const onChange = (patch) => {
    const next = normalizeParams({ ...params, ...patch });
    Object.keys(params).forEach((key) => delete params[key]); Object.assign(params, next);
    if (results.isConnected) writeParams(id, params);
    refresh();
  };
  const setup = h("section", { class: "wrap" }, h("div", { class: "card setup" }, h("h2", {}, "The role"),
    roleSetup(params, onChange, { levelLabel }), extra ? extra(onChange) : null,
    h("div", { class: "share-tools" },
      h("button", { class: "btn ghost small", type: "button", onclick: () => copyLink(id, params, false) }, "Copy market link"),
      h("button", { class: "btn ghost small", type: "button", onclick: () => copyLink(id, params, true) }, "Copy link with proposed pay range"),
      h("button", { class: "btn ghost small", type:"button", onclick: () => window.open(pageLink(id, params), "_blank", "noopener") }, "Duplicate market search"),
      h("span", { class: "note" }, "Market links exclude private inputs. The proposed base-pay range appears in the address bar and in the second link."))));
  app.append(pageHead(title, sub), setup, results);
  refresh();
  return { refresh, onChange };
}

async function copyLink(id, params, includeBand) {
  const url = new URL(pageLink(id, params, { includeBand }), location.href).href;
  try { await navigator.clipboard.writeText(url); }
  catch { window.prompt("Copy this link", url); return; }
  const status = document.querySelector(".share-tools .note");
  if (status) status.textContent = includeBand ? "Copied: includes proposed pay range, not private inputs." : "Copied: market context only; no proposed pay or candidate details.";
}

function levelTable(m) {
  const rows = ["entry", "intermediate", "senior", "lead"].map((key) => {
    const L = LEVELS[key]; const [a, b] = L.band.map((p) => payAt(p, m.row, m.factor));
    return [h("span", {}, L.label), `${ordinal(L.band[0])}–${ordinal(L.band[1])}`, `${k(a)} – ${k(b)}`, key];
  });
  return table(["Experience level", "Market percentiles", "Assumed level pay"], rows.map((r) => r.slice(0, 3)),
    { numCols: [2], hlRow: (r) => rows.find((x) => x[0] === r[0])[3] === (m.lvlKey || "") });
}

async function employerCard(m, { limit = 6, title = "Employers filing wages for this occupation" } = {}) {
  const e = await employers(m.code);
  if(e.available===false) return h("div",{class:"card"},h("h3",{},title),h("p",{class:"note"},"Employer filing data is unavailable in the bundled snapshot or could not be loaded. No conclusion about hiring can be drawn."));
  let rows = e.rows.filter((r) => r.area === m.a.id && !r.staffing);
  let scope = m.a.id === "99" ? "nationwide" : `in ${m.a.short}`;
  if (rows.length < 3 && m.a.id !== "99") { rows = e.rows.filter((r) => r.area === "99" && !r.staffing); scope = "nationwide (few local filings)"; }
  const count = rows.length, filings = rows.reduce((s, r) => s + r.filings, 0);
  rows = rows.sort((a, b) => b.filings - a.filings).slice(0, limit);
  if (!rows.length) return h("div", { class: "card" }, h("h3", {}, title), h("p", { class: "muted" }, `No visa wage filings for ${m.o.name.toLowerCase()} in ${e.period}. This is not evidence of no hiring or no competition.`));
  return h("div", { class: "card" }, h("h3", {}, title),
    h("p", { class: "note" }, `U.S. Department of Labor visa wage filings ${scope}, ${e.period}. Wage commitments by employers (titles and levels vary), not job postings. Likely staffing firms excluded. Showing ${Math.min(limit, count)} of ${count} employers (${filings} filings in scope). Not verified competitors.`),
    filings < 20 || count < 5 ? h("div", { class: "callout warn" }, "Limited sample: use as employer leads, not a representative wage benchmark.") : null,
    table(["Employer", "Filings", "Median filed wage", "Most common title"], rows.map((r) => [r.employer, r.filings, money(r.median), r.title]), { numCols: [1, 2] }));
}

function supplyText(m) {
  const emp = m.row.emp, lq = m.row.lq;
  if (m.a.id === "99") return `About ${emp.toLocaleString()} people work as ${m.o.name.toLowerCase()} in the U.S.`;
  const conc = lq == null ? "" : lq >= 1.2 ? `, ${lq.toFixed(1)}× the national concentration` : lq <= 0.8 ? `, a lower concentration than average (${lq.toFixed(1)}×)` : ", close to the national average concentration";
  return `About ${emp ? emp.toLocaleString() : "an unpublished number of"} people work as ${m.o.name.toLowerCase()} in the ${m.a.short} area${conc}.`;
}

export function price(app, params) {
  let loIn, hiIn, targetIn;
  scaffold(app, {
    id: "price", title: "Price a role", params,
    sub: "Benchmark this role by market, industry and assumed experience level. Add a proposed range to assess compensation positioning.",
    extra: (onChange) => {
      loIn = numberInput(params.lo, { placeholder: "e.g. 110000" }); hiIn = numberInput(params.hi, { placeholder: "e.g. 140000" });
      targetIn = numberInput(params.target, { placeholder: "Optional" });
      const upd = () => onChange({ lo: num(loIn) || "", hi: num(hiIn) || "", target: num(targetIn) || "" });
      targetIn.addEventListener("change", upd);
      loIn.addEventListener("change", upd); hiIn.addEventListener("change", upd);
      return h("details", { class: "more", open: params.lo || params.hi ? true : null }, h("summary", {}, "Have a proposed pay range? Add it"),
        h("div", { class: "fields" }, field("Range from ($)", loIn), field("to ($)", hiIn), field("Expected hiring salary ($)", targetIn, { hint: "(private; optional)" }), h("p", { class: "note span-4" }, "If blank, the range midpoint is assessed. A range ceiling is not a promised hiring salary.")));
    },
    render: async () => {
      const request={...params};
      const m = await model(request); m.lvlKey = request.lvl;
      const out = [...modelNotes(m)];
      const L = m.lvl.band ? m.lvl : { band: [25, 75], label: "all experience levels" };
      const [a, b] = L.band.map((p) => payAt(p, m.row, m.factor));
      const lo = +params.lo || 0, hi = +params.hi || 0, hasBand = lo > 0 || hi > 0;
      out.push(h("div", { class: "card answer" },
        h("div", { class: "kicker" }, `${m.title} · ${m.a.id === "99" ? "United States" : m.a.short}${m.ind ? " · " + m.ind.name : ""}`),
        h("div", { class: "big" }, `${k(round(a))} – ${k(round(b))}`),
        h("p", {}, `${m.lvl.band ? "Assumed experience-level" : "Middle-half"} pay for ${L.label.toLowerCase()}: the ${ordinal(L.band[0])} to ${ordinal(L.band[1])} percentile of the market. The median is ${money(round(m.median))}.`),
        h("div",{class:"btn-row benchmark-handoff"},
          h("button",{class:"btn",type:"button",onclick:()=>{
            if(!window.confirm("Create a new search project with this selected role, requested market, proposed pay range and any entered private target? No candidate data or reports will be copied. Your existing workspace saving preference applies."))return;
            stageSearchProject(request,{source:"benchmark",target:request.target});
            location.hash=pageLink("search",request,{includeBand:false});
          }},"Start search project from benchmark"),
          h("a",{class:"btn ghost",href:pageLink("strategy",request)},"Plan this search"))));
      out.push(kpis([["Market median", k(m.median), `BLS published ${k(m.row.p50)} (May ${D.meta.year})`],
        ["Middle half of the market", `${k(payAt(25, m.row, m.factor))} – ${k(payAt(75, m.row, m.factor))}`, "25th to 75th percentile"],
        ["People in this role", m.row.emp ? m.row.emp.toLocaleString() : "n/a", m.a.id === "99" ? "Nationwide" : `In the ${m.a.short} area`],
        ["90th percentile", `${m.row.p90 == null ? "n/a" : k(m.row.p90 * m.factor) + "+"}`, "90th percentile"]]));
      const band = hasBand ? [Math.min(lo || hi, hi || lo), Math.max(lo, hi)] : null;
      out.push(h("div", { class: "card" }, h("h3", {}, "Where pay sits in this market"), payChart(m.row, m.factor, { band, level: m.levelRange }),
        h("p", { class: "note", style: { marginTop: "10px" } }, basisLine(m))));
      if (band) {
        const cov = bandCoverage(band[0], band[1], m.row, m.factor);
        const target = +params.target || 0;
        const useTarget = target >= band[0] && target <= band[1];
        const assessed = useTarget ? target : (band[0] + band[1]) / 2;
        const assessedRank = percentileOf(assessed, m.row, m.factor);
        const pos = positioning(assessedRank);
        const opts = payOptions(m.row, m.factor, band[0], band[1]);
        out.push(h("div", { class: "card" }, h("h3", {}, "Your proposed range"),
          h("p", {}, `${band[0] === band[1] ? money(band[0]) : money(band[0]) + "–" + money(band[1])} ${cov.span} for ${m.o.name.toLowerCase()} ${m.place}.`),
          h("p", {}, h("b", {}, `Assessment basis: ${money(assessed)} (${useTarget ? "expected hiring salary" : "range midpoint"}), ${assessedRank.phrase}. `), pill(pos, tone(pos))),
          target && !useTarget ? h("div", { class: "callout warn" }, "Expected hiring salary is outside the proposed range; midpoint used instead.") : null,
          h("p", { class: "note" }, "Positioning compares wages, not the probability of filling a job. The ceiling is the upper budget limit, not an expected offer."),
          h("p", { class: "muted" }, ((t) => /^(Within|At)/.test(t) ? `That ceiling is ${t.replace(/^./, (c) => c.toLowerCase())}.` : /^Falls/.test(t) ? `That ceiling ${t.replace(/^./, (c) => c.toLowerCase()).replace("; ", ", ")}.` : t + ".")(reachText(cov.hi.pct, cov.hi.phrase))),
          table(["Option", "Base pay", "Ceiling reaches", "Ceiling vs assumed level benchmark"],
            opts.map((o) => [o.option, o.lo === o.hi ? money(o.hi) : `${money(o.lo)}–${money(o.hi)}`, o.phrase.replace("at the ", ""), o.reach]))));
      }
      out.push(h("div", { class: "card" }, h("h3", {}, "Pay by experience level"), levelTable(m),
        h("p", { class: "note" }, "Experience levels follow a rule of thumb (entry ≈ 10th–25th percentile, intermediate 25th–50th, senior 50th–75th, lead 75th–90th). Actual pay also depends on skills, industry and timing.")));
      const side = [h("div", { class: "card" }, h("h3", {}, "Talent supply"), h("p", {}, supplyText(m)),
        h("p", { class: "note" }, "Employment counts are not available-candidate counts. Interest, exact qualifications and search reach are not measured."),
        h("a", { href: `#/locations?${carry(params)}` }, "See where else this talent is →"))];
      if (m.cmp) side.push(h("div", { class: "card" }, h("h3", {}, `Compared with ${m.cmp.occ.name.toLowerCase()}`),
        h("p", {}, `Candidates from ${m.cmp.occ.name.toLowerCase().replace(/ engineers$/, " engineering")} roles ${m.place} earn a median of about ${money(round(m.cmp.median))}, ${m.cmp.median > m.median ? `${Math.round((m.cmp.median / m.median - 1) * 100)}% more` : `${Math.round((1 - m.cmp.median / m.median) * 100)}% less`} than ${m.o.name.toLowerCase()}.`),
        h("p", { class: "note" }, "Job titles often straddle two BLS occupations; BLS classifies by duties, not title.")));
      if (m.ind) side.push(h("div", { class: "card" }, h("h3", {}, "Industry effect"),
        h("p", {}, `Nationally, ${m.o.name.toLowerCase()} in ${m.ind.name.toLowerCase()} earn a median of ${money(m.ind.median)}, ${Math.abs(Math.round((m.prem - 1) * 100))}% ${m.prem >= 1 ? "above" : "below"} the all-industry median. The figures above apply that difference to local pay (a modeled adjustment).`)));
      out.push(h("div", { class: "grid cols-2" }, side));
      out.push(await employerCard(m));
      out.push(nextSteps(params, "price"));
      return out;
    },
  });
}

export function offer(app, params) {
  const ins = {};
  scaffold(app, {
    id: "offer", title: "Check an offer", params,
    sub: "Where an offer or counteroffer ranks in today's market, the raise it gives the candidate, and what it would take to be more competitive.",
    extra: (onChange) => {
      ins.offer = numberInput(params.offer, { placeholder: "e.g. 135000" });
      ins.bonus = numberInput(params.bonus, { placeholder: "e.g. 10", step: 0.5 });
      ins.cur = numberInput(params.cur, { placeholder: "optional" });
      ins.exp = numberInput(params.exp, { placeholder: "optional" });
      const upd = () => onChange({ offer: num(ins.offer) || "", bonus: num(ins.bonus) || "", cur: num(ins.cur) || "", exp: num(ins.exp) || "" });
      Object.values(ins).forEach((i) => i.addEventListener("change", upd));
      return h("div", { class: "fields", style: { marginTop: "14px" } }, field("Base salary offered ($)", ins.offer), field("Target bonus (% of base)", ins.bonus, { hint: "(optional)" }),
        field("Candidate's current base ($)", ins.cur, { hint: "(optional)" }), field("Candidate's expectation ($)", ins.exp, { hint: "(optional)" }),
        h("div", { class: "span-4 share-tools" }, h("span", { class: "note" }, "Offer and candidate inputs stay in this tab's memory, never in links. They clear on reload."),
          h("button", { class: "btn ghost small", type: "button", onclick: () => { clearPrivate("offer", params); Object.values(ins).forEach((i) => i.value = ""); upd(); } }, "Clear candidate inputs")));
    },
    render: async () => {
      const m = await model(params);
      const out = [...modelNotes(m)];
      const offer = +params.offer || 0;
      if (!offer) {
        out.push(h("div", { class: "callout" }, "Enter the base salary offered to see where it ranks."));
        out.push(h("div", { class: "card" }, h("h3", {}, "Market pay for this role today"), payChart(m.row, m.factor, { level: m.levelRange }), h("p", { class: "note" }, basisLine(m))));
        return out;
      }
      const r = percentileOf(offer, m.row, m.factor), pos = positioning(r);
      const bonus = +params.bonus || 0, cur = +params.cur || 0, exp = +params.exp || 0;
      out.push(h("div", { class: "card answer" }, h("div", { class: "kicker" }, `${m.title} · ${m.a.id === "99" ? "United States" : m.a.short}`),
        h("div", { class: "big" }, `${money(offer)} lands ${r.phrase}`),
        h("p", {}, `${pos}. The benchmark median for ${m.o.name.toLowerCase()} ${m.place} is about ${money(round(m.median))}.`)));
      const lvTxt = m.lvl.band ? (() => { const [a, b] = m.levelRange; return a == null || b == null ? "Insufficient benchmark data" : offer < a ? `Below assumed ${m.lvl.short.toLowerCase()} pay (${k(a)}–${k(b)})` : offer > b ? `Above assumed ${m.lvl.short.toLowerCase()} pay (${k(a)}–${k(b)})` : `Within assumed ${m.lvl.short.toLowerCase()} pay (${k(a)}–${k(b)})`; })() : "Choose a level to compare";
      out.push(kpis([["Offer percentile", pctLabel(r), "Of local market pay"], ["Versus median", `${offer >= m.median ? "+" : "−"}${Math.abs(Math.round((offer / m.median - 1) * 100))}%`, money(round(m.median))],
        ["Raise for the candidate", cur ? `${offer >= cur ? "+" : "−"}${Math.abs(Math.round((offer / cur - 1) * 100))}%` : "—", cur ? `From ${money(cur)}` : "Add current pay"],
        ["Target total cash", bonus ? k(offer * (1 + bonus / 100)) : k(offer), bonus ? `Base + ${bonus}% bonus` : "Base only"]]));
      const markers = [{ value: offer, label: "Offer", color: "#2563EB" }];
      if (cur) markers.push({ value: cur, label: "Current", color: "#5B6B80" });
      if (exp) markers.push({ value: exp, label: "Expects", color: "#B45309" });
      out.push(h("div", { class: "card" }, h("h3", {}, "Where the offer sits"), payChart(m.row, m.factor, { markers, level: m.levelRange }), h("p", { class: "note", style: { marginTop: "10px" } }, basisLine(m))));
      const pts = [];
      pts.push(h("li", {}, `Experience fit: ${lvTxt}.`));
      if (cur) { const raise = offer / cur - 1;
        pts.push(h("li", {}, raise < 0 ? `This offer is a ${Math.abs(Math.round(raise * 100))}% cut from the candidate's current base of ${money(cur)}. Expect to need a clear non-pay reason, or a higher base.` : raise < 0.08 ? `A ${Math.round(raise * 100)}% raise is light for a move: employed candidates usually look for more to change jobs; 10–20% is an illustrative negotiation scenario, not a measured market fact. ${money(round(cur * 1.1, 500))}–${money(round(cur * 1.2, 500))} would sit in that range.`
          : raise <= 0.2 ? `A ${Math.round(raise * 100)}% raise is within an illustrative 10–20% negotiation range; candidate motivation is not measured.`
          : `A ${Math.round(raise * 100)}% raise is above an illustrative 10–20% scenario; it does not guarantee acceptance.`)); }
      if (exp) pts.push(h("li", {}, exp > offer ? `The candidate expects ${money(exp)}, ${money(exp - offer)} above the offer. That expectation sits ${percentileOf(exp, m.row, m.factor).phrase}.` : `The offer meets the candidate's expectation of ${money(exp)}.`));
      if (bonus) pts.push(h("li", {}, `The ${bonus}% target bonus brings target total cash to about ${money(round(offer * (1 + bonus / 100), 500))}. BLS pay excludes annual bonuses, so mention it when comparing with other offers.`));
      out.push(h("div", { class: "card" }, h("h3", {}, "What this means"), h("ul", { class: "list-clean" }, pts)));
      const targets = [[40, "Near-market floor"], [50, "Market median"], [60, "Upper near-market"], [75, "75th percentile"]]
        .map(([p, l]) => [l, ordinal(p), payAt(p, m.row, m.factor)]).filter((x) => x[2] && x[2] > offer);
      if (targets.length) out.push(h("div", { class: "card" }, h("h3", {}, "To be more competitive"),
        table(["Target", "Percentile", "Base pay", "Increase"], targets.map(([l, p, v]) => [l, p, money(round(v, 500)), "+" + money(round(v - offer, 500))]), { numCols: [2, 3] })));
      out.push(nextSteps(params, "offer"));
      return out;
    },
  });
}
