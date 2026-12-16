# Engineering Labor Market Notes

*Tyler Lieberman, MS Economics (George Mason University)*

One question a week that hiring managers and engineers ask about the engineering job market, answered with public data. The series covers civil, mechanical, electrical and electronics engineering (not software). Each folder holds the code, cleaned data, charts and a short write-up.

| Week | Question | Headline finding |
|---|---|---|
| [01](01-engineering-shortage/) | Is there really an engineering shortage? | Postings are up 59–78% and graduates down 10–16%, yet real engineer pay fell 4–9% since 2015 |
| [02](02-tightest-metros/) | Where is the market tightest? | Mid-sized metros lead: Albuquerque, Baton Rouge, Columbus (IN). San Diego ranks #77 of 135 |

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
BLS Occupational Employment and Wage Statistics · Indeed Hiring Lab (CC BY 4.0) · NCES IPEDS · FRED CPI-U · Census ACS
