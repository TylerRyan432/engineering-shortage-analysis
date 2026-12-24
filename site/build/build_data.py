"""
Builds the website's data files from public sources already in data/raw:
  BLS OEWS May metro, national and 4-digit industry files; DOL LCA disclosure (latest full fiscal year);
  Census Gazetteer (metro locations) and BEA Regional Price Parities.

Run from the repo root:   python site/build/build_data.py
Writes site/data/*.json (commit these). No client or candidate data is involved.
"""
from __future__ import annotations

import argparse
import importlib.util
import io
import json
import re
import sys
import zipfile
from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
RAW = ROOT / "data" / "raw"
OUT = HERE.parent / "data"
TOOL = ROOT / "tools" / "offer-checker"
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(TOOL))
from occupations import FAMILIES, OCCUPATIONS, TITLES  # noqa: E402
from prepare_geo import read_gazetteer, read_rpp  # noqa: E402

PCTS = ["A_PCT10", "A_PCT25", "A_MEDIAN", "A_PCT75", "A_PCT90"]
MIN_IND_EMP = 200
SECTORS = {"11": "Agriculture", "21": "Mining, oil & gas", "22": "Utilities", "23": "Construction",
           "31": "Manufacturing", "32": "Manufacturing", "33": "Manufacturing", "42": "Wholesale trade",
           "44": "Retail trade", "45": "Retail trade", "48": "Transportation & warehousing",
           "49": "Transportation & warehousing", "51": "Information", "52": "Finance & insurance",
           "53": "Real estate & rental", "54": "Professional, scientific & technical services",
           "55": "Management of companies", "56": "Administrative & support services", "61": "Educational services",
           "62": "Health care", "71": "Arts & recreation", "72": "Accommodation & food", "81": "Other services",
           "99": "Government"}


def num(s: pd.Series) -> pd.Series:
    return pd.to_numeric(s.astype(str).str.replace(",", ""), errors="coerce")


def read_xlsx(zip_path: Path, pattern: str) -> pd.DataFrame:
    with zipfile.ZipFile(zip_path) as z:
        name = next(n for n in z.namelist() if re.search(pattern, Path(n).name, re.I) and n.endswith(".xlsx"))
        df = pd.read_excel(io.BytesIO(z.read(name)), dtype=str)
    df.columns = [c.strip().upper() for c in df.columns]
    return df.rename(columns={"AREA_NAME": "AREA_TITLE"})


def short(title: str) -> str:
    city, _, st = str(title).partition(",")
    return f"{city.split('-')[0].strip()}, {st.strip().split('-')[0].strip()}" if st else title


def write(name: str, obj) -> int:
    p = OUT / name
    p.parent.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    p.write_text(txt)
    return len(txt)


