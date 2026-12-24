# Engineering Market Intelligence — consultant workflow upgrade

## Handoff
Based on the public repository's `website` branch at `e54a6330c64ce16631cc00e1e19625f76065b99a`.
This is a separate source update, not a live deployment. The original GitHub Pages app and Streamlit branch have not been modified.
The supplied patch is relative to that exact source revision; review it against any newer changes before applying.

## What changed
- Corrected "Any level" to show 25th–75th percentile across all levels rather than the senior-level band.
- Retained market context across navigation and added copyable market links, a link with proposed band, and duplicate market search. No candidate-specific fields, private expected hiring salary, report exception or client details in URLs. Legacy offer links import and scrub private values.
- Added unaged, ECI modeled and manual wage growth modes. Retains an explicit zero rate; labels model estimates vs published figures, and national/industry fallback assumptions.
- Proposed-range verdict identifies midpoint or explicit expected hiring salary, with the endpoint percentile coverage shown separately; no candidate availability or acceptance prediction. Ceiling options round upward to reach the stated percentile.
- Improved missing, tied, invalid, and out-of-range percentile handling; warning for limited visa filing samples. Employer examples are not assumed competitors, postings or hires; report employer picks start unselected.
- National relocation view is exploration until a destination is selected. Commuting requires a metro. Choose origin and destination explicitly in the relocation calculator. Shortlist up to three metros via map or table, compare them and download CSV.
- Client report: employment type and unspecified work arrangement, contract-rate warning, copy-ready summary, print-only report, existing PDF and combined PDFs retained. Language distinguishes wages, employment and availability.
- Keyboard sorting and aria-checked/current changes, focus indicators, clearer privacy language.

## Verification
`node --test site/tests/math.test.mjs`: seven tests passing. Covers actual data for all 40 occupations nationally and in a local metro, percentile mapping, ties and missing values, upward-rounded ceilings, validation and share URL exclusion, published-wage mode, and both single and combined PDF generation.
All website JS files pass `node --check`; patch passes `git diff --check`.
Browser testing was attempted but browser executable and loopback access were unavailable. Actual mobile rendering, map interactions, print pagination, clipboard, browser history and client report preview need manual browser checks before deploying. PDF test verifies generation and header, not visual pagination.

## Known remaining limits / next improvements
- Data snapshot unchanged (May 2025 OEWS, latest ECI included in the prior branch, FY2026 LCA aggregate data). No claim that we refreshed the actual federal datasets.
- Experience levels still percentile-based heuristics, not observed wages by years of experience. Industry adjustment applies a nationwide premium to local wages. Employment and visa filings are not candidate counts or live hiring data.
- No LCA filing-level records or independently verified job postings have been introduced; date/status/wage-level filter accuracy would require changing the data pipeline and obtaining the original fields. Do not fabricate them.
- The shortlist is view-session state, with CSV export rather than persistent storage. No backend, accounts, or third-party dependencies were added.
- Proposed range remains in URLs by design for backward compatibility. Copy market link omits the range. Textual client report notes and combined reports use sessionStorage. Candidate details and report-specific inputs use ephemeral tab memory. Review PDF/export before sharing.

## Claude review and safe deployment
1. Work on a new branch off the current `website` branch. Do not apply this to `main` or overwrite `gh-pages` directly.
2. Use `git apply --check website-upgrade.patch`; if it fails because the branch advanced, review and merge changes rather than overwriting. Then `git apply website-upgrade.patch`. Alternatively use the complete site source in this ZIP for comparison.
3. Run `node --test site/tests/math.test.mjs`. Serve `site/` locally with `python3 -m http.server 8000` after changing into that directory.
4. Test each view at desktop and mobile widths, role/area changes, navigation and back/forward. Mechanical any-level headline should show middle-half; LA aerospace $105–140k band should label midpoint $122.5k; entering a private expected salary should update verdict without URL disclosure. Offer links with legacy private fields should clean immediately and retain input in the open tab. Test ECI/unaged/manual zero, national fallback, shortlist map/table/CSV, keyboard, clipboard, client notes, single/combined PDF, print preview and direct-hire/contract labels.
5. Compare export content with preview. Confirm exact source dates and all methodological caveats. Check that no private candidate inputs appear in copied market links. Do not use a client name in test data.
6. Commit and merge only after reviewer approval, preserving existing features. Deploy the reviewed site using existing GitHub Pages workflow (copy `site/` to `gh-pages` as appropriate, excluding build/tests). Keep original deploy commit for rollback.

Recommended second sprint once the first is reviewed: data-pipeline audit and filing-level provenance, actual hiring feedback calibration, optional JD-to-occupation review, saved scenario comparisons and client-ready evidence/source details.
