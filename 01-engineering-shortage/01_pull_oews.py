"""
Engineering Talent Shortage Project — Week 1
Pull BLS OEWS wage & employment data for core engineering occupations,
nationally and for every metro area, deflate to real dollars, and make
first-look charts.

Run:  python 01_pull_oews.py
Outputs:
  data/raw/            cached BLS zip files
  data/clean/oews_national.csv
  data/clean/oews_metro.csv
  output/fig1_national_real_wage_index.png
  output/fig2_san_diego_vs_us.png
  output/fig3_top_metros_concentration.png
"""

from __future__ import annotations  # lets this run on Python 3.9

import io
import os
import re
import sys
import time
import zipfile
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
import requests

# ---------------------------------------------------------------------------
# CONFIG
# ---------------------------------------------------------------------------
# BLS blocks requests without a real contact in the User-Agent.
# Put your email in a file named contact_email.txt next to this script (it's git-ignored),
# or set the BLS_CONTACT_EMAIL environment variable.
_email_file = Path(__file__).parent.parent / "contact_email.txt"
CONTACT_EMAIL = os.environ.get(
    "BLS_CONTACT_EMAIL",
    _email_file.read_text().strip() if _email_file.exists() else "your_email@example.com",
)

YEARS = list(range(2015, 2026))  # OEWS "May" reference years; missing years are skipped

ENGINEERING = {
    "17-2051": "Civil Engineers",
    "17-2141": "Mechanical Engineers",
    "17-2071": "Electrical Engineers",
    "17-2072": "Electronics Engineers",
}
BENCHMARKS = {
    "00-0000": "All Occupations",
    "17-0000": "All Architecture & Engineering",
}
OCCS = {**ENGINEERING, **BENCHMARKS}

FOCUS_METRO = "41740"  # San Diego-Chula Vista-Carlsbad, CA
BASE_YEAR = 2015

HERE = Path(__file__).parent          # this week's folder (scripts + output)
ROOT = HERE.parent                     # repo root (shared data/)
RAW, CLEAN, OUT = ROOT / "data/raw", ROOT / "data/clean", HERE / "output"
for d in (RAW, CLEAN, OUT):
    d.mkdir(parents=True, exist_ok=True)

HEADERS = {
    "User-Agent": f"Mozilla/5.0 (research project; contact: {CONTACT_EMAIL})",
    "Accept": "*/*",
}

# Older files use lowercase / different names; map everything to one schema.
RENAME = {"AREA_NAME": "AREA_TITLE", "OCC_GROUP": "O_GROUP"}
KEEP = ["YEAR", "AREA", "AREA_TITLE", "OCC_CODE", "OCC_TITLE", "TOT_EMP",
        "JOBS_1000", "LOC_QUOTIENT", "A_MEAN", "A_PCT25", "A_MEDIAN", "A_PCT75"]
NUMERIC = ["TOT_EMP", "JOBS_1000", "LOC_QUOTIENT", "A_MEAN", "A_PCT25", "A_MEDIAN", "A_PCT75"]


# ---------------------------------------------------------------------------
# DOWNLOAD
# ---------------------------------------------------------------------------
def download(url: str, dest: Path) -> Path | None:
    if dest.exists():
        return dest
    print(f"  downloading {url}")
    for attempt in range(1, 5):
        try:
            r = requests.get(url, headers=HEADERS, timeout=(30, 180))
        except requests.exceptions.RequestException as e:
            wait = 20 * attempt
            print(f"  ! connection problem ({type(e).__name__}); retry {attempt}/4 in {wait}s")
            time.sleep(wait)
            continue
        if r.status_code == 200:
            tmp = dest.with_suffix(".part")
            tmp.write_bytes(r.content)
            tmp.rename(dest)  # only keep complete files
            time.sleep(3)  # be polite to BLS
            return dest
        if r.status_code == 404:
            print("  ! not published yet (404), skipping")
            return None
        wait = 20 * attempt
        print(f"  ! BLS returned {r.status_code}; retry {attempt}/4 in {wait}s")
        time.sleep(wait)
    print("  ! giving up on this file for now; re-run the script later to try again")
    return None


