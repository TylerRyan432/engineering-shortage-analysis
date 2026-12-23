"""
Week 04: Who else is hiring engineers, and at what pay?

Source: U.S. Department of Labor, OFLC Labor Condition Application (LCA) disclosure data, the
public record of H-1B, H-1B1 and E-3 filings. Each certified filing names the employer, job title,
occupation (SOC code), worksite and the wage the employer commits to pay.

What it does
  1. Downloads the latest full fiscal year of LCA filings (about 200 MB) and the Census list that
     assigns each county to a metro area (CBSA), plus the Census ZIP-to-county file (DOL often
     leaves the worksite county blank, so filings are placed by ZIP code).
  2. Keeps certified, full-time filings for the engineering occupations the Offer Checker covers.
  3. Converts every wage to an annual figure, maps each worksite county to its metro, and
     summarizes filings and offered pay by employer, occupation and metro.

Run from the repo root (takes several minutes, mostly reading the large Excel file):
    python 04-competitor-pay/04_lca_competitors.py
Writes:
    tools/offer-checker/competitor_pay.csv    (employer summary the app reads; commit this)
    tools/offer-checker/competitor_pay_dist.csv  (offered-wage percentiles by metro and role; commit this)
    04-competitor-pay/output/top_employers_national.csv
    04-competitor-pay/output/fig1_top_employers.png

Limits: only employers that sponsor visas appear (many defense and ITAR-restricted employers rarely
do), the filer can be a staffing firm rather than the end client, and the wage is the employer's
committed minimum ("wage from"), not total pay.
"""

from __future__ import annotations

import re
import sys
import time
from pathlib import Path

import pandas as pd
import requests

HERE = Path(__file__).parent
ROOT = HERE.parent
RAW = ROOT / "data" / "raw" / "lca"
OUT = HERE / "output"
TOOL = ROOT / "tools" / "offer-checker"
sys.path.insert(0, str(TOOL))
from prepare_data import OCCUPATIONS  # noqa: E402  same occupations as the Offer Checker

_email_file = ROOT / "contact_email.txt"
CONTACT = _email_file.read_text().strip() if _email_file.exists() else "your_email@example.com"
HEADERS = {"User-Agent": f"Mozilla/5.0 (research project; contact: {CONTACT})", "Accept": "*/*"}

LCA_URLS = ["https://www.dol.gov/media/LCA_Disclosure_Data_FY{fy}_Q{q}.xlsx",          # FY2026 onward
            "https://www.dol.gov/sites/dolgov/files/ETA/oflc/pdfs/LCA_Disclosure_Data_FY{fy}_Q{q}.xlsx"]
ZCTA_URL = "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt"
CBSA_URL = ("https://www2.census.gov/programs-surveys/metro-micro/geographies/reference-files/"
            "2023/delineation-files/list1_2023.xlsx")

KEEP = ["CASE_STATUS", "EMPLOYER_NAME", "JOB_TITLE", "SOC_CODE", "FULL_TIME_POSITION",
        "WAGE_RATE_OF_PAY_FROM", "WAGE_RATE_OF_PAY_TO", "WAGE_UNIT_OF_PAY", "WORKSITE_CITY",
        "WORKSITE_COUNTY", "WORKSITE_STATE", "WORKSITE_POSTAL_CODE", "DECISION_DATE"]
OPTIONAL = ["RECEIVED_DATE", "PW_WAGE_LEVEL", "VISA_CLASS"]
PER_YEAR = {"YEAR": 1, "HOUR": 2080, "WEEK": 52, "BI-WEEKLY": 26, "MONTH": 12}

