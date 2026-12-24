// Pay math, ported from tools/offer-checker/pay_math.py. Same rules, same results.
export const PCTS = [10, 25, 50, 75, 90];
export const LEVELS = {
  any: { label: "Any level", band: null },
  entry: { label: "Entry (0-2 years)", short: "Entry", band: [10, 25] },
  intermediate: { label: "Intermediate (3-5 years)", short: "Intermediate", band: [25, 50] },
  senior: { label: "Senior (6-10 years)", short: "Senior", band: [50, 75] },
  lead: { label: "Lead / principal (10+ years)", short: "Lead / principal", band: [75, 90] },
};
export const CUTS = [25, 40, 60, 75];
export const POSITIONS = ["Substantial compensation concern", "Potential compensation constraint", "Near market",
  "Above market", "Strong relative positioning"];

export function ordinal(n) {
  n = Math.round(n);
  const s = (n % 100 >= 10 && n % 100 <= 20) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  return `${n}${s}`;
}
export const money = (x) => x == null || isNaN(x) ? "n/a" : "$" + Math.round(x).toLocaleString("en-US");
export const k = (x) => x == null || isNaN(x) ? "n/a" : "$" + Math.round(x / 1000).toLocaleString("en-US") + "k";
export const round = (x, to = 1000) => Math.round(x / to) * to;

// published percentile points [[pct, pay]] for a row {p10..p90}, scaled by factor
export function points(row, factor = 1) {
  return PCTS.map((p) => [p, row["p" + p]]).filter(([, w]) => w != null).map(([p, w]) => [p, w * factor]);
}
function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
}
// {pct|null, phrase}
export function percentileOf(pay, row, factor = 1) {
  const pts = points(row, factor);
  if (pts.length < 2) return { pct: null, phrase: "not enough BLS data" };
  const ps = pts.map((x) => x[0]), ws = pts.map((x) => x[1]);
  if (pay < ws[0]) return { pct: null, phrase: `below the ${ordinal(ps[0])} percentile` };
  if (pay > ws[ws.length - 1]) return { pct: null, phrase: `above the ${ordinal(ps[ps.length - 1])} percentile` };
  const pct = interp(Math.log(pay), ws.map(Math.log), ps);
  return { pct, phrase: `at the ${ordinal(pct)} percentile` };
}
export function payAt(pct, row, factor = 1) {
  const pts = points(row, factor);
  if (pts.length < 2 || pct < pts[0][0] || pct > pts[pts.length - 1][0]) return null;
  return Math.exp(interp(pct, pts.map((x) => x[0]), pts.map((x) => Math.log(x[1]))));
}
export const bare = (phrase) => phrase.replace("at the ", "").replace("the ", "");
export function pctLabel(r) { // short label: "49th", "below 10th"
  return r.pct != null ? ordinal(r.pct) : r.phrase.replace(" the ", " ").replace(" percentile", "");
}

export function positioning(r, cuts = CUTS) {
  const [c1, c2, c3, c4] = cuts;
  if (r.phrase.startsWith("below") || (r.pct != null && r.pct < c1)) return POSITIONS[0];
  if (r.phrase.startsWith("above") || (r.pct != null && r.pct > c4)) return POSITIONS[4];
  if (r.pct == null) return "Insufficient data";
  if (r.pct < c2) return POSITIONS[1];
  if (r.pct <= c3) return POSITIONS[2];
  return POSITIONS[3];
}
export function tone(position) {
  return { [POSITIONS[0]]: "bad", [POSITIONS[1]]: "warn", [POSITIONS[2]]: "ok", [POSITIONS[3]]: "good",
    [POSITIONS[4]]: "good" }[position] || "neutral";
}

