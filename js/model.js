// Shared role setup: reading and writing the URL, the picker controls, and the market model for a role.
import { D, pay, industry, industriesFor, aging, growthPct, area as areaOf, occ as occOf } from "./data.js";
import { LEVELS, payAt, k } from "./math.js";
import { h, combo, field, seg } from "./ui.js";

export const DEFAULT = { occ: "17-2141", area: "99", lvl: "any" };

// Only market context and non-sensitive filters belong in the URL. Legacy links
// containing private inputs are imported into this tab and immediately scrubbed.
export const SHARED_KEYS = ["occ", "title", "cmp", "area", "ind", "lvl", "lo", "hi", "basis", "g"];
const PAGE_KEYS = { locations: ["mode", "min", "r"], report: ["cs"] };
const PRIVATE_KEYS = { offer: ["offer", "bonus", "cur", "exp"], price: ["target"],
  locations: ["pay"], report: ["blo", "bhi", "x", "rlo", "rhi", "work", "reloc", "employment"] };
const privateState = new Map();
const contextKey = (page, p) => [page, p.occ, p.area, p.title || "", p.ind || ""].join("|");
const present = (v) => v !== "" && v != null;
export function normalizeParams(raw = {}) {
  const p = { ...DEFAULT, ...raw };
  if (!occOf(p.occ)) p.occ = DEFAULT.occ;
  if (!areaOf(p.area)) p.area = DEFAULT.area;
  if (!Object.hasOwn(LEVELS, p.lvl)) p.lvl = DEFAULT.lvl;
  if (p.title && !D.meta.titles.some((t) => t.title === p.title && t.occ === p.occ)) delete p.title;
  if (p.cmp && (!occOf(p.cmp) || p.cmp === p.occ)) delete p.cmp;
  if (p.ind && !industry(p.occ, p.ind)) delete p.ind;
  if (!["eci", "published", "manual"].includes(p.basis)) p.basis = present(p.g) ? "manual" : "eci";
  for (const key of ["lo","hi","target","offer","cur","exp","pay","x","rlo","rhi","min","r","bonus","blo","bhi","g"]) {
    if (!present(p[key])) { delete p[key]; continue; }
    const n = Number(p[key]), cap = ["bonus","blo","bhi"].includes(key) ? 100 : key === "g" ? 20 : key === "r" ? 500 : 10000000;
    if (!Number.isFinite(n) || n > cap || n < (key === "g" ? -10 : 0)) delete p[key];
    else p[key] = n;
  }
  if (p.basis === "manual" && !present(p.g)) p.g = growthPct();
  if (p.basis !== "manual") delete p.g;
  if (!["reloc","remote","local"].includes(p.mode)) delete p.mode;
  if (!["metro","nat"].includes(p.cs)) delete p.cs;
  if (!["Not specified","On-site","Hybrid","Remote"].includes(p.work)) delete p.work;
  if (!["Not specified","Offered","Not offered"].includes(p.reloc)) delete p.reloc;
  if (!["Not specified","Direct hire","Contract","Contract-to-hire"].includes(p.employment)) delete p.employment;
  return p;
}
export function carry(params, keys = SHARED_KEYS) {
  const out = {}; keys.filter((key) => SHARED_KEYS.includes(key) || Object.values(PAGE_KEYS).flat().includes(key))
    .forEach((key) => { if (present(params[key])) out[key] = params[key]; });
  return new URLSearchParams(out).toString();
}
export function pageLink(page, p, { includeBand = true } = {}) {
  const keys = [...SHARED_KEYS, ...(PAGE_KEYS[page] || [])].filter((key) => (includeBand && !["workspace","search","business"].includes(page)) || !["lo", "hi"].includes(key));
  const q = carry(p, keys);
  return `#/${page}${q ? "?" + q : ""}`;
}
export function syncNav(params) {
  document.querySelectorAll("[data-nav], [data-context-link]").forEach((a) => {
    a.href = pageLink(a.dataset.nav || a.dataset.contextLink, params);
  });
}
export function readHash(hash = location.hash) {
  const [path, q] = hash.replace(/^#\/?/, "").split("?");
  const page = ["market","search","business","price","offer","locations","strategy","workspace","report","about"].includes(path) ? path : "";
  const raw = Object.fromEntries(new URLSearchParams(q || ""));
  const normalized = normalizeParams(raw);
  const key = contextKey(page, normalized);
  const stored = privateState.get(key) || {};
  const imported = Object.fromEntries((PRIVATE_KEYS[page] || []).filter((x) => present(normalized[x])).map((x) => [x, normalized[x]]));
  const params = normalizeParams({ ...stored, ...normalized, ...imported });
  privateState.set(key, { ...stored, ...imported });
  return { page, params };
}
export function writeParams(page, params) {
  const p = normalizeParams(params);
  const key = contextKey(page, p);
  privateState.set(key, Object.fromEntries((PRIVATE_KEYS[page] || []).filter((x) => present(p[x])).map((x) => [x, p[x]])));
  history.replaceState(null, "", pageLink(page, p));
  syncNav(["workspace","search","business"].includes(page)?{...p,lo:undefined,hi:undefined}:p);
}
export function clearPrivate(page, params) {
  privateState.delete(contextKey(page, params));
  for (const key of PRIVATE_KEYS[page] || []) delete params[key];
}

function roleItems() {
  const items = D.meta.titles.map((t) => ({ value: "t:" + t.title, label: t.title, sub: occOf(t.occ).name, group: "Common job titles" }));
  for (const fam of D.meta.families) {
    D.meta.occupations.filter((o) => o.family === fam).sort((a, b) => a.name.localeCompare(b.name))
      .forEach((o) => items.push({ value: "o:" + o.code, label: o.name, sub: `BLS occupation · ${o.emp.toLocaleString()} employed nationally`, group: fam }));
  }
  return items;
}
function areaItems() {
  return D.areas.map((a) => ({ value: a.id, label: a.id === "99" ? "United States (national)" : a.short,
    sub: a.id === "99" ? "Use for remote roles or a national view" : a.name, keys: a.name }));
}
export function industryItems(code) {
  const list = industriesFor(code);
  const items = [{ value: "", label: "All industries", sub: "No industry adjustment" }];
  const bySector = {};
  list.forEach((i) => (bySector[i.sector] = bySector[i.sector] || []).push(i));
  Object.keys(bySector).sort().forEach((s) => bySector[s].forEach((i) => items.push({ value: i.naics, label: i.name, group: s,
    sub: `${i.premium >= 1 ? "+" : ""}${Math.round((i.premium - 1) * 100)}% vs national · ${i.emp.toLocaleString()} employed` })));
  return items;
}

// Role, location, industry and level controls. onChange(patch) is called with changed params.
export function roleSetup(params, onChange, { showLevel = true, levelLabel = "Experience level" } = {}) {
  const roleVal = params.title ? "t:" + params.title : "o:" + params.occ;
  const role = combo({ items: roleItems(), value: roleVal, placeholder: "Search 70 job titles or 40 occupations",
    onPick: (v) => {
      if (v.startsWith("t:")) { const t = D.meta.titles.find((x) => x.title === v.slice(2));
        onChange({ title: t.title, occ: t.occ, cmp: t.compare || "", ind: "" }); }
      else onChange({ title: "", occ: v.slice(2), cmp: "", ind: "" });
      ind.setItems(industryItems(params.occ), "");
    } });
  const loc = combo({ items: areaItems(), value: params.area, placeholder: "Search 390+ metro areas", onPick: (v) => onChange({ area: v }) });
  const ind = combo({ items: industryItems(params.occ), value: params.ind || "", placeholder: "All industries", onPick: (v) => onChange({ ind: v }) });
  const f = [field("Job title or occupation", role, { cls: "span-2" }), field("Location", loc),
    field("Industry", ind, { hint: "(optional)" })];
  if (showLevel) f.push(field(levelLabel, seg(Object.entries(LEVELS).map(([kk, v]) => [kk, v.short || "Any"]), params.lvl || "any",
    (v) => onChange({ lvl: v })), { cls: "span-4" }));
  const growth = h("input", { type: "number", min: -10, max: 20, step: 0.1, value: params.g ?? growthPct(), "aria-label": "Annual wage growth percentage" });
  growth.disabled = params.basis !== "manual";
  growth.addEventListener("change", () => onChange({ g: Number(growth.value) }));
  f.push(field("Wage benchmark", seg([["eci", "ECI estimate"], ["published", "Unaged BLS"], ["manual", "Manual aging"]], params.basis || "eci",
    (v) => { growth.disabled = v !== "manual"; onChange({ basis: v, g: v === "manual" ? Number(growth.value) : "" }); }), { cls: "span-2" }),
    field("Annual wage growth (%)", growth, { hint: "(manual only)" }));
  return h("div", { class: "fields" }, f);
}

// Everything the pages need about a role in a place.
export async function model(params) {
  const code = params.occ, o = occOf(code);
  const rows = await pay(code);
  let a = areaOf(params.area) || areaOf("99");
  let row = rows.get(a.id), fallback = false;
  if (!row) { row = rows.get("99"); fallback = true; a = areaOf("99"); }
  const nat = rows.get("99");
  const ind = params.ind ? industry(code, params.ind) : null;
  const basis = params.basis || (present(params.g) ? "manual" : "eci");
  const growth = basis === "published" ? 0 : basis === "manual" ? Number(params.g ?? growthPct()) : growthPct();
  const ag = basis === "published" ? { months: 0, growth: 0, factor: 1, desc: "published wages (no aging)", basis } : { ...aging(growth), basis, ...(basis === "manual" ? { desc: "a manually assumed " + growth.toFixed(1) + "% annual wage growth" } : {}) };
  const prem = ind ? ind.premium : 1;
  const factor = ag.factor * prem;
  const lvl = LEVELS[params.lvl || "any"] || LEVELS.any;
  const levelRange = lvl.band ? [payAt(lvl.band[0], row, factor), payAt(lvl.band[1], row, factor)] : null;
  let cmp = null;
  if (params.cmp && occOf(params.cmp)) {
    const crows = await pay(params.cmp);
    const crow = crows.get(a.id);
    const cprem = params.ind ? ((industry(params.cmp, params.ind) || {}).premium || 1) : 1;
    if (crow) cmp = { industryMatched: !params.ind || Boolean(industry(params.cmp, params.ind)), occ: occOf(params.cmp), row: crow, median: crow.p50 * ag.factor * cprem };
  }
  const where = a.id === "99" ? "the U.S." : a.short;
  const place = a.id === "99" ? "nationally" : `in ${a.short}`;
  return { code, o, a, row, nat, rows, fallback, ind, prem, ag, factor, lvl, levelRange, cmp, where, place,
    median: row.p50 * factor, title: params.title || o.name, requestedArea: params.area };
}
export function modelNotes(m) {
  const n = [];
  if (m.fallback) n.push(h("div", { class: "callout warn" }, `No published wage estimate for ${m.o.name.toLowerCase()} in ${areaOf(m.requestedArea)?.short || "the selected metro"} is present in this dataset. National figures are shown; do not interpret them as local wages.`));
  if (m.cmp && !m.cmp.industryMatched) n.push(h("div", { class: "callout warn" }, "Comparison occupation uses an all-industry benchmark because the selected industry is not available for it."));
  return n;
}
export function basisLine(m) {
  return `${m.o.name} ${m.place}${m.ind ? `, adjusted for ${m.ind.name.toLowerCase()} (${m.prem >= 1 ? "+" : ""}${Math.round((m.prem - 1) * 100)}% vs national)` : ""}. BLS May ${D.meta.year} pay. ${m.ag.basis === "published" ? "No wage aging applied; any selected industry premium is still modeled." : `Modeled to today (${m.ag.months} months) using ${m.ag.desc}; not an observed current wage.`}`;
}
export { k };