STATES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California",
    "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia",
    "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana",
    "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland",
    "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri",
    "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey",
    "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio",
    "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina",
    "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont",
    "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
    "PR": "Puerto Rico",
}
# Staffing, outsourcing and IT-services firms that file for engineers placed at client sites.
# Name-based, so it is a best effort: it flags the well-known filers, not every staffing firm.
STAFFING = re.compile(r"\b(?:" + "|".join([
    "INFOSYS", "TATA CONSULTANCY", "COGNIZANT", "WIPRO", "HCL", "L T TECHNOLOGY", "LARSEN", "TECH MAHINDRA",
    "CAPGEMINI", "ACCENTURE", "INTELLECTT", "MPHASIS", "LTIMINDTREE", "MINDTREE", "QUEST GLOBAL", "CYIENT",
    "KPIT", "AKKODIS", "ALTEN", "BELCAN", "AEROTEK", "ACTALENT", "KFORCE", "RANDSTAD", "MANPOWER", "EXPERIS",
    "ADECCO", "KELLY SERVICES", "ROBERT HALF", "TEKSYSTEMS", "INSIGHT GLOBAL", "HEXAWARE", "BIRLASOFT",
    "NTT DATA", "UST GLOBAL", "VIRTUSA", "MASTECH", "SYNTEL", "ZENSAR", "PERSISTENT SYSTEMS", "EPAM",
    "GLOBANT", "IGATE", "TATA TECHNOLOGIES", "TATA ELXSI", "LTTS", "QUALITEST", "YASH TECHNOLOGIES",
    "SONATA SOFTWARE", "COFORGE", "NIIT", "SASKEN", "TECHNOSOFT", "STAFFING", "PEOPLE TECH",
]) + r")\b")

SUFFIXES = r"\b(INC|INCORPORATED|LLC|L L C|CORP|CORPORATION|CO|COMPANY|LTD|LIMITED|LP|LLP|PLLC|PC|PA|THE|USA|US|NA|DBA)\b"


# ---------------------------------------------------------------------------
def download(url: str, dest: Path) -> bool:
    if dest.exists() and dest.stat().st_size > 0:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(1, 4):
        try:
            with requests.get(url, headers=HEADERS, stream=True, timeout=(30, 300)) as r:
                if r.status_code == 404:
                    return False
                if r.status_code != 200:
                    raise requests.HTTPError(f"HTTP {r.status_code}")
                tmp, got, last = dest.with_suffix(".part"), 0, time.time()
                with open(tmp, "wb") as f:
                    for chunk in r.iter_content(1 << 20):
                        f.write(chunk)
                        got += len(chunk)
                        if time.time() - last > 5:
                            print(f"    {got / 1e6:,.0f} MB", flush=True)
                            last = time.time()
                tmp.rename(dest)
                return True
        except requests.RequestException as e:
            print(f"  ! {type(e).__name__}: {e}; retry {attempt}/3 in {20 * attempt}s")
            time.sleep(20 * attempt)
    return False


def latest_lca() -> tuple[Path, str]:
    """Most recent full fiscal year. Q4 files are cumulative (October to September)."""
    for fy in (2026, 2025):
        dest = RAW / f"LCA_Disclosure_Data_FY{fy}_Q4.xlsx"
        print(f"  FY{fy} (up to a few hundred MB, downloaded once)")
        if any(download(u.format(fy=fy, q=4), dest) for u in LCA_URLS):
            return dest, f"FY{fy}, Oct {fy - 1}–Sep {fy}"
    raise SystemExit("Could not download an LCA disclosure file. Re-run later.")


