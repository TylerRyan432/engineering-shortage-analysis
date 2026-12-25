# Engineering Labor Market Notes

*Tyler Lieberman, MS Economics (George Mason University)*

One question a week that hiring managers and engineers ask about the engineering job market, answered with public data. The series covers civil, mechanical, electrical and electronics engineering (not software). Each folder holds the code, cleaned data, charts and a short write-up.

| Week | Question | Headline finding |
|---|---|---|
| [01](01-engineering-shortage/) | Is there really an engineering shortage? | Postings surged and graduates fell, but real engineer pay dropped in 2021–22 (as it did for similar professions) and is only now catching up: a shortage at prevailing pay |
| [02](02-tightest-metros/) | Where is hiring pressure highest? | Albuquerque and Baton Rouge stay near the top across 1,000 weightings; rankings differ almost completely by discipline |
| [03](03-pe-license-bottleneck/) | Why can't we find a PE? | About 10,900 engineers pass a civil PE exam a year, vs. 23,600 projected civil openings |
| [04](04-competitor-pay/) | Who else is hiring engineers, and at what pay? | H-1B filers commit 9–16% above the BLS median for mechanical, industrial and electrical engineers; automakers and tech hardware file the most, and aerospace barely appears |

## Tools
| Tool | What it does |
|---|---|
| [Engineering Market Intelligence](https://engineering-offer-checker.streamlit.app) ([code](tools/offer-checker/)) | **Live app.** A decision-support tool for engineering searches: compensation benchmarking (BLS OEWS, 12 roles, 388 metros), requisition assessment, talent-market sourcing, employer wage filings (DOL H-1B), scenario comparison, and consultant calculators, with every number labeled as published, calculated, modeled or rule of thumb |

## Setup
Requires Python 3.9+.
```
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
echo "you@example.com" > contact_email.txt   # BLS requires a contact email (git-ignored)
python 01-engineering-shortage/01_pull_oews.py   # downloads the shared BLS data first
```
Shared data lives in `data/`: `data/raw/` holds downloads (not tracked) and `data/clean/` holds tidy files used across weeks.

## Data sources
BLS Occupational Employment and Wage Statistics · DOL OFLC LCA disclosure data · Indeed Hiring Lab (CC BY 4.0) · NCES IPEDS · FRED CPI-U · Census ACS · NCEES

## Static website — review upgrades
The static Engineering Market Intelligence site in `site/` supports three modes: Market Intelligence, Search Management and Business Development. See [Sprint 5 search operations and safe installation notes](SEARCH_OPERATIONS_UPGRADE_NOTES.md) for tools, backup compatibility, limitations, tests and deployment instructions. It is a review copy until published through the existing GitHub Pages workflow.

Sprint 6 adds the [consultant workflow and search portfolio](SEARCH_WORKFLOW_UPGRADE_NOTES.md). Sprint 7 adds [client decision intelligence and a combined business agenda](CLIENT_DECISION_UPGRADE_NOTES.md), plus a review-only regression workflow. See the linked notes for safe installation and limitations.

Sprint 8 fixes the actual three-mode routing and introduces a streamlined tool navigator, daily search priorities and client-only presentation. See [usability upgrade notes](USABILITY_UPGRADE_NOTES.md) for the changes, verification and release gate.

Sprint 9 adds targeted end-to-end workflow handoffs for intake, salary decision packs and employer follow-up. Read [consultant workflow review and acceptance scorecard](CONSULTANT_WORKFLOW_REVIEW.md) for synthetic scenarios, verified results and release limitations.
