# Week 02: Where is engineering hiring pressure highest?

**The question I get asked:** "Is it just us, or is it hard to hire engineers here?"

**Finding (Dec 2026 run):** On an exploratory **Engineering Labor Market Pressure Index**, the highest-pressure markets aren't the big tech hubs. They're mid-sized metros where engineers earn well above local workers, real pay is still growing, and overall hiring is strong: Albuquerque, Baton Rouge, Columbus (IN), Asheville and Corpus Christi lead 135 metros.

*How to read it:* the index combines engineering pay signals with a general (not engineering-specific) hiring signal, so it measures pressure, not a confirmed shortage. Exact ranks are less meaningful than broad tiers; a sensitivity analysis and discipline-specific rankings are in progress.

![Tightness ranking](output/fig1_tightness_ranking.png)

## Method
For every metro with 1,000+ civil, mechanical, electrical and electronics engineers (BLS OEWS, May 2025):

| Signal | Measure | Why it signals tightness |
|---|---|---|
| Pay premium | (engineer median ÷ all-worker median locally) ÷ (same ratio nationally) | Employers pay engineers more than the local market requires. Dividing by local pay reduces, but does not fully remove, cost-of-living and workforce-mix differences. |
| Pay momentum | Real median engineer pay growth, 2019 to latest | Employers are bidding pay up |
| Hiring momentum | Indeed postings index for all jobs in the metro, last 13 weeks (Feb 2020 = 100) | The local economy is hiring hard |

Each signal is converted to a z-score across metros and averaged into a **pressure index** (0 = average metro). Pay figures are employment-weighted across the four disciplines.

![Concentration vs pay growth](output/fig2_concentration_vs_pay_growth.png)

## Adding real openings counts (optional, recommended)
Free data has no engineering openings by metro. The first run creates `openings_template.csv` listing the 30 largest engineering metros. Fill it in with job-board result counts:

1. Search LinkedIn Jobs or Indeed for `"civil engineer"`, `"mechanical engineer"` and `"electrical engineer"` in each metro (same site, same day for every metro).
2. Enter the result counts plus the date and site in the template.
3. Re-run the script. It adds **openings per 100 employed engineers** to the table and draws `fig3_openings_per_engineer.png`.

Repeat monthly to track the trend.

## Run
```
python 02-tightest-metros/02_metro_tightness.py
```
Requires `data/clean/oews_metro.csv` and `oews_national.csv` from week 01. Downloads Indeed metro postings (GitHub) and, if reachable, metro population from the Census ACS API.

## Caveats
- The Indeed metro index covers **all** job postings, not just engineering, so it measures local hiring climate.
- BLS redrew some metro boundaries in the May 2024 data, so growth for a few metros spans a boundary change.
- Two of the three signals are wage-based, and equal weights are a starting assumption; both are being tested.
- Metros under 1,000 engineers are excluded because their OEWS estimates are noisy.
- Outputs: `output/table_metro_tightness.csv` (all metros, all measures), figures 1–3.
