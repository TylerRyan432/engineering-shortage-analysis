// Compare locations: where the talent is, what it costs, relocation and remote comparisons.
import { D, area as areaOf, pay } from "./data.js";
import { percentileOf, pctLabel, sourcingStrategy, miles, priceEquivalent, relocationEquivalent, money, k, round } from "./math.js";
import { h, field, numberInput, num, table, cell, seg, combo } from "./ui.js";
import { model, modelNotes, basisLine } from "./model.js";
import { scaffold, nextSteps } from "./pages_core.js";

const COLORS = { "Primary": "#0F766E", "Needs a strong pitch": "#B45309", "Secondary": "#2563EB", "Low priority": "#94A3B8" };
let atlas = null;
async function getAtlas() { if (!atlas) atlas = await fetch("vendor/states-albers-10m.json").then((r) => r.json()); return atlas; }

function mapView(rows, home, onSelect) {
  const wrap = h("div", { class: "map", style: { position: "relative" } });
  getAtlas().then((us) => {
    if (!window.d3 || !window.topojson) { wrap.append(h("p", { class: "note" }, "Map unavailable.")); return; }
    const proj = d3.geoAlbersUsa().scale(1300).translate([487.5, 305]);
    const path = d3.geoPath();
    const svg = d3.create("svg").attr("viewBox", "0 0 975 610").attr("role", "img").attr("aria-label", "Map of metro areas");
    svg.append("path").datum(topojson.feature(us, us.objects.states)).attr("fill", "#EEF2F7").attr("d", path);
    svg.append("path").datum(topojson.mesh(us, us.objects.states, (a, b) => a !== b)).attr("fill", "none").attr("stroke", "#fff").attr("stroke-width", 1).attr("d", path);
    const maxW = Math.max(1, ...rows.map((r) => r.workers));
    const tip = h("div", { class: "tip" });
    const pts = rows.filter((r) => r.lat != null).map((r) => ({ r, xy: proj([r.lon, r.lat]) })).filter((p) => p.xy)
      .sort((a, b) => b.r.workers - a.r.workers);
    svg.selectAll("circle").data(pts).join("circle").attr("cx", (d) => d.xy[0]).attr("cy", (d) => d.xy[1])
      .attr("r", (d) => 3 + 22 * Math.sqrt(d.r.workers / maxW)).attr("fill", (d) => COLORS[d.r.priority]).attr("fill-opacity", .78)
      .attr("stroke", "#fff").attr("stroke-width", 1).style("cursor", "pointer")
      .on("click", (e, d) => onSelect?.(d.r.id))
      .on("mousemove", (e, d) => { const b = wrap.getBoundingClientRect(); tip.style.display = "block";
        tip.style.left = Math.min(e.clientX - b.left + 12, b.width - 250) + "px"; tip.style.top = (e.clientY - b.top + 12) + "px";
        tip.replaceChildren(h("b", {}, d.r.name), h("div", {}, d.r.priority), h("div", {}, `${d.r.workers.toLocaleString()} in role · median ${k(d.r.median)}`), h("div", {}, `Pay rank: ${d.r.pctTxt} · click to shortlist`)); })
      .on("mouseleave", () => (tip.style.display = "none"));
    if (home && home.lat != null) { const xy = proj([home.lon, home.lat]);
      if (xy) svg.append("path").attr("d", d3.symbol(d3.symbolDiamond, 180)()).attr("transform", `translate(${xy[0]},${xy[1]})`).attr("fill", "#10243B").attr("stroke", "#fff"); }
    wrap.append(svg.node(), tip);
  });
  return h("div", {}, wrap, h("div", { class: "legend" }, Object.entries(COLORS).map(([l, c]) => h("span", {}, h("i", { style: { background: c } }), l)),
    h("span", {}, h("i", { style: { background: "#10243B", borderRadius: "2px", transform: "rotate(45deg)" } }), "Hiring location")));
}

