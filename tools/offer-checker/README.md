# Engineering Offer Competitiveness Checker

**Try it: [engineering-offer-checker.streamlit.app](https://engineering-offer-checker.streamlit.app)**

**The question I get asked:** "Is our offer competitive?"

Pick an engineering role (or a job title), a metro, and a salary or pay band. The app estimates where that salary lands in the local pay distribution ("This offer is at the 31st percentile for civil engineers in Phoenix, AZ"), shows how far it is from the median, flags which requirements will slow the search, and ranks the metros where to source.

- **Job-title shortcuts:** common search titles (design/responsible engineer, test engineer, controls engineer, MEP engineer and others) pick the BLS occupations they usually fall under. BLS classifies jobs by duties, not titles, so many titles straddle two occupations.
- **Two-role comparison:** puts the same offer against a second occupation side by side, e.g. an aerospace design engineer measured against both aerospace and mechanical engineers. The gap between the two shows which employers a client is really competing with.
- **Pay bands:** enter a band (say \$105k–\$140k) instead of one number to see the percentile range it covers and the share of local workers the top of the band out-pays.
- **Hiring industry (optional):** adjusts local pay by how much the industry pays the role nationally, relative to all industries, using 17 curated 4-digit NAICS industries (A/E firms, MEP contractors, utilities, aerospace, semiconductors, medical devices and others). BLS publishes industry pay nationally only, so the adjustment is an estimate.
- **Search difficulty:** a 0–7 rule of thumb (Easier / Moderate / Hard) from the local talent pool, where the pay lands (weighted most), and the metro's engineering market pressure tier from [Week 02](../../02-tightest-metros). It can't see niche requirements (clearances, ITAR, specific software, licensure), which usually make a search harder.
- **Recent employer wage filings (H-1B):** employers that filed H-1B wage commitments for the role in the metro, with filings, median filed wage, range and typical title, plus the share of filings above the offer or band ([Week 04](../../04-competitor-pay)). Staffing and IT-services filers are hidden by default (name-based flag), with warnings for small samples and for one employer dominating. These are filings, not open jobs or hires, and only visa-sponsoring employers appear.
- **Requisition check:** enter years required, work arrangement, relocation, clearance, citizenship/ITAR, licensure and must-have skills. Transparent rules (no score) flag what is restrictive, a concern or worth watching, each with a suggested fix for the client conversation.
- **Where to source:** every metro with 500+ people in the role, sorted into Primary, Needs a strong pitch, Secondary and Low priority, from where the pay would rank there and how much talent the metro has (size and BLS location quotient).
- **Calculators:** the offer needed to move a candidate at an assumed raise, and contract hourly rate to annual salary (and back), each placed in the local pay distribution.
- **Copy-ready summary:** a short plain-text market check, with a link back to the exact view, to paste into a client email.
- **Seniority benchmark (optional, rule of thumb):** compares the offer with the pay band a competitive offer typically targets at that level, and says how much it would take to reach it.
- **Shareable links:** the page address updates with your inputs, so a specific check can be sent as a link.
- **Small-sample flag:** warns when few people hold the role in a metro and BLS estimates are less precise.

Covers 12 roles across 388 metros plus national: civil, mechanical, electrical, electronics, industrial, environmental and aerospace engineers; engineers (all other); architectural & engineering managers; civil engineering technologists; and architectural/civil and mechanical drafters.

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
```
These rewrite `oews_engineering_pay.csv`, `oews_industry_pay.csv` and `metro_pressure.csv`, the small files the app reads. The industry script downloads BLS's national industry file (`oesmYYin4.zip`) once.

## Deployment
Hosted free on Streamlit Community Cloud at https://engineering-offer-checker.streamlit.app. It redeploys automatically when `main` is pushed.
