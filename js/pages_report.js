// Client report: decision brief for the hiring manager and HR, previewed on the page and downloaded as a PDF.
import { D, employers, area as areaOf } from "./data.js";
import { miles, money, k } from "./math.js";
import { h, field, numberInput, num, seg, table, payChart } from "./ui.js";
import { model, modelNotes, basisLine } from "./model.js";
import { scaffold } from "./pages_core.js";
import { buildBrief, briefPdf, packPdf } from "./brief.js";
import { matchingStrategy, clearStrategyHandoff } from "./strategy_handoff.js";

// Client details live only in this browser tab (never in the link).
const store = {
  get(key, dflt) { try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : dflt; } catch { return dflt; } },
  set(key, v) { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } },
};
// preparedFor/contact apply to every role; the rest is kept per role (occupation + location)
const client = store.get("client", { preparedFor: "", contact: "" });
const perRole = store.get("roles", {});
const ROLE_FIELDS = ["roleTitle", "sell", "trade", "decisions"];
let roleKey = null;
const roleInputs = {};
let pack = store.get("pack", []);
let compPick = { key: null, picked: [] };
const lines = (t) => String(t || "").split("\n").map((x) => x.trim()).filter(Boolean);

function download(doc, name) {
  const safe = name.replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, " ").trim() || "report";
  doc.save(`${safe}.pdf`);
}