def read_lca(path: Path) -> pd.DataFrame:
    """Stream the large workbook, keeping only engineering rows and the needed columns."""
    from openpyxl import load_workbook
    print(f"  reading {path.name} (this is the slow part)", flush=True)
    wb = load_workbook(path, read_only=True, data_only=True)
    ws = wb[wb.sheetnames[0]]
    rows = ws.iter_rows(values_only=True)
    header = [str(h).strip().upper() if h is not None else "" for h in next(rows)]
    idx = {c: header.index(c) for c in KEEP if c in header}
    missing = set(KEEP) - set(idx)
    if missing:
        raise SystemExit(f"Unexpected file layout; missing columns: {sorted(missing)}")
    idx.update({c: header.index(c) for c in OPTIONAL if c in header})
    soc_i, keep, n, t0, blank = idx["SOC_CODE"], [], 0, time.time(), 0
    for row in rows:
        n += 1
        if not any(row[:5]):           # the sheet ends in a long run of empty rows
            blank += 1
            if blank > 5_000:
                break
            continue
        blank = 0
        if n % 100_000 == 0:
            print(f"    {n:,} rows scanned, {len(keep):,} engineering filings kept "
                  f"({time.time() - t0:,.0f}s)", flush=True)
        soc = row[soc_i]
        if soc and str(soc)[:7] in OCCUPATIONS:
            keep.append([row[idx[c]] if c in idx else None for c in KEEP + OPTIONAL])
    wb.close()
    print(f"  scanned {n:,} filings; {len(keep):,} in engineering occupations")
    return pd.DataFrame(keep, columns=KEEP + OPTIONAL)


def norm_county(s) -> str:
    s = str(s or "").upper().replace(".", "").replace("'", "").strip()
    s = re.sub(r"\bSAINT\b", "ST", s)
    s = re.sub(r"\s+(COUNTY|PARISH|BOROUGH|CITY AND BOROUGH|CENSUS AREA|MUNICIPALITY|MUNICIPIO|CITY)$", "", s)
    return re.sub(r"\s+", " ", s).strip()


def geography() -> tuple[pd.DataFrame, pd.DataFrame]:
    """(ZIP -> metro, county name -> metro). ZIP is the main key: DOL often leaves the county blank."""
    path = RAW / "census_cbsa_list1_2023.xlsx"
    if not download(CBSA_URL, path):
        raise SystemExit("Could not download the Census county-to-metro list.")
    top = pd.read_excel(path, header=None, nrows=10, dtype=str)
    hdr = next(i for i, r in top.iterrows() if r.astype(str).str.contains("CBSA Code").any())
    c = pd.read_excel(path, header=hdr, dtype=str)
    c.columns = [str(x).strip() for x in c.columns]
    c = c.dropna(subset=["CBSA Code", "County/County Equivalent"])
    c = c[c["Metropolitan/Micropolitan Statistical Area"].str.startswith("Metro", na=False)]
    c["COUNTY_FIPS"] = c["FIPS State Code"].str.zfill(2) + c["FIPS County Code"].str.zfill(3)
    c["AREA"] = c["CBSA Code"].str.strip()

    zpath = RAW / "census_zcta_county_2020.txt"
    if not download(ZCTA_URL, zpath):
        raise SystemExit("Could not download the Census ZIP-to-county file.")
    z = pd.read_csv(zpath, sep="|", dtype=str, usecols=["GEOID_ZCTA5_20", "GEOID_COUNTY_20", "AREALAND_PART"])
    z = z.dropna(subset=["GEOID_ZCTA5_20"])
    z["AREALAND_PART"] = pd.to_numeric(z["AREALAND_PART"], errors="coerce")
    # a ZIP that spans counties goes to the county holding most of its land
    z = z.sort_values("AREALAND_PART", ascending=False).drop_duplicates("GEOID_ZCTA5_20")
    zip_geo = z.merge(c[["COUNTY_FIPS", "AREA"]], left_on="GEOID_COUNTY_20", right_on="COUNTY_FIPS")
    zip_geo = zip_geo.rename(columns={"GEOID_ZCTA5_20": "ZIP5"})[["ZIP5", "AREA"]]

    county_geo = pd.DataFrame({"STATE_NAME": c["State Name"].str.strip(),
                               "COUNTY_KEY": c["County/County Equivalent"].map(norm_county),
                               "AREA_BY_COUNTY": c["AREA"]}).drop_duplicates(["STATE_NAME", "COUNTY_KEY"])
    return zip_geo, county_geo


def employer_key(name) -> str:
    s = re.sub(r"[^A-Z0-9 ]", " ", str(name or "").upper())
    s = re.sub(SUFFIXES, " ", s)
    return re.sub(r"\s+", " ", s).strip()


