// Client decision brief: content (shared by the on-page preview and the PDF) and the PDF itself.
import { D } from "./data.js";
import { payOptions, payAt, ordinal, money, k, round, bandCoverage, PCTS } from "./math.js";

const field = (occName) => { const o = occName.toLowerCase(); return o.endsWith(" engineers") ? o.replace(/ engineers$/, " engineering") : o; };
const bareP = (ph) => ph.replace("at the ", "the ");
const noThe = (ph) => ph.replace("at the ", "");

// s: {lo, hi, bonusLo, bonusHi, stretch, rec:[lo,hi]|null, work, reloc, sell[], trade[], decisions[], comp:{rows, national}, preparedFor, contact, roleTitle}
export function buildBrief(m, s) {
  const isBand = s.lo !== s.hi;
  const lo = s.lo, hi = s.hi, occL = m.o.name.toLowerCase();
  const stretch = s.stretch && s.stretch > hi ? s.stretch : null;
  const rec = s.rec && s.rec[1] > 0 ? s.rec : null;
  const opts = payOptions(m.row, m.factor, lo, hi, { stretch, rec });
  const cur = opts[0];
  const cov = bandCoverage(lo, hi, m.row, m.factor);
  const payTxt = isBand ? `${money(lo)}-${money(hi)}` : money(hi);
  const loc = m.fallback ? (D.areaById.get(m.requestedArea)?.short || "Requested metro") + " (national wage benchmark)" : m.a.id === "99" && s.work === "Remote" ? "Remote, U.S." : (m.a.id === "99" ? "United States" : m.a.short);
  const bl = [(isBand ? `The proposed range of ${payTxt} ${cov.span} for ${occL} ${m.place}` : `The offer of ${payTxt} lands ${cov.hi.phrase} for ${occL} ${m.place}`)
    + `, where the median is about ${money(round(m.median))}.`];
  const ceilingPct = cur.pct;
  const band = m.lvl.band;
  if (!band) bl.push("The ceiling and range midpoint describe different budget scenarios; neither establishes the actual hiring salary.");
  if (band) {
    const lvl = m.lvl.short.toLowerCase();
    const [a, b] = band.map((p) => payAt(p, m.row, m.factor));
    if (a != null && b != null) {
      const fit = hi < a ? "The ceiling is below that benchmark." : hi < b ? "The ceiling reaches part of that benchmark."
        : lo > b ? "The proposed range is above that benchmark." : lo <= a ? "The budget spans that benchmark." : "The budget overlaps that benchmark.";
      bl.push(`For the selected ${lvl} scope, the assumed percentile-based benchmark is about ${money(round(a))}-${money(round(b))}. ${fit} This is not measured pay by years of experience.`);
    } else bl.push("The selected experience-level benchmark cannot be estimated reliably from the available percentile points.");
  }
  if (m.fallback) bl.push("The requested local wage estimate is unavailable; this brief uses national data instead.");
  if (m.cmp && m.cmp.industryMatched) {
    bl.push(`The comparable occupation, ${m.cmp.occ.name.toLowerCase()}, has a benchmark median of about ${money(round(m.cmp.median))} in the same market. This is not evidence of candidate availability or fit.`);
  }
  for (const o of opts.slice(1)) if (o.option === "Approved exception" || o.option === "Recommended range")
    bl.push(`The ${o.option.toLowerCase()} up to ${money(o.hi)} would reach ${bareP(o.phrase)}.`);
  const bonusTxt = s.bonusLo ? (s.bonusLo === s.bonusHi ? `${s.bonusLo}%` : `${s.bonusLo}-${s.bonusHi}%`) : "";
  if (s.bonusLo) bl.push(`The ${bonusTxt} target bonus lifts target total cash to about ${money(round(lo * (1 + s.bonusLo / 100)))}${!isBand && s.bonusLo === s.bonusHi ? "" : "-" + money(round(hi * (1 + s.bonusHi / 100)))}, value that base-pay comparisons do not capture.`);
  // supply
  let supply;
  if (m.a.id === "99") {
    const top = [...m.rows.entries()].filter(([id, r]) => id !== "99" && r.emp).sort((a, b) => b[1].emp - a[1].emp).slice(0, 3).map(([id]) => D.areaById.get(id).short);
    supply = `About ${m.row.emp.toLocaleString()} people work as ${occL} nationwide. ${top.length ? "Largest reported metro groups: " + top.join(", ") + "." : "Metro breakdown unavailable."}${s.work === "Remote" ? " Remote eligibility and geographic restrictions still need confirmation." : ""}`;
  } else {
    const lq = m.row.lq;
    const conc = lq == null ? "" : lq >= 1.2 ? `, ${lq.toFixed(1)} times the national concentration` : lq <= 0.8 ? `, a lower concentration than the national average (${lq.toFixed(1)} times)` : ", close to the national average concentration";
    supply = `About ${m.row.emp == null ? "an unpublished number of" : m.row.emp.toLocaleString()} people work as ${occL} in the ${m.a.short} area${conc}.`;
    if (s.near && s.near.n > 1) supply += ` Within about 60 miles there are roughly ${s.near.total.toLocaleString()} across ${s.near.n} metro areas.`;
  }
  supply += " Employment is not a count of available or qualified candidates.";
  const selling = (s.bonusLo ? [`Target bonus of ${bonusTxt} of base on top of salary.`] : []).concat(s.sell || []);
  const target = band ? band[1] : 50;
  const nxt = (ceilingPct != null && ceilingPct < target || hi < (payAt(target, m.row, m.factor) || 0)) ? opts[1] : null;
  const decisions = [];
  if (nxt) decisions.push(`Approve the pay ceiling: keep ${money(hi)} (${noThe(cur.phrase)}) or move toward ${money(nxt.hi)} (${noThe(nxt.phrase)}).`);
  decisions.push(...(s.decisions || []));
  if (!(s.decisions || []).length && (s.work === "On-site" || s.work === "Hybrid") && s.reloc === "Not specified")
    decisions.push("Confirm whether relocation support is available; it may expand the geographic search.");
  const comp = s.comp && s.comp.rows.length ? {
    note: `Wage commitments these employers filed ${s.comp.national ? "nationwide" : "in " + (s.comp.scopeName || m.a.short)} for ${occL} (${s.comp.period}, U.S. Department of Labor visa filings). Selected examples: ${s.comp.rows.length} employers, ${s.comp.rows.reduce((n,r) => n+r.filings, 0)} filings. Titles and levels vary. These are not verified competitors, current openings, actual hires, or a representative pay sample. ${s.comp.rows.length < 5 || s.comp.rows.reduce((n,r)=>n+r.filings,0)<20 ? "Limited sample; interpret cautiously." : ""}`,
    rows: s.comp.rows.map((r) => [r.employer, String(r.filings), money(r.median), r.title]) } : null;
  const about = `Pay data: U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics (May ${D.meta.year}), ${occL} ${m.a.id === "99" ? "in the United States" : "in " + m.a.name}${m.ind ? `, adjusted for ${m.ind.name.toLowerCase()} employers` : ""}. ${m.ag.basis === "published" ? "Published wages are displayed without aging" : "Figures are modeled to today using " + m.ag.desc + " (not observed current wages)"}; the published figures are listed under market pay detail. BLS pay covers base wages and some incentive pay across all experience levels; it excludes annual performance bonuses, equity and benefits. Employer figures are U.S. Department of Labor visa wage filings (LCA): wage commitments, not job postings or hires. Experience-level ranges are rules of thumb. This analysis describes the market; it does not predict how long a search will take.`;
  const contractNote = ["Contract","Contract-to-hire"].includes(s.employment) ? " Annual occupational wages are not contract rates or client bill rates; benefits, paid hours, overtime and employer costs are separate." : "";
  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const title = s.roleTitle || m.title;
  return {
    title, loc, today,
    subtitle: [loc, `Benchmark: ${occL}`, ...(s.employment && s.employment !== "Not specified" ? [s.employment] : [])].concat(s.preparedFor ? [`Prepared for ${s.preparedFor}`] : [], [today]).join(" | "),
    bottomLine: bl.join(" "),
    kpis: [["Proposed base", isBand ? `${k(lo)}-${k(hi)}` : k(hi), "Annual salary"], ["Market median", k(m.median), `BLS published ${k(m.row.p50)}`],
      ["Your ceiling reaches", cov.hiLabel, m.a.id === "99" ? "Percentile of U.S. pay" : "Percentile of local pay"],
      ["People in this role", m.row.emp ? m.row.emp.toLocaleString() : "n/a", m.a.id === "99" ? "Nationwide" : `In the ${m.a.short} area`]],
    chart: { row: m.row, factor: m.factor, lo, hi, level: m.levelRange },
    options: opts.map((o) => [o.option, o.lo !== o.hi ? `${money(o.lo)}-${money(o.hi)}` : money(o.hi), noThe(o.phrase), o.reach]),
    competitors: comp, supply, selling, strategy: s.strategy || null, tradeoffs: s.trade || [], decisions,
    percentiles: PCTS.map((p) => [p === 50 ? "Median" : ordinal(p), money(m.row["p" + p] == null ? null : round(m.row["p" + p] * m.factor, 100)), money(m.row["p" + p])]),
    about: about + contractNote, contact: s.contact || "",
    summary: [title, loc, isBand ? `${k(lo)}-${k(hi)}` : k(hi), k(m.median), cov.hiLabel],
    key: `${title}|${m.requestedArea || m.a.id}`,
  };
}