export function report(app, params) {
  const ins = {};
  roleKey = null;
  const ui = scaffold(app, {
    id: "report", title: "Client report", params, levelLabel: "Seniority the role is scoped at",
    sub: "A decision brief for the hiring manager and HR: the bottom line, pay options, potential competing employers, talent supply, your selling points and the decisions needed. Download it as a PDF.",
    extra: (onChange) => {
      const n = (key, ph, step = 1000) => { const i = numberInput(params[key], { placeholder: ph, step }); i.addEventListener("change", () => onChange({ [key]: num(i) || "" })); return i; };
      const t = (key, ph, area = false) => { const i = h(area ? "textarea" : "input", { placeholder: ph });
        if (ROLE_FIELDS.includes(key)) { roleInputs[key] = i; i.value = (perRole[[params.occ, params.area, params.title || ""].join("|")] || {})[key] || ""; } else i.value = client[key] || "";
        i.addEventListener("change", () => {
          if (ROLE_FIELDS.includes(key)) { const currentKey = [params.occ, params.area, params.title || ""].join("|"); perRole[currentKey] = perRole[currentKey] || {}; perRole[currentKey][key] = i.value; store.set("roles", perRole); }
          else { client[key] = i.value; store.set("client", client); }
          onChange({}); });
        return i; };
      return h("div", {},
        h("h2", { style: { marginTop: "22px" } }, "Pay"),
        h("div", { class: "fields" }, field("Pay range from ($)", n("lo", "e.g. 110000")), field("to ($)", n("hi", "e.g. 140000")),
          field("Target bonus from (%)", n("blo", "e.g. 10", 0.5)), field("to (%)", n("bhi", "optional", 0.5)),
          field("Approved exception up to ($)", n("x", "optional")), field("Your recommended range from ($)", n("rlo", "optional")), field("to ($)", n("rhi", "optional")),
          field("Work arrangement", seg([["Not specified", "Not specified"], ["On-site", "On-site"], ["Hybrid", "Hybrid"], ["Remote", "Remote"]], params.work || "Not specified", (v) => onChange({ work: v })), { cls: "span-2" }),
          field("Employment type", seg([["Not specified", "Not specified"], ["Direct hire", "Direct hire"], ["Contract", "Contract"], ["Contract-to-hire", "Contract-to-hire"]], params.employment || "Not specified", (v) => onChange({ employment: v })), { cls: "span-4" }),
          field("Relocation support", seg([["Not specified", "Not specified"], ["Offered", "Offered"], ["Not offered", "Not offered"]], params.reloc || "Not specified", (v) => onChange({ reloc: v })), { cls: "span-2" })),
        h("h2", { style: { marginTop: "22px" } }, "Client details"),
        h("p", { class: "note" }, "Client notes are saved in this tab’s session storage and excluded from links. Report-specific pay exceptions, bonus and work arrangements stay in tab memory. Review all details before exporting."),
        h("div", { class: "fields" }, field("Role title on the report", t("roleTitle", "e.g. Senior Test Engineer"), { cls: "span-2" }),
          field("Prepared for", t("preparedFor", "Client name (optional)")), field("Contact line", t("contact", "Name · email · phone")),
          field("Your selling points", t("sell", "One per line, e.g.\n7% 401(k) match, immediate vesting\nHybrid: 3 days on site", true), { cls: "span-2" }),
          field("Requirements to weigh", t("trade", "One per line, e.g.\nBS in mechanical engineering required", true), { cls: "span-2" }),
          field("Decisions needed from the client", t("decisions", "One per line. The pay-ceiling decision is added for you.", true), { cls: "span-4" })));
    },
    render: async () => {
      const m = await model(params);
      const out = [...modelNotes(m)];
      const rk = `${params.occ}|${params.area}|${params.title || ""}`;
      if (rk !== roleKey) { roleKey = rk; ROLE_FIELDS.forEach((f) => { if (roleInputs[f]) roleInputs[f].value = (perRole[rk] || {})[f] || ""; }); }
      const R = perRole[rk] || {};
      const lo = +params.lo || +params.hi || 0, hi = +params.hi || +params.lo || 0;
      if (!hi) { out.push(h("div", { class: "callout" }, "Enter the client's pay range (or a single salary) to build the report.")); return out; }
      // competitors
      const e = await employers(m.code);
      const national = params.cs === "nat" || params.area === "99";
      const employerArea = national ? "99" : params.area;
      const employerScopeName = areaOf(employerArea)?.short || "Selected metro";
      const pool = e.rows.filter((r) => r.area === employerArea && !r.staffing).sort((a, b) => b.filings - a.filings);
      const key = `${m.code}|${employerArea}|${national}`;
      if (compPick.key !== key) compPick = { key, picked: [] };
      const chosen = pool.filter((r) => compPick.picked.includes(r.employer));
      // nearby supply
      let near = null;
      if (m.a.id !== "99" && m.a.lat != null) {
        let n = 0, total = 0;
        for (const [id, r] of m.rows) { const a = areaOf(id); if (id === "99" || !a || a.lat == null || !r.emp || r.emp < 100) continue;
          if (miles(m.a.lat, m.a.lon, a.lat, a.lon) <= 60) { n++; total += r.emp; } }
        near = { n, total };
      }
      const s = { lo: Math.min(lo, hi), hi: Math.max(lo, hi), bonusLo: +params.blo || +params.bhi || 0, bonusHi: Math.max(+params.bhi || 0, +params.blo || 0),
        stretch: +params.x || 0, rec: +params.rhi ? [+params.rlo || +params.rhi, +params.rhi] : null, work: params.work || "Not specified", employment: params.employment || "Not specified", reloc: params.reloc || "Not specified",
        sell: lines(R.sell), trade: lines(R.trade), decisions: lines(R.decisions), roleTitle: (R.roleTitle || "").trim(),
        preparedFor: (client.preparedFor || "").trim(), contact: (client.contact || "").trim(), comp: { rows: chosen, national, scopeName: employerScopeName, period: e.period }, near };
      s.strategy = matchingStrategy(params,basisLine(m));
      const b = buildBrief(m, s);
      if (s.strategy) out.push(h("div",{class:"card"},h("h3",{},"Sourcing strategy included"),
        h("p",{class:"note"},"The reviewed strategy matches this role, market, wage basis, level and proposed range. The exported report includes its comparison salary and first sourcing markets. Raw job descriptions are excluded."),
        h("button",{type:"button",class:"btn ghost small",onclick:()=>{clearStrategyHandoff();ui.onChange({});}},"Remove sourcing strategy")));

      if (s.employment === "Contract" || s.employment === "Contract-to-hire") out.push(h("div", { class: "callout warn" }, "This is an annual wage benchmark, not a contract bill rate, hourly W-2 rate, or independent contractor rate. Benefits, paid time, overtime, and staffing markup require separate analysis."));
      // competitor picker
      const chips = h("div", { class: "chips" }, pool.slice(0, 24).map((r) => h("button", { type: "button", class: "chip" + (compPick.picked.includes(r.employer) ? " on" : ""),
        onclick: () => { compPick.picked = compPick.picked.includes(r.employer) ? compPick.picked.filter((x) => x !== r.employer) : compPick.picked.concat(r.employer).slice(-8); ui.onChange({}); } },
        `${r.employer} · ${r.filings} · ${k(r.median)}`)));
      out.push(h("div", { class: "card" }, h("h3", {}, "Potential competing employers to show"),
        h("p", { class: "note" }, `Employers with visa wage filings for ${m.o.name.toLowerCase()} (${e.period}), staffing firms excluded. Select up to 8 relevant employer leads. No employer is assumed to be a direct competitor. Shown: name · filings · median filed wage.`),
        params.area !== "99" ? seg([["metro", `In ${areaOf(params.area)?.short || "selected metro"}`], ["nat", "Nationwide"]], national ? "nat" : "metro", (v) => ui.onChange({ cs: v === "nat" ? "nat" : "" })) : null,
        pool.length > 0 && (pool.length < 5 || pool.reduce((n, r) => n + r.filings, 0) < 20) ? h("div", { class: "callout warn" }, "Limited filing sample. Do not treat it as representative.") : null,
        h("div", { style: { marginTop: "12px" } }, pool.length ? chips : h("p", { class: "muted" }, e.available===false?"Employer filing dataset unavailable; leave this section out or retry.":"No filings here. Try nationwide, or leave this section out."))));
      // actions
      const addBtn = h("button", { class: "btn ghost", onclick: () => { pack = pack.filter((x) => x.key !== b.key).concat(b); store.set("pack", pack); ui.onChange({}); } }, "Add to a combined report");
      out.push(h("div", { class: "card" }, h("div", { class: "btn-row" },
        h("button", { class: "btn", onclick: () => download(briefPdf(b), `${s.preparedFor ? s.preparedFor + " " : ""}${b.title} market assessment`) }, "Download this report (PDF)"),
        h("button", { class: "btn ghost", onclick: () => window.print() }, "Print client report"),
        h("button", { class: "btn ghost", onclick: async (e) => {
          const button = e.currentTarget;
          const summary = [b.title, b.subtitle, b.bottomLine, ...(b.strategy?[b.strategy.overview,...b.strategy.rows.map(r=>r.join(" · ")),b.strategy.note]:[]), ...b.decisions.map((d) => "• " + d), b.about].join("\n\n");
          try { await navigator.clipboard.writeText(summary); button.textContent = "Copied summary"; }
          catch { window.prompt("Copy client summary", summary); }
        } }, "Copy client summary"), addBtn),
        pack.length ? h("div", { style: { marginTop: "16px" } }, h("h3", {}, `Combined report (${pack.length} role${pack.length === 1 ? "" : "s"})`),
          pack.map((x, i) => h("div", { class: "pack-item" }, h("span", {}, h("b", {}, x.title), ` · ${x.summary[1]} · ${x.summary[2]}`),
            h("button", { class: "btn small ghost", onclick: () => { pack.splice(i, 1); store.set("pack", pack); ui.onChange({}); } }, "Remove"))),
          h("div", { class: "btn-row", style: { marginTop: "12px" } },
            h("button", { class: "btn", onclick: () => download(packPdf(pack, { preparedFor: s.preparedFor, contact: s.contact }), `${s.preparedFor || "Client"} compensation market assessment`) }, "Download combined report (PDF)"),
            h("button", { class: "btn ghost", onclick: () => { pack = []; store.set("pack", pack); ui.onChange({}); } }, "Clear"))) : null));
      // preview
      out.push(preview(b, m));
      return out;
    },
  });
}

