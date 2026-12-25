// Small UI helpers: element builder, searchable picker, pay chart, tables.
import { k, money, ordinal, PCTS } from "./math.js";

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [a, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (a === "class") el.className = v;
    else if (a === "html") el.innerHTML = v;
    else if (a.startsWith("on")) el.addEventListener(a.slice(2), v);
    else if (a === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(a, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Searchable picker. items: [{value, label, sub?, group?}]. Calls onPick(value).
export function combo({ items, value, placeholder = "Search…", onPick, id }) {
  const input = h("input", { type: "text", placeholder, autocomplete: "off", id, role: "combobox", "aria-expanded": "false" });
  const list = h("div", { class: "combo-list", role: "listbox" });
  const box = h("div", { class: "combo" }, input, list);
  let shown = [], hl = 0, current = value;
  const labelOf = (v) => (items.find((i) => i.value === v) || {}).label || "";
  input.value = labelOf(current);
  function render(q) {
    const t = q.trim().toLowerCase();
    shown = (t ? items.filter((i) => (i.label + " " + (i.sub || "") + " " + (i.keys || "")).toLowerCase().includes(t)) : items).slice(0, 80);
    list.innerHTML = "";
    if (!shown.length) { list.append(h("div", { class: "empty" }, "No matches")); return; }
    let g = null;
    shown.forEach((it, idx) => {
      if (it.group && it.group !== g) { g = it.group; list.append(h("div", { class: "group" }, g)); }
      list.append(h("div", { class: "opt" + (idx === hl ? " hl" : ""), role: "option", "data-i": idx,
        onmousedown: (e) => { e.preventDefault(); pick(idx); } }, it.label, it.sub ? h("small", {}, it.sub) : null));
    });
  }
  function open() { box.classList.add("open"); input.setAttribute("aria-expanded", "true"); hl = 0; render(""); input.select(); }
  function close() { box.classList.remove("open"); input.setAttribute("aria-expanded", "false"); input.value = labelOf(current); }
  function pick(idx) { const it = shown[idx]; if (!it) return; current = it.value; input.value = it.label; close(); onPick && onPick(it.value); }
  input.addEventListener("focus", open);
  input.addEventListener("input", () => { hl = 0; box.classList.add("open"); render(input.value); });
  input.addEventListener("blur", () => setTimeout(close, 120));
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { hl = Math.min(hl + 1, shown.length - 1); render(input.value === labelOf(current) ? "" : input.value); e.preventDefault(); }
    else if (e.key === "ArrowUp") { hl = Math.max(hl - 1, 0); render(input.value === labelOf(current) ? "" : input.value); e.preventDefault(); }
    else if (e.key === "Enter") { pick(hl); e.preventDefault(); }
    else if (e.key === "Escape") { input.blur(); }
  });
  box.set = (v) => { current = v; input.value = labelOf(v); };
  box.setItems = (its, v) => { items = its; current = v; input.value = labelOf(v); };
  return box;
}

export function field(label, control, { hint, cls } = {}) {
  // A select or radio group wrapped in its label would otherwise be announced with its current value
  // ("Engagement type Unspecified"); name it explicitly so screen readers and tests get the label alone.
  if (control && typeof control.getAttribute === "function" && !control.getAttribute("aria-label") &&
      (String(control.tagName).toUpperCase() === "SELECT" || control.getAttribute("role") === "radiogroup")) control.setAttribute("aria-label", String(label));
  // A label wrapping a group of buttons would name (and click) the first button, so groups get a plain wrapper.
  const group = control && typeof control.getAttribute === "function" && control.getAttribute("role") === "radiogroup";
  return h(group ? "div" : "label", { class: "f" + (cls ? " " + cls : "") }, h("span", {}, label, hint ? h("span", { class: "hint" }, " " + hint) : null), control);
}
export function seg(options, value, onChange) {
  const wrap = h("div", { class: "seg", role: "radiogroup" });
  options.forEach(([v, label]) => wrap.append(h("button", { type: "button", class: v === value ? "on" : "", role: "radio",
    "aria-checked": v === value ? "true" : "false", onclick: () => { [...wrap.children].forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-checked", "false"); });
      wrap.querySelector(`[data-v="${v}"]`).classList.add("on"); wrap.querySelector(`[data-v="${v}"]`).setAttribute("aria-checked", "true"); onChange(v); }, "data-v": v }, label)));
  return wrap;
}
export function numberInput(value, { placeholder = "", step = 1000, min = 0 } = {}) {
  return h("input", { type: "number", inputmode: "numeric", min, step, placeholder, value: value || "" });
}
export const num = (input) => { const v = parseFloat(String(input.value).replace(/[$,]/g, "")); return !Number.isFinite(v) || v < 0 ? 0 : v; };

export function kpis(items) {
  return h("div", { class: "kpis" }, items.map(([l, v, n]) => h("div", { class: "kpi" }, h("div", { class: "l" }, l), h("div", { class: "v" }, v), n ? h("div", { class: "n" }, n) : null)));
}
export function table(headers, rows, { numCols = [], hlRow = null, sortable = false } = {}) {
  const thead = h("tr", {}, headers.map((x, i) => h("th", { class: (numCols.includes(i) ? "num" : "") + (sortable ? " sortable" : "") }, x)));
  const tbody = h("tbody");
  let data = rows.slice(), dir = {};
  function draw() {
    tbody.innerHTML = "";
    data.forEach((r) => tbody.append(h("tr", { class: hlRow && hlRow(r) ? "hl" : "" },
      r.map((c, i) => h("td", { class: numCols.includes(i) ? "num" : "" }, c && c.display !== undefined ? c.display : c)))));
  }
  if (sortable) thead.querySelectorAll("th").forEach((th, i) => {
    th.tabIndex = 0; th.setAttribute("aria-sort", "none");
    const sort = () => {
    dir[i] = !dir[i];
    thead.querySelectorAll("th").forEach((el) => el.setAttribute("aria-sort", "none"));
    th.setAttribute("aria-sort", dir[i] ? "descending" : "ascending");
    const key = (c) => (c && c.sort !== undefined ? c.sort : c);
    data.sort((a, b) => { const x = key(a[i]), y = key(b[i]); const s = x == null ? 1 : y == null ? -1 : x > y ? 1 : x < y ? -1 : 0; return dir[i] ? -s : s; });
    draw();
    };
    th.addEventListener("click", sort);
    th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sort(); } });
  });
  draw();
  // Wide tables scroll sideways; make that reachable from the keyboard.
  return h("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": headers.join(", ").slice(0, 100) }, h("table", {}, h("thead", {}, thead), tbody));
}
// sortable cell: {display, sort}
export const cell = (display, sort) => ({ display, sort });

