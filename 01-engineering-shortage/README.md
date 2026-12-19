# Week 01: Is there really an engineering shortage?
**Evidence from wages, job postings, and graduates, 2015–2025**

*Tyler Lieberman, MS Economics (George Mason University)*

## Summary
Employers say they can't find engineers. In a simple competitive market, a shortage should push real wages up. This project checks that prediction for civil, mechanical and electrical engineers using public data from BLS, Indeed Hiring Lab and NCES.

| | Job postings vs. Feb 2020 (Dec 2026) | Real median wage, 2015→2025 | Bachelor's degrees, 2020 peak→2024 |
|---|---|---|---|
| Civil engineers | +59% (rank #6 of 47 sectors) | −9.3% | −10% |
| Mechanical engineers | +78% (rank #3) | −7.9% | −12% |
| Electrical engineers | +63% (rank #5) | −4.1% | −16% |
| Comparable professions (avg of 5) | n/a | −5.9% | n/a |
| All workers / all jobs | +7% | +4.2% | −4% |

1. **Advertised demand surged.** Engineering postings rose faster than in almost any other occupational sector, and for civil engineers actual employment rose too (+22%, 2020 to 2025).
2. **The domestic new-graduate pipeline weakened.** Engineering bachelor's degrees fell from their 2020 peak, faster than degrees overall. Degrees are one source of supply, not the whole workforce.
3. **Real pay fell in 2019–22, then partly recovered.** Almost all of the decline came during the 2021–22 inflation spike, across the whole pay scale. Professions with similar education (accountants, architects, financial analysts, chemists, management analysts) lost about as much, so the decline is a broad squeeze on salaried professional pay, not something unique to engineering. Since 2022, engineering pay has recovered faster than those professions (+4.0% vs +1.0% real).

**Conclusion.** The evidence does not show a general absence of engineers. It shows rising demand meeting pay that adjusts slowly: salaries fell behind inflation in 2021–22, and the shortfall employers report looks largely like a shortage *at prevailing pay*. That reading is consistent with localized shortages, skill and licensure mismatches (see week 03) and the recent catch-up in engineering pay. Compensation rigidity, the gap between advertised and realized demand, and differences by discipline and metro are the open questions this series investigates next.

## Robustness checks
Responses to reviewer objections are in [`robustness/`](robustness/README.md): wage changes by period, comparison with similar professions, and postings vs. actual employment.

## Charts
| | |
|---|---|
| ![](output/fig1_national_real_wage_index.png) | ![](output/fig5_postings_trend.png) |
| ![](output/fig4_wage_distribution.png) | ![](output/fig8_graduates_trend.png) |

Postings vs. wages: ![](output/fig7_postings_vs_wages.png)

## Reproduce
From the repo root, after the setup in the [main README](../README.md):
```
python 01-engineering-shortage/01_pull_oews.py        # BLS OEWS wages & employment, real (CPI-U) dollars
python 01-engineering-shortage/02_wage_distribution.py  # wage changes by percentile
python 01-engineering-shortage/03_postings.py         # Indeed Hiring Lab job postings vs. wages
python 01-engineering-shortage/04_graduates.py        # NCES IPEDS degree completions & pipeline ratio
```
Shared data goes to `data/` at the repo root; this week's charts and tables go to `output/` in this folder.

## Data
- **BLS Occupational Employment and Wage Statistics (OEWS)**, May 2015–2025. Occupation codes 17-2051, 17-2141, 17-2071, 17-2072.
- **Indeed Hiring Lab Job Postings Index**, CC BY 4.0. Seasonally adjusted, Feb 1, 2020 = 100.
- **NCES IPEDS Completions**, CIP families 14.08 (civil), 14.19 (mechanical), 14.10 (electrical); first majors only.
- **CPI-U** (FRED, CPIAUCNS), May values.

## Caveats
- BLS cautions that OEWS is not designed for time-series comparisons. Each estimate pools three
  years of survey data, so treat changes as multi-year trends.
- Metro definitions changed in the May 2024 OEWS data.
- Indeed's index measures change relative to each sector's own February 2020 level, not the number of openings.
- The jump in the "All occupations" median in 2020–21 partly reflects low-wage job losses (a composition effect).
