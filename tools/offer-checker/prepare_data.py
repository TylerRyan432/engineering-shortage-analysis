"""
Builds the small dataset the Offer Competitiveness Checker reads.

Pulls the latest BLS OEWS metro and national files already downloaded by
01-engineering-shortage/01_pull_oews.py (data/raw/oesmYYma.zip, oesmYYnat.zip) and keeps
annual pay percentiles (10th, 25th, 50th, 75th, 90th) for engineering occupations, plus each
metro's location quotient (how concentrated the occupation is there relative to the U.S.).

Run from the repo root:   python tools/offer-checker/prepare_data.py
Writes:                   tools/offer-checker/oews_engineering_pay.csv  (commit this file)
"""

from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
RAW = HERE.parent.parent / "data" / "raw"
OUT = HERE / "oews_engineering_pay.csv"

OCCUPATIONS = {
    "17-2051": "Civil engineers",
    "17-2141": "Mechanical engineers",
    "17-2071": "Electrical engineers",
    "17-2072": "Electronics engineers",
    "17-2112": "Industrial engineers",
    "17-2081": "Environmental engineers",
    "17-2011": "Aerospace engineers",
    "17-2199": "Engineers, all other",
    "11-9041": "Architectural & engineering managers",
    "17-3022": "Civil engineering technologists & technicians",
    "17-3011": "Architectural & civil drafters",
    "17-3013": "Mechanical drafters",
}
PCTS = {"A_PCT10": 10, "A_PCT25": 25, "A_MEDIAN": 50, "A_PCT75": 75, "A_PCT90": 90}


def latest_year() -> int:
    years = [int("20" + m.group(1)) for p in RAW.glob("oesm*ma.zip")
             if (m := re.match(r"oesm(\d\d)ma\.zip", p.name))]
    if not years:
        raise SystemExit("No OEWS metro files in data/raw. Run 01-engineering-shortage/01_pull_oews.py first.")
    return max(years)


def read(zip_path: Path, pattern: str) -> pd.DataFrame:
    with zipfile.ZipFile(zip_path) as z:
        name = next(n for n in z.namelist()
                    if re.search(pattern, Path(n).name, re.I) and n.lower().endswith((".xlsx", ".xls")))
        df = pd.read_excel(io.BytesIO(z.read(name)), dtype=str)
    df.columns = [c.strip().upper() for c in df.columns]
    return df.rename(columns={"AREA_NAME": "AREA_TITLE"})


def tidy(df: pd.DataFrame, year: int) -> pd.DataFrame:
    df = df[df["OCC_CODE"].isin(OCCUPATIONS)].copy()
    if "AREA" not in df:
        df["AREA"], df["AREA_TITLE"] = "99", "United States"
    if "LOC_QUOTIENT" not in df:          # national file has no location quotient
        df["LOC_QUOTIENT"] = None
    keep = df[["AREA", "AREA_TITLE", "OCC_CODE", "TOT_EMP", "LOC_QUOTIENT", *PCTS]].copy()
    for c in ["TOT_EMP", "LOC_QUOTIENT", *PCTS]:
        # '*' / '**' = not released, '#' = top-coded (above BLS's reporting cap) -> blank
        keep[c] = pd.to_numeric(keep[c].astype(str).str.replace(",", ""), errors="coerce")
    keep["OCCUPATION"] = keep["OCC_CODE"].map(OCCUPATIONS)
    keep["YEAR"] = year
    return keep


def main():
    year = latest_year()
    yy = str(year)[-2:]
    metro = tidy(read(RAW / f"oesm{yy}ma.zip", r"^MSA"), year)
    nat = tidy(read(RAW / f"oesm{yy}nat.zip", r"national"), year)
    nat["AREA"], nat["AREA_TITLE"] = "99", "United States"
    out = pd.concat([nat, metro], ignore_index=True)
    out = out.dropna(subset=["A_MEDIAN"])
    out.to_csv(OUT, index=False)
    print(f"Wrote {len(out):,} rows (May {year} OEWS, {out['AREA'].nunique()} areas) to {OUT}")


if __name__ == "__main__":
    main()
