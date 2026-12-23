"""
Builds metro_geo.csv for the Talent markets tab: each metro's location (for the map and commuting
distances) and its BEA Regional Price Parity (for cost-of-living comparisons).

Sources (downloaded once into data/raw/geo/):
  - U.S. Census Bureau, 2023 Gazetteer file for Core Based Statistical Areas: internal point latitude and
    longitude of each metro (a representative interior point, not a population center).
  - U.S. Bureau of Economic Analysis, Regional Price Parities by MSA (MARPP): price level of each metro as a
    percentage of the U.S. average (all items), latest year published.

Run from the repo root:   python tools/offer-checker/prepare_geo.py
Writes:                   tools/offer-checker/metro_geo.csv  (commit this file)
"""

from __future__ import annotations

import io
import re
import time
import zipfile
from pathlib import Path

import pandas as pd
import requests

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
RAW = ROOT / "data" / "raw" / "geo"
OUT = HERE / "metro_geo.csv"

GAZ_URL = "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/2023_Gaz_cbsa_national.zip"
RPP_URL = "https://apps.bea.gov/regional/zip/MARPP.zip"

_email_file = ROOT / "contact_email.txt"
CONTACT = _email_file.read_text().strip() if _email_file.exists() else "your_email@example.com"
HEADERS = {"User-Agent": f"Mozilla/5.0 (research project; contact: {CONTACT})", "Accept": "*/*"}


def download(url: str, dest: Path) -> Path | None:
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"  downloading {url}")
    for attempt in range(1, 4):
        try:
            r = requests.get(url, headers=HEADERS, timeout=(30, 180))
            if r.status_code == 200:
                dest.write_bytes(r.content)
                return dest
            print(f"  ! HTTP {r.status_code}; retry {attempt}/3")
        except requests.RequestException as e:
            print(f"  ! {type(e).__name__}; retry {attempt}/3")
        time.sleep(10 * attempt)
    return None


def read_gazetteer(path: Path) -> pd.DataFrame:
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if n.lower().endswith(".txt"))
        g = pd.read_csv(io.BytesIO(z.read(name)), sep="\t", dtype=str)
    g.columns = [c.strip().upper() for c in g.columns]
    code = "GEOID" if "GEOID" in g else "CBSAFP"
    return pd.DataFrame({"AREA": g[code].str.strip(),
                         "LAT": pd.to_numeric(g["INTPTLAT"], errors="coerce"),
                         "LON": pd.to_numeric(g["INTPTLONG"].str.strip(), errors="coerce")}).dropna()


def read_rpp(path: Path) -> tuple[pd.DataFrame, str]:
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if re.search(r"MARPP_MSA.*\.csv$", n, re.I))
        r = pd.read_csv(io.BytesIO(z.read(name)), dtype=str, encoding="latin-1")
    r.columns = [c.strip() for c in r.columns]
    r = r[r["Description"].str.contains("All items", case=False, na=False)]
    years = [c for c in r.columns if re.fullmatch(r"\d{4}", c)]
    latest = max((y for y in years if pd.to_numeric(r[y], errors="coerce").notna().any()), key=int)
    out = pd.DataFrame({"AREA": r["GeoFIPS"].str.replace('"', "").str.strip(),
                        "RPP": pd.to_numeric(r[latest], errors="coerce")}).dropna()
    return out[out["AREA"] != "00000"], latest


def main():
    parts = []
    gz = download(GAZ_URL, RAW / "2023_Gaz_cbsa_national.zip")
    if gz:
        geo = read_gazetteer(gz)
        print(f"  {len(geo):,} metro locations from the Census Gazetteer")
        parts.append(geo)
    else:
        print("  ! could not download the Census Gazetteer; map and distances will be unavailable")
    rz = download(RPP_URL, RAW / "MARPP.zip")
    if rz:
        rpp, yr = read_rpp(rz)
        rpp["RPP_YEAR"] = int(yr)
        print(f"  {len(rpp):,} metro price parities from BEA ({yr})")
        parts.append(rpp)
    else:
        print("  ! could not download BEA price parities; cost-of-living columns will be unavailable")
    if not parts:
        raise SystemExit("Nothing downloaded. Re-run later.")
    out = parts[0]
    for p in parts[1:]:
        out = out.merge(p, on="AREA", how="outer")
    pay = pd.read_csv(HERE / "oews_engineering_pay.csv", dtype={"AREA": str})
    metros = set(pay.loc[pay["AREA"] != "99", "AREA"])
    out = out[out["AREA"].isin(metros)].sort_values("AREA")
    out.to_csv(OUT, index=False)
    have = {c: int(out[c].notna().sum()) for c in ("LAT", "RPP") if c in out}
    print(f"Wrote {len(out)} of {len(metros)} app metros to {OUT} (with location: {have.get('LAT', 0)}, "
          f"with price parity: {have.get('RPP', 0)})")


if __name__ == "__main__":
    main()
