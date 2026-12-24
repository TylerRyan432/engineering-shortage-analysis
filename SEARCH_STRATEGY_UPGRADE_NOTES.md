# Engineering Market Intelligence — Sprint 2 (Search Strategy)

## Scope and handoff
This builds on the first upgrade (commit b5e041c in the local review workspace, based on the public
`website` branch source revision e54a6330c64ce16631cc00e1e19625f76065b99a).
The live GitHub site and Streamlit app remain unchanged. No raw federal data or vendor dependencies were replaced.

The ZIP contains the full updated source, an **incremental patch** for Sprint 2, and a **cumulative patch** for
both sprints. Use only the patch appropriate to the source branch revision; do not apply both.

## New functionality
- A Search strategy page and homepage quick start, reachable from all existing market tools. Existing views, maps,
  offer comparisons, report generation and combined reports remain in place.
- Local job-description intake with optional occupation mapping (existing titles plus curated aliases and duty clues).
  Shows matching title/duty terms and up to five suggestions; no automatic role substitution.
- Required/preferred/review groupings for credential, software, worksite, experience and other text signals.
  Mixed or negated language is flagged for review. A user must verify that qualifications actually apply.
- Starter Boolean query based on selected occupation and up to four explicitly selected technical terms. Editable and copyable.
- Compensation decision card: distinguishes a realistic entered target, proposed range midpoint, single salary,
  or illustrative reference when no budget was provided. Flags target outside range. Reference is the midpoint of
  the selected experience percentile band, or median for any level; gaps are descriptive, not guarantees.
- Four sourcing scopes: market exploration, on-site/hybrid, relocation and remote. Local radius is between metro
  center points; local and relocation require a hiring metro. No invented candidate-availability estimate.
- Ranked, filterable metro screen with transparent ordering (markets meeting reference first by employment; below
  reference by smallest wage gap and then employment), top-three cards, review links and CSV.
- Employer lead search: explicit local/national scope, name/filed-title query, minimum filing count, optional staffing
  firms, limited-sample warnings and CSV. Never assumes a sponsor is hiring or directly competing.
- Save up to four tab-memory scenario snapshots and compare against the current search; CSV export includes basis,
  salary, reference, filters and aligned market counts.
- Client-ready discussion brief preview, copy and text download. Explicit handoff stages a compact sourcing section for
  the existing client PDF and print preview. It matches the exact role, requested area, title, industry, level, wage
  basis, source wording and pay range before appearing. The user can remove it. No raw JD enters the report.
- Clear private strategy workspace; preserves market context and proposed band intentionally. Combined reports that
  already contain a sourcing summary are independently saved in sessionStorage and can be removed/cleared there.
- Small fixes: employer data load failure distinguished from a real empty result; retries for failed JSON fetches;
  requested hiring metro remains visible when national wage fallback is used; employer filing scope uses requested
  metro rather than an unrelated national wage fallback. Stale results temporarily inert during recalculation.
- Local preview server and macOS launcher. The server binds only to 127.0.0.1 and does not publish anything.

## Verification
Run from repository root:
```
node --test site/tests/*.test.mjs
```
19 passing tests: 7 previous regression tests; curated mapping and ambiguity, explicit requirements, Boolean generation,
budget scenarios, locality constraints, transparent ordering, real-data plans across all 40 occupations, employer
filtering, market-link privacy, spreadsheet-safe CSV encoding, exact-context handoff, single/combined PDF generation
with sourcing section, national fallback identity and employer scope, and a non-browser DOM-contract interaction
test covering the real page handlers and report handoff. All JS files pass Node syntax checking.
DOM-contract tests exercise the implementation but are **not** a substitute for an actual browser or visual check.

## Run locally (no deployment)
Extract ZIP. On macOS, double-click `Open-local-preview.command` if permitted and Python 3 is installed, or run:
```
python3 site/preview.py
```
The local server prints the address, opens the default browser and remains running until stopped.
Inspect the new Search strategy page; enter a synthetic job description and pay range, not actual candidate details.

## Browser review (required before deployment)
The Chromium executable was unavailable in this development environment, so actual browser layout, native clipboard,
downloads, print pagination and mobile behavior remain unverified. A separate Playwright acceptance script is
included: `site/tests/browser-smoke.mjs`. It expects a local server and Playwright with Chromium installed in your
review workspace. It runs desktop and phone-sized checks. Run with:
```
python3 site/preview.py --port 8000 --no-open
# in a separate terminal, from repo root with Playwright installed
node site/tests/browser-smoke.mjs
```
Manual checks:
1. Open the homepage at ~390px and 1280px. Search strategy and pricing CTAs should both work.
2. Paste a synthetic aerospace JD; confirm it suggests applicable titles and displays evidence. Try ambiguous
   process engineer, civil vs environmental, no recognizable occupation, and mixed required/preferred terms.
3. For LA aerospace $105–140k, midpoint should be $122,500. Set expected salary $150k, verify outside-range
   warning and URL exclusion; clear target. Test no range, reversed range, single salary and explicit target.
4. National local/relocation scopes should ask for a hiring metro. Test on-site radius, remote/explore, reference
   adjustments, shortlist screen, expanded sortable markets table and CSV.
5. Filter employer leads, switch scope, confirm sample/absence wording, test CSV. Verify no fabricated openings.
6. Save scenarios, switch role/area/basis, compare them, export CSV, remove and clear. Check scenario labels and budgets.
7. Copy Boolean and discussion brief. Explicitly add sourcing plan to report. Test print, single PDF, combined PDF,
   remove strategy and change role/range/level/basis; stale strategy must not carry. Review PDF page breaks visually.
8. Clear private strategy workspace and verify text, targets, scenarios and staged strategy are gone. Combined
   reports with intentionally saved summaries must be removed separately. Confirm copied market-only link excludes range.
9. Test earlier Price, Offer, Compare locations and Client report flows, including back/forward navigation.

## Safe GitHub deployment
- Start a new review branch from the current `website` branch. If it already contains Sprint 1, use
  `website-upgrade-sprint2.patch`; if it is still the original revision, use `website-upgrade-combined.patch`.
- Run `git apply --check <appropriate patch>`. If it fails, review and merge against the newer source; do not
  overwrite or blindly force the patch. Apply, test, inspect diff, then commit and deploy through the existing
  GitHub Pages workflow (copy website source to gh-pages; exclude tests/build/local preview helpers as appropriate).
- Do not apply to `main` (old Streamlit) or overwrite production before testing. Keep prior commit for rollback.

## Remaining limits
May 2025 OEWS, existing ECI snapshot and aggregate FY2026 LCA data are unchanged; they were not refreshed or
independently revalidated in this sprint. The JD analyzer is a limited curated ruleset rather than O*NET or a
validated language model. It does not classify every title or identify every skill, and context can be ambiguous.
Market employment and occupation-wide wages cannot establish qualified candidates, relocation willingness,
hiring timelines or candidate acceptance. National industry premiums and experience bands remain assumptions.
No verified live job postings, applicant-level data, LCA-level filing status/date filters, CRM or external AI
integration have been added.