export function bandCoverage(lo, hi, row, factor = 1) {
  [lo, hi] = [Math.min(lo, hi), Math.max(lo, hi)];
  const a = percentileOf(lo, row, factor), b = percentileOf(hi, row, factor);
  const bareP = (ph) => ph.replace("at the ", "the ").replace(" percentile", "");
  let span;
  if (a.phrase.startsWith("below") && b.phrase.startsWith("below")) span = "sits entirely below the 10th percentile";
  else if (a.phrase.startsWith("above") && b.phrase.startsWith("above")) span = "sits entirely above the 90th percentile";
  else span = `runs from ${bareP(a.phrase)} to ${bareP(b.phrase)} percentile`;
  return { lo: a, hi: b, span, loLabel: pctLabel(a), hiLabel: pctLabel(b) };
}

export function reachText(pct, phrase = "") {
  if (pct == null) return phrase.includes("above") ? "Sits above typical pay for all experience levels"
    : "Matches entry-level pay; below what most experienced engineers earn";
  const p = Math.round(pct);
  if (p < 25) return "Matches entry-level pay; below what most experienced engineers earn";
  if (p < 50) return "Matches typical intermediate (3-5 year) pay; below what most senior candidates earn";
  if (p < 63) return "Reaches the lower half of typical senior (6-10 year) pay";
  if (p < 75) return "Covers most typical senior (6-10 year) pay";
  return "Covers senior pay and reaches lead / principal candidates";
}

export function payOptions(row, factor, lo, hi, { stretch = null, rec = null, cuts = CUTS } = {}) {
  const opt = (option, l, h) => { const r = percentileOf(h, row, factor);
    return { option, lo: l, hi: h, pct: r.pct, phrase: r.phrase, position: positioning(r, cuts), reach: reachText(r.pct, r.phrase) }; };
  const out = [opt(lo !== hi ? "Current range" : "Current offer", lo, hi)];
  if (rec && rec[1] > 0) out.push(opt("Recommended range", rec[0] || rec[1], rec[1]));
  if (stretch && stretch > hi) out.push(opt("Approved exception", hi, stretch));
  const ceilings = out.map((o) => o.hi);
  for (const [p, name] of [[50, "Ceiling at market median"], [75, "Ceiling at 75th percentile"]]) {
    const v = payAt(p, row, factor);
    if (v && v > hi * 1.01 && ceilings.every((c) => Math.abs(v - c) > 0.02 * v)) {
      out.push(opt(name, lo, round(v))); ceilings.push(v);
    }
  }
  return [out[0], ...out.slice(1).sort((a, b) => a.hi - b.hi).slice(0, 4)];
}

export function sourcingStrategy(pct, phrase, lq, workers, competitivePct = 40) {
  const payOk = phrase.startsWith("above") || (pct != null && pct >= competitivePct);
  const deep = (workers != null && workers >= 5000) || (lq != null && lq >= 1.2 && workers != null && workers >= 500);
  if (payOk && deep) return "Primary";
  if (payOk) return "Secondary";
  if (deep) return "Needs a strong pitch";
  return "Low priority";
}

export function relocationEquivalent(pay, rowFrom, rowTo, fFrom = 1, fTo = 1) {
  const r = percentileOf(pay, rowFrom, fFrom);
  if (r.pct != null) { const v = payAt(r.pct, rowTo, fTo); if (v != null) return { pay: v, how: `same percentile (${ordinal(r.pct)})` }; }
  return { pay: pay * (rowTo.p50 * fTo) / (rowFrom.p50 * fFrom), how: "ratio of the two medians" };
}
export const priceEquivalent = (pay, rppFrom, rppTo) => pay * rppTo / rppFrom;
export function miles(lat1, lon1, lat2, lon2) {
  const R = 3958.8, toR = Math.PI / 180;
  const dLat = (lat2 - lat1) * toR, dLon = (lon2 - lon1) * toR;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// months since the May survey reference period, and the aging factor
export function monthsSince(year, today = new Date()) {
  return Math.max(0, (today.getFullYear() - year) * 12 + (today.getMonth() + 1 - 5));
}
export const agingFactor = (growthPct, months) => Math.pow(1 + growthPct / 100, months / 12);
