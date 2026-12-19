# Week 01 robustness checks

Three checks in response to peer-review objections to the week 01 finding. Two of them changed the interpretation, and the main README has been revised to match.

## R1. Timing: when did engineering pay fall?
**Objection:** The wage, postings and graduate measures cover different periods, so falling pay may have come before the demand surge.

**Result:** Engineering pay fell slightly in 2015–19 (−1.3% real, average of four disciplines), fell sharply in 2019–22 (−8.1%), and then rose in 2022–25 (+4.0%). The large decline coincides with the 2021–22 inflation spike, when postings were also surging. Pay began recovering once inflation eased.

![Wage change by period](output/fig_r1_r2_wage_change_by_period.png)

## R2. Benchmark: are engineers different from similar professions?
**Objection:** "All occupations" is the wrong comparison for a degree-required profession.

**Result:** This changes the story. Five professions with similar education requirements lost about as much real pay from 2015 to 2025 (−5.9% average) as the four engineering occupations (−5.8%). The decline is a broad squeeze on salaried professional pay, not a signal specific to engineering. The difference shows up after 2022: engineering pay recovered faster (+4.0% vs +1.0%), which fits rising demand for engineers.

| Occupation | 2015–19 | 2019–22 | 2022–25 | 2015–25 real | 2015–25 nominal |
|---|---|---|---|---|---|
| Civil engineers | −1.7% | −9.5% | +1.9% | −9.3% | +22.6% |
| Mechanical engineers | −1.8% | −4.6% | −1.7% | −7.9% | +24.5% |
| Electrical engineers | −1.6% | −8.1% | +6.2% | −4.1% | +29.7% |
| Electronics engineers | −0.2% | −10.2% | +9.5% | −2.0% | +32.5% |
| Accountants & auditors | −1.1% | −4.5% | −2.5% | −7.9% | +24.5% |
| Management analysts | −2.6% | −2.1% | −2.8% | −7.3% | +25.3% |
| Chemists | +1.2% | −9.0% | +2.8% | −5.3% | +28.0% |
| Financial analysts | n/a | n/a | −1.7% | −5.4% | +27.9% |
| Architects | −1.5% | −10.1% | +9.0% | −3.5% | +30.5% |
| All occupations | +2.1% | +1.9% | +0.1% | +4.2% | +40.8% |

*Financial analysts lack a 2019 value because of a BLS occupation-code transition that year.* The "All occupations" median rose partly because low-wage pay grew fastest in 2021–22 and partly because of compositional shifts during the pandemic.

## R3. Are postings real demand?
**Objection:** Job postings can overstate openings (duplicates, evergreen ads).

**Result:** It depends on the discipline. Civil engineering employment grew 22% from May 2020 to May 2025 (300,850 to 367,840) alongside a 55% rise in postings, so civil demand was real. Mechanical employment barely moved (+1%) while postings rose 18%, which fits either hard-to-fill roles or postings that overstate openings. Electrical sits in between (+7% employment, +18% postings).

![Postings vs employment](output/fig_r3_postings_vs_employment.png)

## Still open
- **Composition:** OEWS percentiles are not fixed groups of workers. A wage regression on Census ACS microdata controlling for age, education, state and industry is planned as a later week.
- **OEWS limits:** BLS cautions against year-to-year OEWS comparisons; read these as multi-year changes.

## Run
```
python 01-engineering-shortage/robustness/robustness_checks.py
```
Uses the BLS files downloaded by `01_pull_oews.py` and the Indeed file cached by `03_postings.py`.
