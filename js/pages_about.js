import { D, growthPct } from "./data.js";
import { qualityPanel } from "./data_quality.js";
import { h, table } from "./ui.js";

export function about(app) {
  const m = D.meta;
  const fam = (f) => m.occupations.filter((o) => o.family === f);
  app.append(h("section", { class: "page-head" }, h("div", { class: "wrap" }, h("h1", {}, "Methodology and sources"),
    h("p", {}, "Market benchmarks use public federal data; project records and economic scenarios use consultant-entered assumptions. Here is what each source is, how it is used, and what it cannot tell you."))),
    h("section", { class: "wrap results" },
      h("div", { class: "card" }, h("h3", {}, "Sources"), table(["Source", "Used for", "Vintage"], [
        ["BLS Occupational Employment and Wage Statistics (OEWS)", "Pay percentiles (10th–90th), employment and concentration by occupation and metro; national pay by industry (4-digit NAICS)", `May ${m.year}`],
        ["BLS Employment Cost Index (ECI)", "Aging survey pay to today", m.eci ? `12 months to ${m.eci.period}: ${m.eci.annual_pct}%` : "—"],
        ["U.S. Department of Labor, LCA disclosure data", "Wages employers filed for visa workers, by employer, occupation and metro", m.lca_period],
        ["U.S. Census Bureau Gazetteer (CBSA)", "Metro locations and distances", "2023 metro definitions"],
        ["BEA Regional Price Parities", "Metro price levels and buying-power comparisons", String(m.rpp_year)]])),
      qualityPanel(),
      h("div", { class: "card" }, h("h3", {}, "How the numbers are built"), h("ul", { class: "list-clean" },
        h("li", {}, "Percentiles between the published points (10th, 25th, median, 75th, 90th) are estimated by log-linear interpolation."),
        h("li", {}, `Pay is aged from May ${m.year} to today using ${growthPct()}% annual wage growth (ECI). It is a modeled estimate, not a measured figure.`),
        h("li", {}, "Industry adjustments apply the national pay difference for the occupation in that industry to local pay. A modeled assumption: local industry differences can be larger or smaller."),
        h("li", {}, "Experience levels are rules of thumb: entry ≈ 10th–25th percentile, intermediate 25th–50th, senior 50th–75th, lead 75th–90th."),
        h("li", {}, "Positioning labels: below the 25th percentile is a substantial concern, 25th–40th a potential constraint, 40th–60th near market, 60th–75th above market, above 75th strong."),
        h("li", {}, "Sourcing priority: Primary when pay ranks at the 40th percentile or higher there and the pool is deep (5,000+ people, or 500+ at 1.2× the national concentration)."),
        h("li", {}, "Search strategy orders metros meeting the selected reference first by reported employment; below-reference markets are ordered by the smallest wage gap, then employment. The reference is the midpoint of the assumed experience band, or the median for any level. On-site radius is center-to-center distance. These are screening rules, not validated recruiting outcomes."),
        h("li", {}, "The consultant workspace stores user-entered inputs and aggregate recruiting observations separately from public data. Historical comparisons pool exact comparable, closed, deduplication-confirmed cohorts; they are descriptive, not a validated prediction. Total-rewards and contract economics are arithmetic on stated assumptions, not quotes, tax calculations or legal/payroll guidance."),
        h("li", {}, "Job description intake uses local curated title and duty terms plus existing occupation mappings, not an external AI model, measured skill frequency or O*NET classification. Required and preferred labels are text clues requiring review."),
        h("li", {}, "Visa wage filings are certified, full-time filings matched to metros by worksite ZIP code. Staffing and IT-services firms are flagged by name."))),
      h("div", { class: "card" }, h("h3", {}, "Limits"), h("ul", { class: "list-clean" },
        h("li", {}, "BLS pay covers base wages and some incentive pay across all experience levels. It excludes annual performance bonuses, equity, overtime and benefits."),
        h("li", {}, "BLS classifies jobs by duties, not titles. Job-title shortcuts map to the closest occupation and suggest one to compare."),
        h("li", {}, "Small metros may have no published figures for an occupation; the site then falls back to national pay and says so."),
        h("li", {}, "Visa filings are wage commitments, not job postings or hires, and they skew toward employers that sponsor visas. Aerospace and defense employers that need U.S. citizens rarely appear."),
        h("li", {}, "Nothing here predicts how long a search will take or whether an offer will be accepted."))),
      h("div", { class: "card" }, h("h3", {}, "Coverage"), table(["Family", "Occupations"],
        m.families.map((f) => [f, fam(f).map((o) => o.name).join(", ")])))));
}
