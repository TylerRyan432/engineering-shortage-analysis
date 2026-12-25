import { init } from "./data.js";
import { readHash, DEFAULT, writeParams, syncNav } from "./model.js";
import { home, marketHub, price, offer } from "./pages_core.js";
import { locations } from "./pages_locations.js";
import { strategy } from "./pages_strategy.js";
import { workspace } from "./pages_workspace.js";
import { report } from "./pages_report.js";
import { about } from "./pages_about.js";
import { modeFor } from "./modes.js";
import { h } from "./ui.js";
import { closeClientPresentation } from "./workspace_presentation.js";

const PAGES = { "": home, market: marketHub,
  search: (app,p) => workspace(app,p,{mode:"search"}),
  business: (app,p) => workspace(app,p,{mode:"business"}),
  price, offer, locations, strategy, workspace, report, about };
const app = document.getElementById("app");
let last = null;
// The hash is reserved for app routes. A standard #app skip link must not navigate home.
document.querySelector(".skip")?.addEventListener("click",e=>{
  e.preventDefault();app.focus({preventScroll:true});app.scrollIntoView({block:"start"});
});

function route() {
  const { page, params } = readHash();
  const fn = PAGES[page] || home;
  const p = { ...DEFAULT, ...params };
  if (page) writeParams(page, p); else syncNav(p);
  const sig = page; // re-render only when the page changes; pages update their own results
  document.querySelectorAll("[data-nav]").forEach((a) => { a.classList.toggle("active", a.dataset.nav === page); if (a.dataset.nav === page) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  const mode=modeFor(page);
  document.querySelectorAll("[data-mode-nav]").forEach(a=>a.classList.toggle("active",a.dataset.modeNav===mode));
  document.querySelectorAll("[data-mode-tools]").forEach(group=>{group.hidden=group.dataset.modeTools!==mode;});
  // On narrow screens the menu scrolls sideways; keep the current page's tab in view.
  const nav = document.querySelector(".nav"), current = nav?.querySelector(".active");
  if (current) nav.scrollLeft = current.offsetLeft - nav.offsetLeft - 24;
  if (sig === last && page !== "") return;
  last = sig;
  closeClientPresentation();
  app.replaceChildren();
  window.scrollTo(0, 0);
  fn(app, p);
  document.title = (page ? { market:"Market Intelligence",search:"Search Management",business:"Business Development",price: "Price a role", offer: "Check an offer", locations: "Compare locations", strategy: "Build a search strategy", workspace: "Consultant workspace", report: "Client report", about: "Methodology" }[page] + " · " : "") + "Engineering Market Intelligence";
}

init().then(() => { window.addEventListener("hashchange", () => { last = null; route(); }); route(); })
  .catch((e) => app.replaceChildren(h("div", { class: "wrap loading" }, "Could not load the market data. " + e.message)));
