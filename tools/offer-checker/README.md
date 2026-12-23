# Engineering Market Intelligence (Offer Checker)

**The questions I get asked:** "Is our offer competitive? What will slow this search? Where should we look?"

**Try it: [engineering-offer-checker.streamlit.app](https://engineering-offer-checker.streamlit.app)**

A decision-support tool for engineering searches, built on public data. Set up the search once in the sidebar (job title or BLS occupation, hiring metro, salary or pay band, expected hiring salary, seniority, and optional requisition details), and every tab works from the same setup:

| Tab | What it answers |
|---|---|
| **Overview** | Key numbers (proposed pay, expected hiring salary, published and adjusted market median, percentile, employment), the pay distribution chart, a written consultant interpretation, a two-occupation comparison and a copy-ready client summary |
| **Requisition** | Rule-based flags (significant constraint, potential constraint, insufficient information), each with why it matters, the evidence, the assumption and an adjustment to consider; plus indicative market conditions |
| **Talent markets** | Local hiring (with a commuting radius showing nearby metros and their combined talent), national relocation and remote hiring. Metros are ranked Primary, Needs a strong pitch, Secondary or Low priority by pay position and talent depth, shown on a U.S. map and a sortable table with workforce size and BLS location quotient side by side, distance from the hiring location (Census Gazetteer), BEA price level, and each metro's typical pay restated at the hiring metro's prices. Warnings appear when the client's work or relocation policy rules a mode out |
| **Employers** | DOL H-1B wage filings by employer for the role and metro, with staffing-firm filter, title filter, minimum filings, sample-size and concentration warnings, and CSV download |
| **Scenarios** | Save a baseline and up to three alternatives (pay, expected salary, location, work arrangement, relocation, experience, requirements); compare side by side with change-vs-baseline rows; rename, duplicate, delete, make baseline, or load any scenario back into the setup; pick which go into the detailed PDF. Plus a compensation sensitivity table (+$5k to +$20k) |
| **Tools** | Candidate raise calculator (uses compensation expectations where pay-history questions are barred), offer package comparison (base, target bonus, signing, relocation), contract rate to annual salary with an internal-only bill-rate and margin section that never appears in client views or reports, relocation pay comparison, and a Boolean search builder from occupation title synonyms and the requisition's skills |
| **Client briefing** (view switch at the top of the sidebar) | A clean, presentation-ready page for screen-sharing with a hiring manager: key numbers, chart, what the data shows, principal constraints, recommended actions, where to source (respecting the work and relocation policy), employer filings and sources. No analysis controls |
| **Exports** | PDF market assessment (one to two pages: key numbers, pay chart, findings, constraints, actions, sourcing, filings, sources and qualifications), key-metrics CSV, table CSVs, copy-ready summary and shareable link |
| **Methodology** | Sources and vintages, evidence labels, calculation methods and industry pay table |

Covers 12 engineering and related occupations across 388 metros plus national: civil, mechanical, electrical, electronics, industrial, environmental and aerospace engineers; engineers (all other); architectural & engineering managers; civil engineering technologists; and architectural/civil and mechanical drafters.

**Assessed figure.** Assessments use the expected hiring salary when one is given. For a pay band without one, the band midpoint is used and labeled illustrative; it is never presented as the client's target. The band minimum and maximum are always shown, and an expected salary outside the band is flagged.

**Market positioning** labels (substantial compensation concern below the 25th percentile, potential constraint to the 40th, near market to the 60th, above market to the 75th, strong relative positioning beyond) are interpretive heuristics, adjustable under Advanced settings. The interpretation also says when turning wage aging off would change the label.

**Saved searches.** Recent searches are kept for the session. The full setup, including requisition details, can be saved as a file with the analysis date, data vintage, assumptions and findings; reopening it restores the setup and shows the original findings next to a recalculation with current data, so an old assessment is never silently changed.

Shared links reproduce the non-confidential settings (occupation, metro, pay, expected salary, seniority, comparison, industry). Requisition details are never written into the link.

## Evidence labels
Every result says what kind of number it is: **published** (BLS figures as released), **calculated** (percentiles interpolated from published ones), **modeled** (aging to today, industry adjustment) or **rule of thumb** (seniority bands, search difficulty). The published BLS median is always shown next to the adjusted one.

## How it works
- **Data:** BLS Occupational Employment and Wage Statistics (OEWS), May 2025. BLS publishes annual pay at the 10th, 25th, 50th, 75th and 90th percentiles for each occupation and metro.
- **Percentile estimate:** interpolated between those five points on a log scale. Offers outside the 10th–90th range are reported as "below the 10th" or "above the 90th," because BLS publishes nothing beyond them.
- **Seniority bands (rule of thumb, not BLS data; BLS does not publish pay by experience):** entry 10th–25th, intermediate 25th–50th, senior 50th–75th, lead/principal 75th–90th percentile.
- **Industry adjustment:** the local distribution is scaled by the industry's national median for the role divided by the all-industry national median (from BLS's national industry-specific estimates). This assumes the industry gap is similar in every metro. Industry cells with fewer than 200 workers are left out.
- **Aging to today:** BLS figures are for May of the survey year. A slider scales them forward at an assumed annual wage growth rate (default 3.5%; set it to 0 to use published figures).

## Limits
- **What counts as pay.** OEWS wages include base pay plus incentive pay such as production bonuses and commissions, and exclude overtime, nonproduction bonuses (such as year-end or signing bonuses), equity and employer-paid benefits.
- **All experience levels pooled.** A 25th-percentile offer may be fine for an entry-level hire and weak for a senior one.
- **Not a compensation study.** Licensure (PE), clearances, specialty and industry can move pay well outside these ranges.

## Code
- `pay_math.py` holds the percentile math as plain functions; `app.py` is the Streamlit interface.
- `test_pay_math.py` checks that published percentiles map exactly, that estimates are monotonic and invert cleanly, that nothing is invented outside the 10th–90th range, and that top-coded data are handled. Run `pytest tools/offer-checker` (`pip install pytest`).

## Run locally
From the repo root:
```
pip install -r tools/offer-checker/requirements.txt
streamlit run tools/offer-checker/app.py
```

## Update the data
After a new BLS release, run `01-engineering-shortage/01_pull_oews.py`, then:
```
python tools/offer-checker/prepare_data.py
python tools/offer-checker/prepare_industry.py
python tools/offer-checker/prepare_pressure.py   # after re-running 02-tightest-metros/02b_robustness.py
python 04-competitor-pay/04_lca_competitors.py   # yearly, after DOL posts the fiscal-year Q4 file
python tools/offer-checker/prepare_geo.py        # metro locations (Census) and price parities (BEA), yearly
```
These rewrite `oews_engineering_pay.csv`, `oews_industry_pay.csv` and `metro_pressure.csv`, the small files the app reads. The industry script downloads BLS's national industry file (`oesmYYin4.zip`) once.

## Deployment
Hosted free on Streamlit Community Cloud at https://engineering-offer-checker.streamlit.app. It redeploys automatically when `main` is pushed.

### Client report

Under **Client report** in the Overview tab: a decision brief for the hiring manager and HR, as a PDF for one role
or a combined report for several roles. It covers the bottom line, pay options (current range, recommended range,
approved exception and market reference points, each with what its ceiling typically reaches), competing employers
from visa wage filings (you pick which to show), talent supply, selling points, requirements to weigh and decisions
needed. Enter the client's title, bonus, exception maximum, recommended range, selling points, requirements and
decisions under **Client report details** in the sidebar. These stay in the browser session: they are not saved,
put in shared links or committed anywhere.