def read_from_zip(path: Path, pattern: str) -> pd.DataFrame | None:
    """Read the first Excel file inside the zip whose name matches pattern."""
    with zipfile.ZipFile(path) as z:
        names = [n for n in z.namelist()
                 if re.search(pattern, Path(n).name, re.I) and n.lower().endswith((".xlsx", ".xls"))]
        if not names:
            print(f"  ! no file matching {pattern} in {path.name}")
            return None
        with z.open(names[0]) as f:
            return pd.read_excel(io.BytesIO(f.read()), dtype=str)


def clean(df: pd.DataFrame, year: int) -> pd.DataFrame:
    df.columns = [c.strip().upper() for c in df.columns]
    df = df.rename(columns=RENAME)
    df = df[df["OCC_CODE"].isin(OCCS)].copy()
    df["YEAR"] = year
    if "AREA" not in df:  # national file in some years has no area columns
        df["AREA"], df["AREA_TITLE"] = "99", "U.S."
    for c in KEEP:
        if c not in df:
            df[c] = pd.NA
    df = df[KEEP]
    # BLS uses '*', '**', '#' for suppressed / top-coded values -> NaN
    for c in NUMERIC:
        df[c] = pd.to_numeric(df[c].astype(str).str.replace(",", ""), errors="coerce")
    df["OCC_TITLE"] = df["OCC_CODE"].map(OCCS)
    return df


def pull_year(year: int):
    yy = str(year)[-2:]
    base = "https://www.bls.gov/oes/special-requests"
    nat_zip = download(f"{base}/oesm{yy}nat.zip", RAW / f"oesm{yy}nat.zip")
    msa_zip = download(f"{base}/oesm{yy}ma.zip", RAW / f"oesm{yy}ma.zip")
    nat = msa = None
    if nat_zip:
        raw = read_from_zip(nat_zip, r"national")
        nat = clean(raw, year) if raw is not None else None
    if msa_zip:
        raw = read_from_zip(msa_zip, r"^MSA")
        msa = clean(raw, year) if raw is not None else None
    return nat, msa


# ---------------------------------------------------------------------------
# INFLATION ADJUSTMENT (CPI-U, May of each year, from FRED — no API key needed)
# ---------------------------------------------------------------------------
def cpi_may() -> pd.Series:
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCNS"
    r = requests.get(url, headers=HEADERS, timeout=60)
    r.raise_for_status()
    cpi = pd.read_csv(io.StringIO(r.text))
    cpi.columns = ["DATE", "CPI"]
    cpi["DATE"] = pd.to_datetime(cpi["DATE"])
    cpi = cpi[cpi["DATE"].dt.month == 5]
    return cpi.set_index(cpi["DATE"].dt.year)["CPI"].astype(float)


def add_real_wages(df: pd.DataFrame, cpi: pd.Series) -> pd.DataFrame:
    latest = max(y for y in df["YEAR"].unique() if y in cpi.index)
    factor = df["YEAR"].map(cpi[latest] / cpi)
    for c in ["A_MEAN", "A_PCT25", "A_MEDIAN", "A_PCT75"]:
        df[f"REAL_{c}"] = df[c] * factor
    df.attrs["dollar_year"] = latest
    return df


# ---------------------------------------------------------------------------
# CHARTS
# ---------------------------------------------------------------------------
def fig_national_index(nat: pd.DataFrame, dollar_year: int):
    piv = nat.pivot_table(index="YEAR", columns="OCC_TITLE", values="REAL_A_MEDIAN")
    base = BASE_YEAR if BASE_YEAR in piv.index else piv.index.min()
    idx = piv.div(piv.loc[base]) * 100
    fig, ax = plt.subplots(figsize=(9, 5.5))
    for col in idx.columns:
        bench = col in BENCHMARKS.values()
        ax.plot(idx.index, idx[col], label=col,
                lw=1.5 if bench else 2.4, ls="--" if bench else "-",
                color="grey" if col == "All Occupations" else None)
    ax.axhline(100, color="black", lw=0.6)
    ax.set_title(f"Real median wage, indexed to {base} = 100 (U.S., {dollar_year} dollars)", loc="left")
    ax.set_ylabel("Index")
    ax.legend(frameon=False, fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.01, 0.01, "Source: BLS OEWS; CPI-U (FRED). Author's calculations.", fontsize=8, color="grey")
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(OUT / "fig1_national_real_wage_index.png", dpi=200)
    plt.close(fig)