export function locations(app, params) {
  const ins = {};
  const selected = new Set();
  scaffold(app, {
    id: "locations", title: "Compare locations", params,
    sub: "Where this talent is concentrated, what it costs in each metro, and how your pay ranks there. Use it for relocation searches, remote roles or picking a site.",
    extra: (onChange) => {
      ins.pay = numberInput(params.pay || params.hi || params.offer, { placeholder: "e.g. 130000" });
      ins.min = numberInput(params.min || 500, { step: 100 });
      ins.pay.addEventListener("change", () => onChange({ pay: num(ins.pay) || "" }));
      ins.min.addEventListener("change", () => onChange({ min: num(ins.min) || "" }));
      ins.r = numberInput(params.r || 60, { step: 10 });
      ins.r.addEventListener("change", () => onChange({ r: num(ins.r) || "" }));
      return h("div", { style: { marginTop: "14px" } }, h("div", { class: "fields" },
        field("Pay to compare ($)", ins.pay, { hint: "(base salary)" }), field("Minimum people in the role", ins.min),
        field("Commuting radius (miles)", ins.r, { hint: "(commuting view)" }),
        field("Search type", seg([["reloc", "Relocation"], ["remote", "Remote"], ["local", "Commuting"]], params.mode || "reloc", (v) => onChange({ mode: v })), { cls: "span-4" })));
    },
    render: async () => {
      const m = await model(params);
      const out = [...modelNotes(m)];
      const mode = params.mode || "reloc";
      const payv = +params.pay || +params.hi || round(m.median);
      if (!params.pay && !params.hi) ins.pay.placeholder = `Default: ${money(payv)} median`;
      const home = areaOf(params.area)?.id === "99" ? null : areaOf(params.area);
      const minW = +params.min || 500;
      const rows = [];
      const shortlist = h("div", { class: "card" });
      const controls = new Map();
      for (const [id, r] of m.rows) {
        if (id === "99" || !r.emp || r.p50 == null) continue;
        const a = areaOf(id); if (!a) continue;
        const pr = percentileOf(payv, r, m.factor);
        const dist = home && home.lat != null && a.lat != null ? miles(home.lat, home.lon, a.lat, a.lon) : null;
        rows.push({ id, name: a.short, workers: r.emp, lq: r.lq, median: r.p50 * m.factor, pct: pr.pct, phrase: pr.phrase, pctTxt: pctLabel(pr),
          priority: sourcingStrategy(pr.pct, pr.phrase, r.lq, r.emp), rpp: a.rpp, dist, lat: a.lat, lon: a.lon,
          homePrices: home && home.rpp && a.rpp ? priceEquivalent(r.p50 * m.factor, a.rpp, home.rpp) : null });
      }
      let view = rows;
      if (mode === "local") {
        if (!home) { out.push(h("div", { class: "callout" }, "Pick a hiring metro (not the national view) to see what is within commuting distance.")); out.push(nextSteps(params, "locations")); return out; }
        const radius = +params.r || 60;
        view = rows.filter((r) => r.dist != null && r.dist <= radius).sort((a, b) => a.dist - b.dist);
        const total = view.reduce((s, r) => s + r.workers, 0);
        out.push(h("div", { class: "card answer" }, h("div", { class: "kicker" }, `Within ${radius} miles of ${home ? home.short : "—"}`),
          h("div", { class: "big" }, `${total.toLocaleString()} people`), h("p", {}, `work as ${m.o.name.toLowerCase()} across ${view.length} metro area${view.length === 1 ? "" : "s"} (distances between metro center points).`)));
      } else {
        view = rows.filter((r) => r.workers >= minW && !(home && r.id === home.id));
        const counts = {}; view.forEach((r) => (counts[r.priority] = (counts[r.priority] || 0) + 1));
        out.push(h("div", { class: "card answer" }, h("div", { class: "kicker" }, `${m.title} · ${mode === "remote" ? "remote hiring" : home ? "relocation search" : "national market exploration"} · ${money(payv)}`),
          h("div", { class: "big" }, `${counts["Primary"] || 0} primary markets`),
          h("p", {}, mode === "remote" ? `Candidates stay where they live, so ${money(payv)} is ranked against each metro's own pay for ${m.o.name.toLowerCase()}.`
            : home ? `Explore potential sourcing metros for relocation to ${home.short}. Ranked by ${money(payv)} relative to each metro’s occupation wages and employment. Willingness to relocate is unknown.` : "Choose a hiring metro for a relocation comparison. Until then, this is national market exploration; no destination or travel distance is assumed.")));
        out.push(h("div", { class: "card" }, h("h3", {}, "Talent map"), mapView(view, home, toggle),
          h("p", { class: "note", style: { marginTop: "8px" } }, "Circle size: people in the role. Primary = your pay ranks at the 40th percentile or higher there and the pool is deep (5,000+ people, or 500+ at 1.2× the national concentration). Needs a strong pitch = deep pool but pay ranks lower. Rules of thumb, not measured candidate availability. Click a metro on the map or use the shortlist checkboxes below.")));
      }
      const order = { "Primary": 0, "Needs a strong pitch": 1, "Secondary": 2, "Low priority": 3 };
      const sorted = mode === "local" ? view : view.slice().sort((a, b) => order[a.priority] - order[b.priority] || b.workers - a.workers);
      const drawShortlist = () => {
        const picks = rows.filter((r) => selected.has(r.id));
        shortlist.replaceChildren(h("h3", {}, "Metro shortlist"), h("p", { class: "note" }, `Compare up to 3 metros (${picks.length}/3). Shortlist selections stay in this view; use CSV to save them.`),
          picks.length ? table(["Metro","People","Median","Pay rank","Concentration","Price index"], picks.map((r) => [r.name, r.workers.toLocaleString(), k(r.median), r.pctTxt, r.lq == null ? "—" : r.lq.toFixed(1) + "×", r.rpp ?? "—"])) : h("p", { class: "muted" }, "Select metros in the table or on the map."),
          ((picks.length ? h("div", { class: "btn-row" }, h("button", { class: "btn ghost small", onclick: () => { selected.clear(); drawShortlist(); } }, "Clear shortlist"),
            h("button", { class: "btn ghost small", onclick: () => exportMetros(picks) }, "Download shortlist (CSV)")) : null)??""));
        controls.forEach((checkbox, id) => { checkbox.checked = selected.has(id); checkbox.disabled = selected.size >= 3 && !selected.has(id); });
      };
      function toggle(id) {
        if (selected.has(id)) selected.delete(id);
        else if (selected.size < 3) selected.add(id);
        drawShortlist();
      }
      const exportMetros = (picks) => {
        const escape = (v) => '"' + String(v ?? "").replaceAll('"', '""') + '"';
        const csv = [["Metro","Employment","Benchmark median","Pay rank","Concentration","Price index","Comparison base salary","BLS reference year","Wage benchmark"],
          ...picks.map((r) => [r.name,r.workers,Math.round(r.median),r.pctTxt,r.lq,r.rpp,payv,D.meta.year,m.ag.desc])].map((row) => row.map(escape).join(",")).join("\r\n");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const a = h("a", { href:url, download:"metro-shortlist.csv" }); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      for (const id of selected) if (!rows.some((r) => r.id === id)) selected.delete(id);
      out.push(shortlist);
      const headers = ["Metro", "Priority", "People", "Concentration", "Median", "Your pay ranks", "Price level"];
      if (home) headers.push("Distance", `At ${home.short.split(",")[0]} prices`);
      out.push(h("div", { class: "card" }, h("h3", {}, "Metro areas"), h("p", { class: "note" }, "Tap a column to sort. Price level: BEA Regional Price Parity, U.S. = 100."),
        table(headers, sorted.map((r) => { const check = h("input", { type: "checkbox", "aria-label": "Shortlist " + r.name, onchange: () => toggle(r.id) });
          controls.set(r.id, check);
          const row = [cell(h("label", { class: "metro-select" }, check, r.name),r.name), h("span", { style: { color: r.priority === "Low priority" ? "#5B6B80" : COLORS[r.priority], fontWeight: 650 } }, r.priority),
          cell(r.workers.toLocaleString(), r.workers), cell(r.lq != null ? r.lq.toFixed(1) + "×" : "—", r.lq), cell(k(r.median), r.median),
          cell(r.pctTxt, r.pct != null ? r.pct : r.phrase.startsWith("above") ? 101 : -1), cell(r.rpp ?? "—", r.rpp)];
          if (home) row.push(cell(r.dist != null ? Math.round(r.dist).toLocaleString() + " mi" : "—", r.dist), cell(r.homePrices ? k(r.homePrices) : "—", r.homePrices));
          return row; }), { numCols: [2, 3, 4, 5, 6, 7, 8], sortable: true })));
      drawShortlist();
      out.push(relocationCalc(m, payv));
      out.push(h("p", { class: "note" }, basisLine(m)));
      out.push(nextSteps(params, "locations"));
      return out;
    },
  });
}

function relocationCalc(m, payv) {
  const ids = [...m.rows.keys()].filter((id) => id !== "99" && areaOf(id));
  const items = ids.map((id) => ({ value: id, label: areaOf(id).short, keys: areaOf(id).name })).sort((a, b) => a.label.localeCompare(b.label));
  let from = "", to = m.a.id !== "99" && m.rows.has(m.a.id) ? m.a.id : "";
  const payIn = numberInput(payv);
  const res = h("div");
  const calc = () => {
    const rf = m.rows.get(from), rt = m.rows.get(to), af = areaOf(from), at = areaOf(to);
    const p = num(payIn); if (!p || !rf || !rt || from === to) { res.replaceChildren(h("p", { class: "note" }, "Choose two distinct metro areas and enter a salary.")); return; }
    const eq = relocationEquivalent(p, rf, rt, m.factor, m.factor);
    const lines = [h("p", {}, `${money(p)} for ${m.o.name.toLowerCase()} in ${af.short} is equivalent to about `, h("b", {}, money(round(eq.pay, 500))), ` in ${at.short} (${eq.how} of each metro's pay for this role).`)];
    if (af.rpp && at.rpp) lines.push(h("p", {}, `For the same buying power, ${at.short} would take about `, h("b", {}, money(round(priceEquivalent(p, af.rpp, at.rpp), 500))), ` (BEA price levels ${af.rpp} vs ${at.rpp}).`));
    res.replaceChildren(...lines);
  };
  payIn.addEventListener("input", calc);
  const box = h("div", { class: "card" }, h("h3", {}, "Relocation pay comparison"),
    h("div", { class: "fields" }, field("Pay ($)", payIn), field("From", combo({ items, value: from, placeholder: "Select origin metro", onPick: (v) => { from = v; calc(); } })),
      field("To", combo({ items, value: to, placeholder: "Select destination metro", onPick: (v) => { to = v; calc(); } }))), h("div", { style: { marginTop: "12px" } }, res),
    h("p", { class: "note" }, "Market-position comparison and BEA buying power are different questions: the first keeps the candidate at the same rank among peers, the second keeps their spending power. BEA price levels are metro-wide averages including housing."));
  calc();
  return box;
}