def to_number(x) -> float:
    try:
        return float(re.sub(r"[^0-9.]", "", str(x)))
    except ValueError:
        return float("nan")


def clean(df: pd.DataFrame, zip_geo: pd.DataFrame, county_geo: pd.DataFrame) -> pd.DataFrame:
    df = df[df["CASE_STATUS"].astype(str).str.strip().str.upper().eq("CERTIFIED")]
    df = df[df["FULL_TIME_POSITION"].astype(str).str.upper().str.startswith("Y")].copy()
    df["OCC_CODE"] = df["SOC_CODE"].astype(str).str[:7]
    unit = df["WAGE_UNIT_OF_PAY"].astype(str).str.strip().str.upper()
    df["WAGE"] = df["WAGE_RATE_OF_PAY_FROM"].map(to_number) * unit.map(PER_YEAR)
    df = df[df["WAGE"].between(30_000, 1_000_000)]
    df["EMP_KEY"] = df["EMPLOYER_NAME"].map(employer_key)
    df = df[df["EMP_KEY"] != ""]
    df["STAFFING"] = df["EMP_KEY"].str.contains(STAFFING)
    df["STATE_NAME"] = df["WORKSITE_STATE"].astype(str).str.strip().str.upper().map(STATES)
    df["COUNTY_KEY"] = df["WORKSITE_COUNTY"].map(norm_county)
    df["ZIP5"] = df["WORKSITE_POSTAL_CODE"].astype(str).str.extract(r"(\d{3,5})", expand=False).str.zfill(5)
    df = df.merge(zip_geo, on="ZIP5", how="left")
    df = df.merge(county_geo, on=["STATE_NAME", "COUNTY_KEY"], how="left")
    df["AREA"] = df["AREA"].fillna(df["AREA_BY_COUNTY"])   # county name as a fallback
    print(f"  {len(df):,} certified full-time engineering filings; "
          f"{df['AREA'].notna().mean():.0%} matched to a metro area")
    return df


def summarize(df: pd.DataFrame, period: str) -> pd.DataFrame:
    spec = dict(
        EMPLOYER=("EMPLOYER_NAME", lambda x: str(x.mode().iat[0]).strip()),
        FILINGS=("WAGE", "size"),
        WAGE_MEDIAN=("WAGE", "median"),
        WAGE_MIN=("WAGE", "min"),
        WAGE_MAX=("WAGE", "max"),
        TOP_TITLE=("JOB_TITLE", lambda x: x.astype(str).str.strip().str.title().mode().iat[0]),
    )
    spec["STAFFING"] = ("STAFFING", "max")
    local = df.dropna(subset=["AREA"]).groupby(["AREA", "OCC_CODE", "EMP_KEY"]).agg(**spec).reset_index()
    nat = df.groupby(["OCC_CODE", "EMP_KEY"]).agg(**spec).reset_index().assign(AREA="99")
    out = pd.concat([nat, local], ignore_index=True)
    out["OCCUPATION"] = out["OCC_CODE"].map(OCCUPATIONS)
    out["PERIOD"] = period
    cols = ["AREA", "OCC_CODE", "OCCUPATION", "EMPLOYER", "STAFFING", "FILINGS", "WAGE_MEDIAN", "WAGE_MIN",
            "WAGE_MAX", "TOP_TITLE", "PERIOD"]
    return out[cols].sort_values(["AREA", "OCC_CODE", "FILINGS"], ascending=[True, True, False])


