# Week 02: Where is engineering hiring pressure highest?

**The question I get asked:** "Is it just us, or is it hard to hire engineers here?"

**Finding (Dec 2026 run):** On an exploratory **Engineering Labor Market Pressure Index**, the highest-pressure markets aren't the big tech hubs. They're mid-sized metros where engineers earn well above local workers, real pay is still growing, and overall hiring is strong: Albuquerque, Baton Rouge, Columbus (IN), Asheville and Corpus Christi lead 135 metros.

*How to read it:* the index combines engineering pay signals with a general (not engineering-specific) hiring signal, so it measures pressure, not a confirmed shortage. Exact ranks are less meaningful than broad tiers: under 1,000 alternative weightings, Albuquerque and Baton Rouge stay near the top while others swing widely, and rankings differ almost completely by discipline (see Robustness checks).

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

## Robustness checks
Run `python 02-tightest-metros/02b_robustness.py` after the main script. It responds to four reviewer objections. 121 metros have all three signals.

**1. Are the signals double-counting pay?** No. The three signals are only weakly correlated: pay premium vs pay momentum 0.09, pay premium vs hiring momentum 0.27, pay momentum vs hiring momentum −0.19 (Pearson). Each one measures something different.

**2. Do the rankings depend on equal weights?** Partly. Across 1,000 random weightings of the three signals, eight metros stay in the top 10 under at least half of them: Albuquerque, Baton Rouge, Asheville, Corpus Christi, Boise, Greensboro, Montgomery and Columbus (IN). Albuquerque and Baton Rouge are the most robust; they never fall below about 16th. Others swing widely: Columbus (IN), Huntsville and Anchorage can rank anywhere from top 3 to 70th or lower, depending on how much weight pay or hiring gets.

![Rank sensitivity](output/fig4_rank_sensitivity.png)

**3. Does one number hide different markets?** Yes, so each metro also gets a market type and a pressure tier (five equal groups, high to low):

| Market type | Rule (z-scores across metros) | Metros | High-tier examples |
|---|---|---|---|
| Broad pressure | All three signals above average | 21 | Albuquerque, Baton Rouge, Asheville |
| Pay-led | Pay signals above average, hiring below | 14 | Columbus (IN), Allentown, Beaumont |
| Hiring-led | Hiring above average, pay signals below | 23 | Anchorage, Huntsville, Reno |
| Low pressure | All three below average | 21 | n/a |
| Mixed | Anything else | 42 | Peoria, Sioux Falls, Mobile |

For hiring decisions, the type matters more than the rank. A hiring-led market means you're competing for attention; a pay-led market means you're competing on salary.

**4. Is engineering one labor market?** No. Ranked separately (metros with 500+ workers in the discipline), the top five differ almost completely:

| Discipline | Metros ranked | Top 5 |
|---|---|---|
| Civil | 103 | Boise, Toledo, Anchorage, Baton Rouge, Sioux Falls |
| Mechanical | 89 | Erie, Niles (MI), Baton Rouge, Augusta, Houston |
| Electrical | 65 | Albuquerque, Boise, Huntsville, Austin, Raleigh |

No metro is in the top 10 for all three disciplines. A combined ranking is a starting point; discipline rankings are what to use for a specific search.

Tables: `table_r1_signal_correlations.csv`, `table_r2_rank_sensitivity.csv`, `table_r3_market_types.csv`, `table_r4_rankings_by_discipline.csv`.

## Adding real openings counts (optional, recommended)
Free data has no engineering openings by metro. The first run creates `openings_template.csv` listing the 30 largest engineering metros. Fill it in with job-board result counts:

1. Search LinkedIn Jobs or Indeed for `"civil engineer"`, `"mechanical engineer"` and `"electrical engineer"` in each metro (same site, same day for every metro).
2. Enter the result counts plus the date and site in the template.
3. Re-run the script. It adds **openings per 100 employed engineers** to the table and draws `fig3_openings_per_engineer.png`.

Repeat monthly to track the trend.

## Run
```
python 02-tightest-metros/02_metro_tightness.py
python 02-tightest-metros/02b_robustness.py      # correlations, weight sensitivity, market types, discipline rankings
```
Requires `data/clean/oews_metro.csv` and `oews_national.csv` from week 01. Downloads Indeed metro postings (GitHub) and, if reachable, metro population from the Census ACS API.

## Caveats
- The Indeed metro index covers **all** job postings, not just engineering, so it measures local hiring climate.
- BLS redrew some metro boundaries in the May 2024 data, so growth for a few metros spans a boundary change.
- Two of the three signals are wage-based, but they are only weakly correlated (0.09); equal weights are tested against 1,000 alternatives below.
- Metros under 1,000 engineers are excluded because their OEWS estimates are noisy.
- Outputs: `output/table_metro_tightness.csv` (all metros, all measures), figures 1–3.