function preview(b, m) {
  const list = (items, ordered) => h(ordered ? "ol" : "ul", { class: "list-clean" }, items.map((x) => h("li", {}, x)));
  return h("article", { class: "brief" },
    h("p", { class: "note preview-label" }, "Client report preview"),
    h("h2", {}, b.title), h("p", { class: "muted small" }, b.subtitle),
    h("div", { class: "callout" }, h("b", {}, "Bottom line. "), b.bottomLine),
    h("div", { style: { marginTop: "14px" } }, h("div", { class: "kpis" }, b.kpis.map(([l, v, n]) => h("div", { class: "kpi" }, h("div", { class: "l" }, l), h("div", { class: "v" }, v), h("div", { class: "n" }, n))))),
    h("h3", {}, "Where your pay sits in this market"), payChart(b.chart.row, b.chart.factor, { band: [b.chart.lo, b.chart.hi], level: b.chart.level }),
    h("h3", {}, "Pay options"), table(["Option", "Base pay", "Ceiling reaches", "Ceiling vs assumed level benchmark"], b.options),
    b.competitors ? [h("h3", {}, "Potential competing employers"), h("p", { class: "note" }, b.competitors.note),
      table(["Employer", "Filings", "Median filed wage", "Most common title"], b.competitors.rows, { numCols: [1, 2] })] : null,
    h("h3", {}, "Talent supply"), h("p", {}, b.supply),
    b.strategy ? [h("h3",{},"Sourcing strategy"),h("p",{},b.strategy.overview),
      b.strategy.rows.length?table(["Metro","Reported employment","Wage reference"],b.strategy.rows,{numCols:[1]}):null,h("p",{class:"note"},b.strategy.note)] : null,
    b.selling.length ? [h("h3", {}, "Your selling points"), list(b.selling)] : null,
    b.tradeoffs.length ? [h("h3", {}, "Requirements to weigh"), list(b.tradeoffs)] : null,
    b.decisions.length ? [h("h3", {}, "Decisions needed"), list(b.decisions, true)] : null,
    h("h3", {}, "Market pay detail"), table(["Percentile", "Benchmark pay", "BLS published"], b.percentiles, { numCols: [1, 2] }),
    h("h3", {}, "About this analysis"), h("p", { class: "note" }, b.about));
}