def distribution(df: pd.DataFrame, period: str) -> pd.DataFrame:
    """Offered-wage percentiles across all filings, by metro (and nationally) and occupation."""
    spec = dict(FILINGS=("WAGE", "size"), EMPLOYERS=("EMP_KEY", "nunique"),
                A_PCT10=("WAGE", lambda x: x.quantile(0.10)), A_PCT25=("WAGE", lambda x: x.quantile(0.25)),
                A_MEDIAN=("WAGE", "median"), A_PCT75=("WAGE", lambda x: x.quantile(0.75)),
                A_PCT90=("WAGE", lambda x: x.quantile(0.90)))
    parts = []
    for scope, sub in (("all", df), ("direct", df[~df["STAFFING"]])):   # direct = staffing firms excluded
        local = sub.dropna(subset=["AREA"]).groupby(["AREA", "OCC_CODE"]).agg(**spec).reset_index()
        nat = sub.groupby("OCC_CODE").agg(**spec).reset_index().assign(AREA="99")
        parts.append(pd.concat([nat, local], ignore_index=True).assign(SCOPE=scope))
    out = pd.concat(parts, ignore_index=True)
    out["OCCUPATION"] = out["OCC_CODE"].map(OCCUPATIONS)
    out["PERIOD"] = period
    return out


def chart(summary: pd.DataFrame):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    focus = ["Mechanical engineers", "Electrical engineers", "Civil engineers", "Industrial engineers"]
    fig, axes = plt.subplots(2, 2, figsize=(13, 9))
    for ax, occ in zip(axes.flat, focus):
        t = summary[(summary["AREA"] == "99") & (summary["OCCUPATION"] == occ)].nlargest(10, "FILINGS")[::-1]
        ax.barh(t["EMPLOYER"].str.slice(0, 32), t["FILINGS"], color="#1f6feb")
        for y, (f, w) in enumerate(zip(t["FILINGS"], t["WAGE_MEDIAN"])):
            ax.text(f, y, f"  ${w / 1000:,.0f}k", va="center", fontsize=8, color="#444")
        ax.set_title(occ, fontsize=11, loc="left")
        ax.spines[["top", "right"]].set_visible(False)
        ax.tick_params(labelsize=8)
    fig.suptitle("Employers with the most H-1B filings for engineers (labels: median offered wage)",
                 fontsize=13, x=0.01, ha="left")
    fig.text(0.01, 0.005, f"Source: U.S. DOL OFLC LCA disclosure data, {summary['PERIOD'].iat[0]}. "
             "Certified, full-time filings. Only visa-sponsoring employers appear.", fontsize=8, color="#666")
    fig.tight_layout(rect=(0, 0.02, 1, 0.96))
    fig.savefig(OUT / "fig1_top_employers.png", dpi=160)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    print("1/4 Downloading data")
    path, period = latest_lca()
    zip_geo, county_geo = geography()
    print("2/4 Reading filings")
    raw = read_lca(path)
    print("3/4 Cleaning")
    df = clean(raw, zip_geo, county_geo)
    print(f"  {df['STAFFING'].mean():.0%} of filings are from staffing or IT-services firms (name-based flag)")
    print("4/4 Summarizing")
    summary = summarize(df, period)
    summary.to_csv(TOOL / "competitor_pay.csv", index=False)
    distribution(df, period).to_csv(TOOL / "competitor_pay_dist.csv", index=False)
    # One row per certified full-time filing; national geography is selected at query time.
    # No names/addresses of workers, case IDs or other fields are exported.
    fields = ["AREA", "OCC_CODE", "EMP_KEY", "EMPLOYER_NAME", "JOB_TITLE", "STAFFING", "WAGE",
              "RECEIVED_DATE", "PW_WAGE_LEVEL", "CASE_STATUS", "VISA_CLASS"]
    record_export = df.reindex(columns=fields).copy()
    record_export["RECEIVED_DATE"] = pd.to_datetime(record_export["RECEIVED_DATE"], errors="coerce").dt.strftime("%Y-%m-%d")
    record_export["OCCUPATION"] = record_export["OCC_CODE"].map(OCCUPATIONS)
    record_export["PERIOD"] = period
    record_export.to_csv(TOOL / "competitor_filings.csv.gz", index=False, compression="gzip")
    summary[summary["AREA"] == "99"].to_csv(OUT / "top_employers_national.csv", index=False)
    chart(summary)
    print(f"Done: {len(summary):,} employer rows ({period}) written to {TOOL / 'competitor_pay.csv'}")


if __name__ == "__main__":
    main()