// ---------------- PDF ----------------
const NAVY = [16, 36, 59], BLUE = [37, 99, 235], GREY = [91, 107, 128], SLATE = [241, 245, 249], LINE = [226, 232, 240], TEAL = [204, 239, 233];
const clean = (t) => String(t ?? "").replace(/[≈]/g, "~").replace(/[→]/g, "->").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\u2009/g, " ");

class Doc {
  constructor(footer) {
    this.d = new window.jspdf.jsPDF({ unit: "mm", format: "letter" });
    this.W = this.d.internal.pageSize.getWidth(); this.H = this.d.internal.pageSize.getHeight();
    this.L = 18; this.R = 18; this.T = 20; this.B = 18; this.CW = this.W - this.L - this.R; this.footer = footer;
    this.y = this.T; this.header();
  }
  header() { this.d.setFont("helvetica", "normal"); this.d.setFontSize(7.5); this.d.setTextColor(...GREY);
    this.d.text("ENGINEERING MARKET ASSESSMENT", this.L, 12); this.y = this.T; }
  page() { this.d.addPage(); this.header(); }
  keep(h) { if (this.y + h > this.H - this.B) this.page(); }
  font(size, style = "normal", color = NAVY) { this.d.setFont("helvetica", style); this.d.setFontSize(size); this.d.setTextColor(...color); }
  lines(t, w, size) { this.d.setFontSize(size); return this.d.splitTextToSize(clean(t), w); }
  para(t, { size = 9.5, color = NAVY, style = "normal", gap = 2, x = this.L, w = this.CW } = {}) {
    this.font(size, style, color); const ls = this.lines(t, w, size); const lh = size * 0.42;
    for (const l of ls) { this.keep(lh); this.d.text(l, x, this.y + lh * 0.8); this.y += lh; }
    this.y += gap;
  }
  h1(t) { this.font(18, "bold"); this.keep(10); this.d.text(clean(t), this.L, this.y + 6); this.y += 10; }
  h2(t, min = 14) { this.keep(min); this.y += 3; this.font(11.5, "bold"); this.d.text(clean(t), this.L, this.y + 4); this.y += 6.5;
    this.d.setDrawColor(...LINE); this.d.setLineWidth(0.3); this.d.line(this.L, this.y, this.L + this.CW, this.y); this.y += 2.5; }
  callout(label, t) {
    const ls = this.lines(t, this.CW - 9, 10); const hgt = ls.length * 4.4 + 11; this.keep(hgt + 2);
    this.d.setFillColor(...SLATE); this.d.rect(this.L, this.y, this.CW, hgt, "F"); this.d.setFillColor(...BLUE); this.d.rect(this.L, this.y, 1.2, hgt, "F");
    this.font(8.5, "bold", BLUE); this.d.text(label.toUpperCase(), this.L + 4.5, this.y + 5.5);
    this.font(10, "normal"); ls.forEach((l, i) => this.d.text(l, this.L + 4.5, this.y + 10.5 + i * 4.4)); this.y += hgt + 4;
  }
  kpis(items) {
    const gap = 3, w = (this.CW - gap * 3) / 4, hgt = 19; this.keep(hgt + 3);
    items.forEach(([l, v, n], i) => { const x = this.L + i * (w + gap);
      this.d.setFillColor(...SLATE); this.d.roundedRect(x, this.y, w, hgt, 1.5, 1.5, "F");
      this.font(7, "normal", GREY); this.d.text(clean(l), x + 3, this.y + 4.5);
      this.font(14, "bold"); this.d.text(clean(v), x + 3, this.y + 11.5);
      this.font(6.5, "normal", GREY); this.d.text(this.lines(n, w - 5, 6.5)[0] || "", x + 3, this.y + 16); });
    this.y += hgt + 4;
  }
  chart(c) {
    const hgt = 30; this.keep(hgt + 4);
    const pts = PCTS.map((p) => [p, c.row["p" + p]]).filter(([, v]) => v != null).map(([p, v]) => [p, v * c.factor]);
    const vals = pts.map((x) => x[1]).concat([c.lo, c.hi], c.level ? c.level.filter(Boolean) : []);
    const lo = Math.min(...vals) * 0.96, hi = Math.max(...vals) * 1.03, x0 = this.L + 6, x1 = this.L + this.CW - 6;
    const X = (v) => x0 + (x1 - x0) * (v - lo) / (hi - lo), y = this.y + 13;
    if (c.level && c.level[0] && c.level[1]) { this.d.setFillColor(...TEAL); this.d.rect(X(c.level[0]), y - 4, X(c.level[1]) - X(c.level[0]), 8, "F"); }
    this.d.setDrawColor(...NAVY); this.d.setLineWidth(0.8); this.d.line(X(pts[0][1]), y, X(pts[pts.length - 1][1]), y);
    pts.forEach(([p, v]) => { this.d.setLineWidth(0.5); this.d.line(X(v), y - 3, X(v), y + 3);
      this.font(7, "normal", GREY); this.d.text(p === 50 ? "Median" : ordinal(p), X(v), y - 5, { align: "center" });
      this.font(7.5, "bold"); this.d.text(k(v), X(v), y - 8.5, { align: "center" }); });
    this.d.setFillColor(...BLUE); this.d.roundedRect(X(c.lo), y + 5, Math.max(1.5, X(c.hi) - X(c.lo)), 2.6, 1.2, 1.2, "F");
    this.font(7.5, "bold", BLUE); this.d.text(c.lo === c.hi ? `Proposed ${k(c.hi)}` : `Proposed ${k(c.lo)}-${k(c.hi)}`, (X(c.lo) + X(c.hi)) / 2, y + 12, { align: "center" });
    this.y += hgt - 4;
    this.para("Ticks: selected market wage benchmark; blue: proposed pay" + (c.level ? "; shading: typical pay for the experience level (rule of thumb)." : "."), { size: 7, color: GREY });
  }
  table(headers, rows, widths, size = 8) {
    const lh = size * 0.42, pad = 1.6;
    const rowH = (cells, bold) => { this.d.setFont("helvetica", bold ? "bold" : "normal");
      return Math.max(...cells.map((c, i) => this.lines(c, widths[i] - 2.5, size).length)) * lh + pad * 2; };
    const draw = (cells, bold, fill) => { const hgt = rowH(cells, bold); this.keep(hgt + 1);
      if (fill) { this.d.setFillColor(...SLATE); this.d.rect(this.L, this.y, widths.reduce((a, b) => a + b), hgt, "F"); }
      let x = this.L; this.font(size, bold ? "bold" : "normal");
      cells.forEach((c, i) => { this.lines(c, widths[i] - 2.5, size).forEach((l, j) => this.d.text(l, x + 1.2, this.y + pad + lh * (j + 0.8))); x += widths[i]; });
      this.y += hgt; if (!fill) { this.d.setDrawColor(...LINE); this.d.setLineWidth(0.2); this.d.line(this.L, this.y, this.L + widths.reduce((a, b) => a + b), this.y); } };
    draw(headers, true, true); rows.forEach((r) => draw(r.map(String), false, false)); this.y += 2.5;
  }
  bullets(items, numbered = false) {
    items.forEach((t, i) => { const ls = this.lines(t, this.CW - 6, 9.5); this.keep(ls.length * 4.2 + 1);
      this.font(9.5, numbered ? "bold" : "normal", numbered ? BLUE : NAVY); this.d.text(numbered ? `${i + 1}.` : "-", this.L + 0.5, this.y + 3.4);
      this.font(9.5); ls.forEach((l, j) => this.d.text(l, this.L + 6, this.y + 3.4 + j * 4.2)); this.y += ls.length * 4.2 + 1.2; });
    this.y += 1.5;
  }
  finish() { const n = this.d.getNumberOfPages();
    for (let i = 1; i <= n; i++) { this.d.setPage(i); this.font(7, "normal", GREY);
      this.d.text(clean(`${this.footer}  |  Public data: BLS OEWS, DOL OFLC  |  Page ${i} of ${n}`), this.W / 2, this.H - 9, { align: "center" }); }
    return this.d; }
}