def fig_focus_vs_us(nat: pd.DataFrame, msa: pd.DataFrame):
    yr = msa["YEAR"].max()
    sd = msa[(msa["AREA"] == FOCUS_METRO) & (msa["YEAR"] == yr)].set_index("OCC_TITLE")["REAL_A_MEDIAN"]
    us = nat[nat["YEAR"] == yr].set_index("OCC_TITLE")["REAL_A_MEDIAN"]
    df = pd.DataFrame({"San Diego": sd, "U.S.": us}).reindex(list(ENGINEERING.values())).dropna(how="all")
    if df.empty:
        print("  ! no San Diego rows found; check FOCUS_METRO code")
        return
    ax = df.plot.barh(figsize=(8, 4.5), color=["#1f6feb", "#b0b7c3"])
    ax.set_title(f"Median annual wage, {yr}: San Diego vs U.S.", loc="left")
    ax.set_xlabel("USD")
    ax.set_ylabel("")
    ax.xaxis.set_major_formatter(lambda x, _: f"${x/1000:.0f}k")
    ax.spines[["top", "right"]].set_visible(False)
    ax.legend(frameon=False)
    plt.tight_layout()
    plt.savefig(OUT / "fig2_san_diego_vs_us.png", dpi=200)
    plt.close()


def fig_top_metros(msa: pd.DataFrame, occ="17-2051", n=15):
    yr = msa["YEAR"].max()
    d = msa[(msa["OCC_CODE"] == occ) & (msa["YEAR"] == yr) & (msa["TOT_EMP"] >= 500)]
    d = d.nlargest(n, "LOC_QUOTIENT").sort_values("LOC_QUOTIENT")
    fig, ax = plt.subplots(figsize=(9, 6))
    colors = ["#1f6feb" if a == FOCUS_METRO else "#7d8590" for a in d["AREA"]]
    ax.barh(d["AREA_TITLE"].str.slice(0, 45), d["LOC_QUOTIENT"], color=colors)
    ax.axvline(1, color="black", lw=0.6)
    ax.set_title(f"{OCCS[occ]}: most concentrated metros, {yr}\n(location quotient; 1.0 = national average; metros with 500+ jobs)", loc="left")
    ax.spines[["top", "right"]].set_visible(False)
    plt.tight_layout()
    plt.savefig(OUT / "fig3_top_metros_concentration.png", dpi=200)
    plt.close(fig)


# ---------------------------------------------------------------------------
# MAIN
# ---------------------------------------------------------------------------
def main():
    if "example.com" in CONTACT_EMAIL:
        print("Create contact_email.txt (containing your email) next to this script; BLS rejects anonymous downloads.")
        sys.exit(1)

    nat_frames, msa_frames = [], []
    for y in YEARS:
        print(f"{y}:")
        nat, msa = pull_year(y)
        if nat is not None:
            nat_frames.append(nat)
        if msa is not None:
            msa_frames.append(msa)

    nat = pd.concat(nat_frames, ignore_index=True)
    msa = pd.concat(msa_frames, ignore_index=True)

    cpi = cpi_may()
    nat, msa = add_real_wages(nat, cpi), add_real_wages(msa, cpi)
    dollar_year = nat.attrs["dollar_year"]

    nat.to_csv(CLEAN / "oews_national.csv", index=False)
    msa.to_csv(CLEAN / "oews_metro.csv", index=False)

    fig_national_index(nat, dollar_year)
    fig_focus_vs_us(nat, msa)
    fig_top_metros(msa)

    # Quick headline table: real median wage growth, first to last year
    piv = nat.pivot_table(index="OCC_TITLE", columns="YEAR", values="REAL_A_MEDIAN")
    first, last = piv.columns.min(), piv.columns.max()
    summary = pd.DataFrame({
        f"{first} (real $)": piv[first].round(0),
        f"{last} (real $)": piv[last].round(0),
        "Real growth %": ((piv[last] / piv[first] - 1) * 100).round(1),
    }).sort_values("Real growth %", ascending=False)
    print(f"\nReal median wage growth, U.S., {first}-{last} ({dollar_year} dollars):")
    print(summary.to_string())
    summary.to_csv(OUT / "table1_real_wage_growth.csv")
    print(f"\nDone. Charts in {OUT}/, clean data in {CLEAN}/")


if __name__ == "__main__":
    main()