// Horizontal pay distribution: percentile ticks, optional band, marker(s) and level shading.
export function payChart(row, factor, { band = null, markers = [], level = null } = {}) {
  const narrow = window.innerWidth < 640;
  const W = narrow ? 430 : 760, L = narrow ? 26 : 40, R = L, y = 100, H = 126 + (band ? 30 : 0) + markers.length * 18;
  const pts = PCTS.map((p) => [p, row["p" + p]]).filter(([, w]) => w != null).map(([p, w]) => [p, w * factor]);
  if (pts.length < 2) return h("p", { class: "note" }, "Not enough published data to chart.");
  const vals = pts.map((x) => x[1]).concat(band || [], markers.map((m) => m.value), level ? level.filter(Boolean) : []);
  const lo = Math.min(...vals) * 0.96, hi = Math.max(...vals) * 1.03;
  const X = (v) => L + (W - L - R) * (v - lo) / (hi - lo);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pay distribution chart">`;
  if (level && level[0] && level[1]) s += `<rect x="${X(level[0])}" y="${y - 18}" width="${X(level[1]) - X(level[0])}" height="36" fill="#CCEFE9" opacity=".7" rx="4"/>`;
  s += `<line x1="${X(pts[0][1])}" x2="${X(pts[pts.length - 1][1])}" y1="${y}" y2="${y}" stroke="#10243B" stroke-width="3" stroke-linecap="round"/>`;
  let lastX = -1e9, lifted = false;
  pts.forEach(([p, w]) => {
    const x = X(w); lifted = x - lastX < 58 && !lifted; lastX = x;
    const dy = lifted ? -32 : 0;   // stagger labels that would overlap the previous one
    s += `<line x1="${x}" x2="${x}" y1="${y - 12 + (lifted ? -18 : 0)}" y2="${y + 12}" stroke="#10243B" stroke-width="2"/>`;
    s += `<text x="${x}" y="${y - 22 + dy}" text-anchor="middle" font-size="13" fill="#5B6B80">${p === 50 ? "Median" : ordinal(p)}</text>`;
    s += `<text x="${x}" y="${y - 38 + dy}" text-anchor="middle" font-size="13" font-weight="600" fill="#10243B">${k(w)}</text>`;
  });
  if (band) {
    const [a, b] = band;
    s += `<rect x="${X(a)}" y="${y + 20}" width="${Math.max(4, X(b) - X(a))}" height="10" rx="5" fill="#2563EB"/>`;
    s += `<text x="${(X(a) + X(b)) / 2}" y="${y + 50}" text-anchor="middle" font-size="13" font-weight="650" fill="#2563EB">${a === b ? k(a) : k(a) + "–" + k(b)}</text>`;
  }
  markers.forEach((m, i) => {
    s += `<circle cx="${X(m.value)}" cy="${y}" r="8" fill="${m.color || "#B45309"}" stroke="#fff" stroke-width="2"/>`;
    s += `<text x="${X(m.value)}" y="${y + 34 + (band ? 30 : 0) + i * 18}" text-anchor="middle" font-size="13" font-weight="650" fill="${m.color || "#B45309"}">${m.label}</text>`;
  });
  s += `</svg>`;
  const legend = h("div", { class: "legend" },
    h("span", {}, h("i", { style: { background: "#10243B" } }), "Selected wage benchmark"),
    band ? h("span", {}, h("i", { style: { background: "#2563EB" } }), "Your pay") : null,
    level ? h("span", {}, h("i", { style: { background: "#CCEFE9" } }), "Assumed experience-level benchmark") : null);
  return h("div", {}, h("div", { html: s }), legend);
}
export const pill = (text, t) => h("span", { class: `pill ${t}` }, text);
export { k, money };