function section(doc, b, inPack) {
  doc.h1(b.title); doc.para(b.subtitle, { size: 9, color: GREY });
  doc.callout("Bottom line", b.bottomLine); doc.kpis(b.kpis);
  doc.h2("Where your pay sits in this market", 40); doc.chart(b.chart);
  doc.h2("Pay options", 30); doc.table(["Option", "Base pay", "Ceiling reaches", "Ceiling vs assumed level"], b.options, [40, 32, 30, 77.9]);
  doc.para("Experience levels follow a rule of thumb: entry pay sits around the 10th-25th percentile, intermediate 25th-50th, senior 50th-75th and lead 75th-90th. Actual pay also depends on skills, industry and timing.", { size: 7.5, color: GREY });
  if (b.competitors) { doc.h2("Potential competing employers", 30 + 8 * b.competitors.rows.length); doc.para(b.competitors.note, { size: 8.5, color: GREY });
    doc.table(["Employer", "Filings", "Median filed wage", "Most common title"], b.competitors.rows, [62, 17, 31, 69.9]); }
  doc.h2("Talent supply", 22); doc.para(b.supply);
  if (b.strategy) { doc.h2("Sourcing strategy", 45); doc.para(b.strategy.overview);
    if(b.strategy.rows.length) doc.table(["Metro","Reported employment","Wage reference"],b.strategy.rows,[70,50,59.9]);
    doc.para(b.strategy.note,{size:8,color:GREY}); }
  if (b.selling.length) { doc.h2("Your selling points", 20); doc.bullets(b.selling); }
  if (b.tradeoffs.length) { doc.h2("Requirements to weigh", 20); doc.bullets(b.tradeoffs); }
  if (b.decisions.length) { doc.h2("Decisions needed", 22); doc.bullets(b.decisions, true); }
  doc.h2("Market pay detail", 38); doc.table(["Percentile", "Benchmark pay", "BLS published"], b.percentiles, [40, 50, 50]);
  doc.h2("About this analysis", 40); doc.para(b.about, { size: 8, color: GREY });
  if (!inPack && b.contact) doc.para(`Contact: ${b.contact}`, { size: 8.5, color: GREY });
}

export function briefPdf(b) { const doc = new Doc(b.title); section(doc, b, false); return doc.finish(); }

export function packPdf(briefs, { preparedFor = "", contact = "" } = {}) {
  const doc = new Doc("Compensation market assessment" + (preparedFor ? ` - ${preparedFor}` : ""));
  doc.h1("Compensation market assessment");
  doc.para((preparedFor ? `Prepared for ${preparedFor}  |  ` : "") + new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }), { size: 9.5, color: GREY });
  if (contact) doc.para(`Contact: ${contact}`, { size: 8.5, color: GREY });
  doc.para(`Where the proposed pay for ${briefs.length} role${briefs.length === 1 ? "" : "s"} sits in today's market, what each pay choice would reach, and the decisions that would most improve the search.`);
  doc.h2("Summary"); doc.table(["Role", "Location", "Proposed base", "Market median", "Ceiling reaches"], briefs.map((b) => b.summary), [50, 36, 32, 28, 33.9]);
  doc.h2("Bottom line by role"); briefs.forEach((b) => { doc.para(b.title, { style: "bold", gap: 0.5 }); doc.para(b.bottomLine); });
  briefs.forEach((b) => { doc.page(); section(doc, b, true); });
  return doc.finish();
}
