# Week 03: The PE license bottleneck

**The question I get asked:** "Why can't we find a PE?"

**Finding:** About **10,900** engineers passed a civil Professional Engineer (PE) exam in NCEES's 2024–25 fiscal year: 8,466 on their first attempt and 2,430 on a retake. BLS projects **23,600** civil engineering openings a year through 2034. That's **0.46 newly licensed civil engineers per projected opening**, and most of them are already employed. New licenses are also barely growing: first-time civil PE passers rose 5.6% from FY 2016–17 (8,015) to FY 2024–25 (8,466). Over roughly the same years, civil engineering job postings rose about 60% (see week 01).

![PE pipeline vs openings](output/fig1_pe_pipeline_vs_openings.png)

## Why this matters for hiring
- **A licensed engineer is a stock, not a flow.** Each year adds only about 10,900 new civil PEs, nearly all of them employed engineers earning the license where they already work. A role that requires a PE is competing for engineers who already have jobs.
- **The license takes four or more years of experience.** The PE exam is designed for engineers with at least four years of post-college experience, so today's PE pool reflects graduating classes from about 2020 and earlier. Civil bachelor's degrees peaked in 2020 (15,118) and were down to 13,599 by 2024 (week 01), which points to a thinner PE pipeline in the late 2020s.
- **Specialties differ.** Water resources and environmental produces the most new PEs; geotechnical produces the fewest.

![New PEs by specialty](output/fig2_new_pes_by_specialty.png)

## Data
| Measure | Source |
|---|---|
| PE and FE Civil exam volumes and pass rates, FY Oct 2024–Sep 2025 | [NCEES Squared 2025](https://ncees.org/wp-content/uploads/2026/03/2025-Squared_access.pdf) |
| PE Civil first-time volumes and pass rates, Oct 2016–Sep 2017 | NCEES, reported in [NSPE PE Magazine, Jul 2018](https://www.nspe.org/career-growth/pe-magazine/july-2018/most-popular-pe-exams-pass-rates) |
| Projected civil engineering openings, 2024–34 | [BLS Occupational Outlook Handbook](https://www.bls.gov/ooh/architecture-and-engineering/civil-engineers.htm) |
| Civil engineering bachelor's degrees | NCES IPEDS (week 01) |

NCEES publishes these figures only in PDF reports, so they are entered by hand in `ncees_civil_exam_stats.csv` with a source on every row.

## Caveats
- **Passers ≠ people.** Pass counts are exam results. A small number of people pass more than one civil module.
- **Not every opening needs a PE.** BLS openings include entry-level and non-licensed roles. The ratio compares the flow of new licenses to all openings; the share of openings that require a PE is the next thing to measure (for example, by counting "PE required" in civil postings).
- **The exam changed.** The PE Civil exam moved to computer-based testing in 2022 and adopted new specifications in April 2024, so pass rates across years aren't perfectly comparable.
- **Openings are projections,** averaged over 2024–34, not counts of current vacancies.

## Run
```
python 03-pe-license-bottleneck/03_pe_bottleneck.py
```
