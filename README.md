# Engineering Market Intelligence (website)

A static website (no server) for pricing engineering, technician and construction roles from public federal data.
Pages: Price a role, Check an offer, Compare locations, Search strategy, Consultant workspace, Client report (PDF in the browser), Methodology.

- `index.html`, `css/`, `js/`: the site. Plain JavaScript modules, no build step.
- `js/math.js`: the pay math, ported from `tools/offer-checker/pay_math.py` and checked to give identical results.
- `data/`: JSON built from BLS OEWS (May), DOL LCA disclosure data, Census Gazetteer and BEA RPP.
- `vendor/`: d3, topojson-client, us-atlas state outlines and jsPDF, with their licenses. Nothing loads from other sites.
- `build/build_data.py`: rebuilds `data/` from the raw files in `data/raw` (run from the repo root, yearly after BLS publishes in spring).

Client report text fields and combined report selections stay in that browser tab (sessionStorage).
Candidate offer, current salary, expectation, target bonus and report-specific pay exceptions are kept in tab
memory, not links, and clear on reload. Legacy offer links are scrubbed when opened. Proposed base-pay
ranges remain in market URLs for backward compatibility; use **Copy market link** to omit them.
Always review exports before sharing. No new external services or data downloads were introduced.

Search strategy keeps raw job descriptions, extracted terms, expected hiring salary and saved comparisons in
tab memory only. It uses curated local title and duty matching, not an external AI service. An explicit
strategy-to-report handoff includes the selected target and up to three sourcing markets only if the
report's market context and wage basis match exactly. A reviewed combined report saved in sessionStorage
can retain that included summary. Clear the private strategy workspace to discard intake, targets, snapshots
and staged handoffs; remove combined reports separately.

Consultant workspace adds private search projects, hiring intake, aggregate recruiting funnel cohorts,
historical calibration, total-rewards comparisons, direct/contract cost modeling and employer research leads.
By default the workspace is tab-memory only. Explicit opt-in localStorage persists projects on the same
browser and origin; it is not encrypted, authenticated, or synchronized. Export and import versioned JSON
backups. Project details and internal rates are excluded from navigation URLs; review all exports before sharing.
See CONSULTANT_WORKSPACE_UPGRADE_NOTES.md for calculations, privacy, testing and deployment.

Regression tests: from the repository root, run `node --test site/tests/*.test.mjs` (Node 22+).
The tests cover actual data, normalization, privacy, reports, and PDF generation. See `WEBSITE_UPGRADE_NOTES.md`
for the first upgrade and `SEARCH_STRATEGY_UPGRADE_NOTES.md` for the second upgrade and review checklist.

Hosted with GitHub Pages from the `gh-pages` branch (a copy of this folder without `build/`).
Preview locally: run `python3 site/preview.py` (starts a loopback-only web server and opens the default browser).
On macOS, the root `Open-local-preview.command` launches the same preview if Python 3 is installed.
Optional real-browser review: run `python3 site/preview.py --port 8000 --no-open`, then run
`node site/tests/browser-smoke.mjs` in a review workspace with Playwright and its Chromium browser installed.
This separate browser script has not been executed in the current development environment.

Also run node site/tests/workspace-browser-smoke.mjs for the new consultant-workspace browser acceptance check.

Sprint 4 adds Executive brief (branded PDF/HTML), Performance & goals (observed cohorts),
Business development (cross-project follow-up queue and calendar export), encrypted backup
and optional authenticated cross-device sync, plus Methodology data-quality coverage,
freshness review and checksum verification. See CLIENT_INTELLIGENCE_UPGRADE_NOTES.md.
The sync service is optional and needs separately approved infrastructure; the static
website works without it. The federal refresh workflow stages public-data artifacts
for review, not publication. Run node site/tests/sprint4-browser-smoke.mjs in an
environment with Playwright Chromium for the new browser acceptance check.

Sprint 8 corrects real entry-point routing for the three modes, carries home selections to mode cards,
adds a grouped tool sidebar and private portfolio priorities, and provides report-only presentation
using native browser dialogs. See `USABILITY_UPGRADE_NOTES.md`; run the new
`node site/tests/sprint8-browser-smoke.mjs` along with the older acceptance scripts before release.

Sprint 9 adds benchmark-to-project, intake-to-decision and salary-comparison-to-packet handoffs,
and exact action/account/signal shortcuts. See `CONSULTANT_WORKFLOW_REVIEW.md` for the
synthetic acceptance scenarios and `node site/tests/sprint9-browser-journeys.mjs` for
the actual browser checks to run before deployment.
