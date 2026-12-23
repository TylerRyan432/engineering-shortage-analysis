"""
Builds the industry pay file the Offer Checker uses for its "hiring industry" option.

BLS OEWS publishes pay percentiles by occupation and industry (NAICS), at the national level only.
This keeps a short, curated list of industries that hire engineers and the occupations the app covers,
and works out each industry's pay premium: its median for the occupation divided by the
all-industry national median for the same occupation.

Run from the repo root:   python tools/offer-checker/prepare_industry.py
Downloads (once):         data/raw/oesmYYin4.zip   (BLS national industry-specific estimates)
Writes:                   tools/offer-checker/oews_industry_pay.csv  (commit this file)
"""

from __future__ import annotations

import io
import re
import sys
import time
import zipfile
from pathlib import Path

import pandas as pd
import requests

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
RAW = ROOT / "data" / "raw"
OUT = HERE / "oews_industry_pay.csv"
sys.path.insert(0, str(HERE))
from prepare_data import OCCUPATIONS, PCTS  # noqa: E402  (same occupations as the main file)

_email_file = ROOT / "contact_email.txt"
CONTACT = _email_file.read_text().strip() if _email_file.exists() else "your_email@example.com"
HEADERS = {"User-Agent": f"Mozilla/5.0 (research project; contact: {CONTACT})", "Accept": "*/*"}

# Curated: industries engineering and construction clients actually sit in. 4-digit NAICS.
# BLS publishes some 4-digit industries only as combinations (e.g. 3330A1); those are keyed by their first 4 characters.
INDUSTRIES = {
    "5413": "Engineering & architectural services (A/E firms)",
    "2362": "Nonresidential building construction (GCs)",
    "2373": "Highway, street & bridge construction",
    "2371": "Utility system construction",
    "2382": "Building equipment contractors (MEP, electrical, HVAC)",
    "2211": "Electric power generation & transmission (utilities)",
    "3364": "Aerospace product & parts manufacturing",
    "3345": "Navigation, measuring & control instruments",
    "3344": "Semiconductor & electronic components",
    "3330": "Machinery manufacturing (industrial, HVAC & other)",   # BLS code 3330A1 = 3331, 3332, 3334, 3339
    "3359": "Other electrical equipment & components",
    "3363": "Motor vehicle parts manufacturing",
    "3391": "Medical equipment & supplies",
    "3254": "Pharmaceutical & medicine manufacturing",
    "5417": "Scientific research & development services",
    "9991": "Federal government",
}
MIN_EMP = 200   # skip industry cells with fewer workers than this: too noisy to quote


def download(url: str, dest: Path) -> Path | None:
    if dest.exists():
        return dest
    print(f"  downloading {url}")
    for attempt in range(1, 5):
        try:
            r = requests.get(url, headers=HEADERS, timeout=(30, 300))
        except requests.exceptions.RequestException as e:
            print(f"  ! connection problem ({type(e).__name__}); retry {attempt}/4 in {20 * attempt}s")
            time.sleep(20 * attempt)
            continue
        if r.status_code == 200:
            tmp = dest.with_suffix(".part")
            tmp.write_bytes(r.content)
            tmp.rename(dest)
            return dest
        if r.status_code == 404:
            return None
        print(f"  ! BLS returned {r.status_code}; retry {attempt}/4 in {20 * attempt}s")
        time.sleep(20 * attempt)
    return None


def latest_main_year() -> int:
    d = pd.read_csv(HERE / "oews_engineering_pay.csv", usecols=["YEAR"])
    return int(d["YEAR"].max())


def read_industry_zip(path: Path) -> pd.DataFrame:
    frames = []
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if n.lower().endswith((".xlsx", ".xls")) and re.search(r"nat\dd", Path(n).name, re.I) \
                    and "owner" not in n.lower():
                df = pd.read_excel(io.BytesIO(z.read(n)), dtype=str)
                df.columns = [c.strip().upper() for c in df.columns]
                frames.append(df)
    if not frames:
        raise SystemExit(f"No national industry files found inside {path.name}")
    return pd.concat(frames, ignore_index=True)


def main():
    year = latest_main_year()
    yy = str(year)[-2:]
    RAW.mkdir(parents=True, exist_ok=True)
    zpath = download(f"https://www.bls.gov/oes/special-requests/oesm{yy}in4.zip", RAW / f"oesm{yy}in4.zip")
    if zpath is None:
        raise SystemExit(f"Could not download the May {year} industry file. Re-run later.")

    df = read_industry_zip(zpath)
    df = df[df["OCC_CODE"].isin(OCCUPATIONS)].copy()
    df["N4"] = df["NAICS"].astype(str).str.strip().str.ljust(6, "0").str[:4]
    df = df[df["N4"].isin(INDUSTRIES)]
    if "I_GROUP" in df:   # keep the 4-digit rows when a file also has 3- or 5-digit ones
        four = df["I_GROUP"].astype(str).str.contains("4", na=False)
        df = df[four | ~df["N4"].isin(df.loc[four, "N4"])]
    for c in ["TOT_EMP", *PCTS]:
        df[c] = pd.to_numeric(df[c].astype(str).str.replace(",", ""), errors="coerce")
    # one row per industry x occupation (the largest = all ownerships combined)
    df = df.sort_values("TOT_EMP", ascending=False).drop_duplicates(["N4", "OCC_CODE"])
    df = df[(df["TOT_EMP"] >= MIN_EMP) & df["A_MEDIAN"].notna()]

    nat = pd.read_csv(HERE / "oews_engineering_pay.csv", dtype={"AREA": str})
    nat = nat[nat["AREA_TITLE"] == "United States"].set_index("OCC_CODE")["A_MEDIAN"]

    out = pd.DataFrame({
        "NAICS": df["N4"],
        "INDUSTRY": df["N4"].map(INDUSTRIES),
        "OCC_CODE": df["OCC_CODE"],
        "OCCUPATION": df["OCC_CODE"].map(OCCUPATIONS),
        "TOT_EMP": df["TOT_EMP"],
        **{c: df[c] for c in PCTS},
        "PREMIUM": df["A_MEDIAN"] / df["OCC_CODE"].map(nat),
        "YEAR": year,
    }).dropna(subset=["PREMIUM"]).sort_values(["INDUSTRY", "OCCUPATION"])
    out.to_csv(OUT, index=False)
    print(f"Wrote {len(out)} industry x occupation rows ({out['NAICS'].nunique()} industries, May {year}) to {OUT}")
    missing = sorted(set(INDUSTRIES) - set(out["NAICS"]))
    if missing:
        print("  Not in the BLS file (or too few workers):", ", ".join(f"{m} {INDUSTRIES[m]}" for m in missing))


if __name__ == "__main__":
    main()
