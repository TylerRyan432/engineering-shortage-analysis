import { init } from "./data.js";
import { readHash, DEFAULT } from "./model.js";
import { home, price, offer } from "./pages_core.js";
import { locations } from "./pages_locations.js";
import { report } from "./pages_report.js";
import { about } from "./pages_about.js";
import { h } from "./ui.js";

const PAGES = { "": home, price, offer, locations, report, about };
const app = document.getElementById("app");
let last = null;

function route() {
  const { page, params } = readHash();
  const fn = PAGES[page] || home;
  const p = { ...DEFAULT, ...params };
  const sig = page; // re-render only when the page changes; pages update their own results
  document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === page));
  if (sig === last && page !== "") return;
  last = sig;
  app.replaceChildren();
  window.scrollTo(0, 0);
  fn(app, p);
  document.title = (page ? { price: "Price a role", offer: "Check an offer", locations: "Compare locations", report: "Client report", about: "Methodology" }[page] + " · " : "") + "Engineering Market Intelligence";
}

init().then(() => { window.addEventListener("hashchange", () => { last = null; route(); }); route(); })
  .catch((e) => app.replaceChildren(h("div", { class: "wrap loading" }, "Could not load the market data. " + e.message)));
