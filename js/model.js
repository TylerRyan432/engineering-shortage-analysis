// Shared role setup: reading and writing the URL, the picker controls, and the market model for a role.
import { D, pay, industry, industriesFor, aging, growthPct, area as areaOf, occ as occOf } from "./data.js";
import { LEVELS, payAt, k } from "./math.js";
import { h, combo, field, seg } from "./ui.js";

export const DEFAULT = { occ: "17-2141", area: "99", lvl: "any" };

export function readHash() {
  const [path, q] = location.hash.replace(/^#\/?/, "").split("?");
  const p = Object.fromEntries(new URLSearchParams(q || ""));
  return { page: path || "", params: p };
}
export function writeParams(page, params) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null && v !== 0 && v !== "0")).toString();
  history.replaceState(null, "", `#/${page}${q ? "?" + q : ""}`);
}
export function carry(params, keys = ["occ", "title", "cmp", "area", "ind", "lvl", "lo", "hi"]) {
  const out = {}; keys.forEach((x) => { if (params[x]) out[x] = params[x]; });
  return new URLSearchParams(out).toString();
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
  const growth = params.g ? parseFloat(params.g) : growthPct();
  const ag = aging(growth);
  const prem = ind ? ind.premium : 1;
  const factor = ag.factor * prem;
  const lvl = LEVELS[params.lvl || "any"] || LEVELS.any;
  const levelRange = lvl.band ? [payAt(lvl.band[0], row, factor), payAt(lvl.band[1], row, factor)] : null;
  let cmp = null;
  if (params.cmp && occOf(params.cmp)) {
    const crows = await pay(params.cmp);
    const crow = crows.get(a.id) || crows.get("99");
    const cprem = params.ind ? ((industry(params.cmp, params.ind) || {}).premium || 1) : 1;
    if (crow) cmp = { occ: occOf(params.cmp), row: crow, median: crow.p50 * ag.factor * cprem };
  }
  const where = a.id === "99" ? "the U.S." : a.short;
  const place = a.id === "99" ? "nationally" : `in ${a.short}`;
  return { code, o, a, row, nat, rows, fallback, ind, prem, ag, factor, lvl, levelRange, cmp, where, place,
    median: row.p50 * factor, title: params.title || o.name, requestedArea: params.area };
}
export function modelNotes(m) {
  const n = [];
  if (m.fallback) n.push(h("div", { class: "callout warn" }, `BLS does not publish ${m.o.name.toLowerCase()} pay for that metro area (too few workers or responses), so national figures are shown.`));
  return n;
}
export function basisLine(m) {
  return `${m.o.name} ${m.place}${m.ind ? `, adjusted for ${m.ind.name.toLowerCase()} (${m.prem >= 1 ? "+" : ""}${Math.round((m.prem - 1) * 100)}% vs national)` : ""}. BLS May ${D.meta.year} pay aged ${m.ag.months} months to today using ${m.ag.desc}.`;
}
export { k };