def main():
    global OUT
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year",type=int)
    parser.add_argument("--out-dir",type=Path,default=OUT)
    parser.add_argument("--lca-fy",type=int,help="Use this pre-downloaded cumulative Q4 LCA workbook")
    parser.add_argument("--eci-file",type=Path,default=TOOL/"eci_wage_growth.json")
    args=parser.parse_args()
    OUT=args.out_dir
    years = sorted(int("20" + m.group(1)) for p in RAW.glob("oesm*ma.zip") if (m := re.match(r"oesm(\d\d)ma", p.name)))
    year = args.year or (years[-1] if years else None)
    if year is None: raise SystemExit("No downloaded OEWS files found.")
    yy = str(year)[-2:]
    print(f"OEWS May {year}")
    metro = read_xlsx(RAW / f"oesm{yy}ma.zip", r"^MSA")
    nat = read_xlsx(RAW / f"oesm{yy}nat.zip", r"^national")
    nat["AREA"], nat["AREA_TITLE"], nat["LOC_QUOTIENT"] = "99", "United States", None
    df = pd.concat([nat, metro], ignore_index=True)
    df = df[df["OCC_CODE"].isin(OCCUPATIONS)].copy()
    for c in ["TOT_EMP", "LOC_QUOTIENT", *PCTS]:
        df[c] = num(df[c])
    df = df.dropna(subset=["A_MEDIAN"])

    # areas with location and price level
    geo = read_gazetteer(RAW / "geo" / "2023_Gaz_cbsa_national.zip").set_index("AREA")
    rpp, rpp_year = read_rpp(RAW / "geo" / "MARPP.zip")
    rpp = rpp.set_index("AREA")["RPP"]
    areas = df[["AREA", "AREA_TITLE"]].drop_duplicates("AREA")
    area_list = []
    for a in areas.itertuples():
        g = geo.loc[a.AREA] if a.AREA in geo.index else None
        area_list.append({"id": a.AREA, "name": a.AREA_TITLE, "short": "United States" if a.AREA == "99" else short(a.AREA_TITLE),
                          "lat": None if g is None else round(float(g.LAT), 4),
                          "lon": None if g is None else round(float(g.LON), 4),
                          "rpp": None if a.AREA not in rpp.index else round(float(rpp.loc[a.AREA]), 1)})
    area_list.sort(key=lambda x: (x["id"] != "99", x["short"]))
    write("areas.json", area_list)
    print(f"  {len(area_list)} areas")

    # pay by occupation
    occ_meta = []
    for code, (name, fam) in OCCUPATIONS.items():
        d = df[df["OCC_CODE"] == code]
        if d.empty:
            print(f"  ! no data for {code} {name}")
            continue
        rows = [[r.AREA, None if pd.isna(r.TOT_EMP) else int(r.TOT_EMP),
                 None if pd.isna(r.LOC_QUOTIENT) else round(float(r.LOC_QUOTIENT), 2),
                 *[None if pd.isna(getattr(r, c)) else int(round(getattr(r, c))) for c in PCTS]]
                for r in d.itertuples()]
        size = write(f"pay/{code}.json", {"year": year, "cols": ["area", "emp", "lq", "p10", "p25", "p50", "p75", "p90"],
                                          "rows": rows})
        n = d[d["AREA"] == "99"].iloc[0]
        occ_meta.append({"code": code, "name": name, "family": fam, "emp": int(n.TOT_EMP),
                         "median": int(n.A_MEDIAN), "metros": int(len(d) - 1)})
        print(f"  {code} {name}: {len(d) - 1} metros, {size / 1024:.0f} KB")

    # industries (national, 4-digit NAICS)
    ind = read_xlsx(RAW / f"oesm{yy}in4.zip", r"^nat4d_M")
    ind = ind[ind["OCC_CODE"].isin(OCCUPATIONS)].copy()
    if "I_GROUP" in ind:
        ind = ind[ind["I_GROUP"].str.contains("4", na=False)]
    for c in ["TOT_EMP", *PCTS]:
        ind[c] = num(ind[c])
    ind = ind[(ind["TOT_EMP"] >= MIN_IND_EMP) & ind["A_MEDIAN"].notna()]
    ind = ind.sort_values("TOT_EMP", ascending=False).drop_duplicates(["NAICS", "OCC_CODE"])
    nat_med = {o["code"]: o["median"] for o in occ_meta}
    industries = {}
    for code in OCCUPATIONS:
        d = ind[ind["OCC_CODE"] == code]
        industries[code] = [{"naics": r.NAICS[:4] if r.NAICS[4:6] == "00" else r.NAICS,
                             "name": re.sub(r"\s*\(\d.*?\)\s*$", "", r.NAICS_TITLE).strip(),
                             "sector": SECTORS.get(r.NAICS[:2], "Other"), "emp": int(r.TOT_EMP),
                             "median": int(r.A_MEDIAN), "premium": round(r.A_MEDIAN / nat_med[code], 4)}
                            for r in d.itertuples() if code in nat_med]
    size = write("industries.json", industries)
    print(f"  industries: {sum(len(v) for v in industries.values()):,} occupation x industry cells, {size / 1024:.0f} KB")

    # visa wage filings (DOL LCA), reusing the Week 04 cleaning code
    spec = importlib.util.spec_from_file_location("lca", ROOT / "04-competitor-pay" / "04_lca_competitors.py")
    lca = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lca)
    lca.OCCUPATIONS = {c: v[0] for c, v in OCCUPATIONS.items()}
    if args.lca_fy:
        path = lca.RAW / f"LCA_Disclosure_Data_FY{args.lca_fy}_Q4.xlsx"
        if not path.exists(): raise SystemExit("Specified Q4 disclosure workbook is missing.")
        period = f"FY{args.lca_fy}, Oct {args.lca_fy - 1}–Sep {args.lca_fy}"
    else:
        path, period = lca.latest_lca()
    zip_geo, county_geo = lca.geography()
    f = lca.clean(lca.read_lca(path), zip_geo, county_geo)
    summ = lca.summarize(f, period)
    emp_counts = {}
    for code in OCCUPATIONS:
        d = summ[summ["OCC_CODE"] == code]
        if d.empty:
            continue
        rows = [[r.AREA, r.EMPLOYER, bool(r.STAFFING), int(r.FILINGS), int(round(r.WAGE_MEDIAN)),
                 int(round(r.WAGE_MIN)), int(round(r.WAGE_MAX)), r.TOP_TITLE] for r in d.itertuples()]
        write(f"employers/{code}.json", {"period": period, "cols": ["area", "employer", "staffing", "filings", "median",
                                                                     "min", "max", "title"], "rows": rows})
        emp_counts[code] = int(d[d["AREA"] == "99"]["FILINGS"].sum())
    for o in occ_meta:
        o["filings"] = emp_counts.get(o["code"], 0)

    titles = [{"title": t, "occ": a, "compare": b} for t, (a, b) in TITLES.items()]
    eci = json.loads(args.eci_file.read_text()) if args.eci_file.exists() else None
    write("meta.json", {"year": year, "families": FAMILIES, "occupations": occ_meta, "titles": titles,
                        "rpp_year": int(rpp_year), "lca_period": period, "eci": eci})
    print(f"Done: {len(occ_meta)} occupations, LCA {period}")


if __name__ == "__main__":
    main()
