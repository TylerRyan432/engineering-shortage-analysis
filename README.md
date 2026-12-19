# Engineering Labor Market Notes

*Tyler Lieberman, MS Economics (George Mason University)*

One question a week that hiring managers and engineers ask about the engineering job market, answered with public data. The series covers civil, mechanical, electrical and electronics engineering (not software). Each folder holds the code, cleaned data, charts and a short write-up.

| Week | Question | Headline finding |
|---|---|---|
| [01](01-engineering-shortage/) | Is there really an engineering shortage? | Postings surged and graduates fell, but real engineer pay dropped in 2021–22 (as it did for similar professions) and is only now catching up: a shortage at prevailing pay |
| [02](02-tightest-metros/) | Where is hiring pressure highest? | Albuquerque and Baton Rouge stay near the top across 1,000 weightings; rankings differ almost completely by discipline |
| [03](03-pe-license-bottleneck/) | Why can't we find a PE? | About 10,900 engineers pass a civil PE exam a year, vs. 23,600 projected civil openings |

## Tools
| Tool | What it does |
|---|---|
| [Offer Competitiveness Checker](https://engineering-offer-checker.streamlit.app) ([code](tools/offer-checker/)) | **Live app.** Enter a role, metro and salary to see where the offer lands in local pay percentiles (BLS OEWS, 12 roles, 388 metros) |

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
BLS Occupational Employment and Wage Statistics · Indeed Hiring Lab (CC BY 4.0) · NCES IPEDS · FRED CPI-U · Census ACS · NCEES
