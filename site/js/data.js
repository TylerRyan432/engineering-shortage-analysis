// Loads the site's JSON data (built by site/build/build_data.py) and answers lookups.
import { agingFactor, monthsSince } from "./math.js";

const cache = new Map();
async function get(path) {
  if (!cache.has(path)) cache.set(path, fetch(`data/${path}`).then((r) => {
    if (!r.ok) throw new Error(`Could not load ${path}`); return r.json(); }).catch(e=>{cache.delete(path);throw e;}));
  return cache.get(path);
}

export const D = { meta: null, areas: null, areaById: new Map(), occByCode: new Map(), industries: null };

export async function init() {
  const [meta, areas, industries] = await Promise.all([get("meta.json"), get("areas.json"), get("industries.json")]);
  D.meta = meta; D.areas = areas; D.industries = industries;
  areas.forEach((a) => D.areaById.set(a.id, a));
  meta.occupations.forEach((o) => D.occByCode.set(o.code, o));
}

// rows for an occupation: Map(areaId -> {area, emp, lq, p10..p90})
export async function pay(code) {
  const p = await get(`pay/${code}.json`);
  if (!p._map) {
    p._map = new Map(p.rows.map((r) => { const o = {}; p.cols.forEach((c, i) => (o[c] = r[i])); return [o.area, o]; }));
  }
  return p._map;
}
export async function employers(code) {
  try {
    const e = await get(`employers/${code}.json`);
    if (!e._rows) e._rows = e.rows.map((r) => { const o = {}; e.cols.forEach((c, i) => (o[c] = r[i])); return o; });
    return { period: e.period, rows: e._rows, available: true };
  } catch { return { period: D.meta.lca_period, rows: [], available: false }; }
}
export function industriesFor(code) { return (D.industries[code] || []).slice().sort((a, b) => b.emp - a.emp); }
export function industry(code, naics) { return (D.industries[code] || []).find((i) => i.naics === naics) || null; }

export function growthPct() { return D.meta.eci ? D.meta.eci.annual_pct : 3.5; }
export function aging(growth = growthPct()) {
  const months = monthsSince(D.meta.year);
  return { months, growth, factor: agingFactor(growth, months),
    desc: D.meta.eci && growth === D.meta.eci.annual_pct
      ? `BLS Employment Cost Index wage growth (${growth.toFixed(1)}% a year, 12 months to ${D.meta.eci.period})`
      : `an assumed ${growth.toFixed(1)}% annual wage growth` };
}
export const area = (id) => D.areaById.get(id);
export const occ = (code) => D.occByCode.get(code);
