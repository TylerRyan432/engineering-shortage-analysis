# Is There Really an Engineering Shortage?
**Evidence from wages, job postings, and graduates, 2015–2025**

*Tyler Lieberman, MS Economics (George Mason University)*

## Summary
Employers say they can't find engineers. If that were a true shortage, basic economics predicts
rising real wages. This project tests that for civil, mechanical, and electrical engineers using
public data from BLS, Indeed Hiring Lab, and NCES.

**The data show the opposite of what a shortage predicts:**

| | Job postings vs. Feb 2020 (Dec 2026) | Real median wage, 2015→2025 | Bachelor's degrees, 2020 peak→2024 |
|---|---|---|---|
| Civil engineers | +59% (rank #6 of 47 sectors) | −9.3% | −10% |
| Mechanical engineers | +78% (rank #3) | −7.9% | −12% |
| Electrical engineers | +63% (rank #5) | −4.1% | −16% |
| All workers / all jobs | +7% | +4.2% | −4% |

1. **Demand surged.** Engineering postings rose faster than in almost any other occupational sector.
2. **New supply shrank.** Engineering bachelor's degrees fell from their 2020 peak, faster than degrees overall.
3. **Real pay fell anyway, across the whole pay scale.** Wages at the 25th, 50th, and 75th
   percentiles fell by similar amounts, so retirements (a composition shift) don't explain the decline.

Rising demand plus shrinking supply plus falling real wages is a puzzle. Candidate explanations,
to be tested next: salary bands and project budgets that adjust slowly to inflation; postings that
overstate true openings (evergreen and duplicate listings); and narrow requirements (licensure,
years of experience) at fixed pay, i.e. a mismatch rather than a general shortage.

## Charts
| | |
|---|---|
| ![](output/fig1_national_real_wage_index.png) | ![](output/fig5_postings_trend.png) |
| ![](output/fig4_wage_distribution.png) | ![](output/fig8_graduates_trend.png) |

Postings vs. wages: ![](output/fig7_postings_vs_wages.png)

## Reproduce
Requires Python 3.9+.
```
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
echo "you@example.com" > contact_email.txt   # BLS requires a contact email (file is git-ignored)
python 01_pull_oews.py        # BLS OEWS wages & employment, real (CPI-U) dollars
python 02_wage_distribution.py  # wage changes by percentile
python 03_postings.py         # Indeed Hiring Lab job postings vs. wages
python 04_graduates.py        # NCES IPEDS degree completions & pipeline ratio
```
Raw downloads go to `data/raw/` (not tracked in git). Tidy data go to `data/clean/`, and charts and tables to `output/`.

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
