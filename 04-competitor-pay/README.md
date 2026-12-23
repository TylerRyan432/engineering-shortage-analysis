# Week 04: Who else is hiring engineers, and at what pay?

**The question I get asked:** "Who are we competing with for this person, and what are they paying?"

**Data:** U.S. Department of Labor, Office of Foreign Labor Certification, Labor Condition Application (LCA) disclosure data: the public record of H-1B, H-1B1 and E-3 filings. Each certified filing names the employer, job title, occupation (SOC code), worksite and the wage the employer commits to pay. Worksites are placed in metro areas by ZIP code (Census ZIP-to-county file, then the 2023 CBSA delineation list), because DOL often leaves the county blank.

**Method:** keep certified, full-time filings in the 12 engineering occupations the [Offer Checker](../tools/offer-checker/) covers; convert hourly, weekly and monthly wages to annual; group employer name variants ("Tesla, Inc." and "TESLA INC"); flag staffing and IT-services filers by name (about 3% of engineering filings), so the app can exclude them; and summarize filings and offered pay by employer, occupation and metro.

**Finding (FY2026, 9,039 certified full-time engineering filings from about 3,100 employers):**
- **Visa-sponsoring employers commit above the BLS median.** The median committed wage is 14% above the BLS national median for mechanical engineers ($119k vs $104k), 16% for industrial, 9% for electrical and 6% for civil. BLS figures are for May 2025, so roughly 4–5 points of each gap is timing; the rest is a real premium, consistent with these employers being large, high-paying firms in high-cost metros.
- **The biggest filers are automakers and tech hardware**, not traditional engineering employers: Tesla, Apple, Cummins, Ford, GM and Rivian for mechanical; Apple, SEL, Tesla and Micron for electrical; Tesla dominates industrial (166 filings). Civil is led by Amazon's data center arm, AECOM, Caltrans, Arcadis, WSP and Jacobs.
- **Aerospace barely appears:** 66 filings nationally. Defense and ITAR-restricted employers rarely sponsor visas, so for aerospace searches the BLS figures in the Offer Checker remain the better benchmark.
- **Filings concentrate in a few metros:** San Jose alone has about 1,600, nearly as many as Detroit, Austin and San Francisco combined.

![Top employers](output/fig1_top_employers.png)

## Limits
- **Only visa-sponsoring employers appear.** Defense primes and ITAR-restricted employers rarely sponsor, so aerospace and defense pay is under-represented; A/E firms, semiconductors, automotive and utilities are better covered.
- **The filer can be a staffing firm** rather than the company where the engineer works.
- **The wage is a committed minimum** ("wage rate from"), excluding bonuses, equity and benefits. Employers must pay at least the prevailing wage, so filings tend to sit near or above the local market.
- **Filings are not hires.** One filing can cover a renewal or a transfer, and some never become a job.

## Run
From the repo root (downloads about 200 MB once; reading it takes several minutes):
```
python 04-competitor-pay/04_lca_competitors.py
```
Writes `tools/offer-checker/competitor_pay.csv` and `competitor_pay_dist.csv` (used by the app's "Who else is hiring" section), plus `output/top_employers_national.csv` and the chart.
