"""
Engineering Talent Shortage Project — Step 4: the supply side
Are U.S. colleges producing fewer engineers? (IPEDS degree completions)

Run AFTER 01_pull_oews.py:   python 04_graduates.py
Outputs:
  data/raw/C20xx_A.zip                      cached IPEDS completions files (~5-10 MB each)
  data/clean/ipeds_engineering_degrees.csv
  output/fig8_graduates_trend.png           engineering degrees vs. all bachelor's, indexed
  output/fig9_pipeline_ratio.png            new bachelor's grads per 100 employed engineers
  output/table4_graduates.csv

Notes:
- IPEDS "C2023" = degrees awarded July 1, 2022 - June 30, 2023. We label it 2023.
- Counts first majors only (MAJORNUM = 1) so double majors aren't counted twice.
- Discipline = CIP family: Civil 14.08xx, Mechanical 14.19xx, Electrical/Electronics 14.10xx.
"""

from __future__ import annotations

import io
import os
import time
import zipfile
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
import requests

YEARS = list(range(2015, 2026))  # missing / unreleased years are skipped

FAMILIES = {"14.08": "Civil Engineering",
            "14.19": "Mechanical Engineering",
            "14.10": "Electrical & Electronics Engineering"}
# Map to OEWS occupations for the pipeline ratio (electrical + electronics combined)
OEWS_MATCH = {"Civil Engineering": ["Civil Engineers"],
              "Mechanical Engineering": ["Mechanical Engineers"],
              "Electrical & Electronics Engineering": ["Electrical Engineers", "Electronics Engineers"]}
AWARDS = {"5": "Bachelor's", "7": "Master's"}
COLORS = {"Civil Engineering": "#e36209", "Mechanical Engineering": "#8250df",
          "Electrical & Electronics Engineering": "#2da44e"}

HERE = Path(__file__).parent          # this week's folder (scripts + output)
ROOT = HERE.parent                     # repo root (shared data/)
RAW, CLEAN, OUT = ROOT / "data/raw", ROOT / "data/clean", HERE / "output"
for d in (RAW, CLEAN, OUT):
    d.mkdir(parents=True, exist_ok=True)
HEADERS = {"User-Agent": "Mozilla/5.0 (research project)"}


def download(year: int) -> Path | None:
    dest = RAW / f"C{year}_A.zip"
    if dest.exists():
        return dest
    url = f"https://nces.ed.gov/ipeds/datacenter/data/C{year}_A.zip"
    print(f"  downloading {url}")
    for attempt in range(1, 4):
        try:
            r = requests.get(url, headers=HEADERS, timeout=(30, 300))
        except requests.exceptions.RequestException as e:
            print(f"  ! connection problem ({type(e).__name__}); retry {attempt}/3")
            time.sleep(15 * attempt)
            continue
        if r.status_code == 200 and r.content[:2] == b"PK":  # real zip file
            tmp = dest.with_suffix(".part")
            tmp.write_bytes(r.content)
            tmp.rename(dest)
            time.sleep(2)
            return dest
        if r.status_code == 404 or (r.status_code == 200 and r.content[:2] != b"PK"):
            print("  ! not released yet, skipping")
            return None
        print(f"  ! NCES returned {r.status_code}; retry {attempt}/3")
        time.sleep(15 * attempt)
    return None


def read_year(path: Path, year: int) -> pd.DataFrame:
    with zipfile.ZipFile(path) as z:
        csvs = [n for n in z.namelist() if n.lower().endswith(".csv")]
        revised = [n for n in csvs if "_rv" in n.lower()]  # prefer NCES's revised file
        name = (revised or csvs)[0]
        with z.open(name) as f:
            df = pd.read_csv(io.BytesIO(f.read()), dtype=str, encoding="latin-1")
    df.columns = [c.strip().lstrip("\ufeff").upper() for c in df.columns]
    df["CIPCODE"] = df["CIPCODE"].str.strip()
    # Older files write award levels as "05", newer as "5": normalize by dropping leading zeros
    df["AWLEVEL"] = df["AWLEVEL"].str.strip().str.lstrip("0")
    df["MAJORNUM"] = df["MAJORNUM"].str.strip().str.lstrip("0")
    df = df[(df["MAJORNUM"] == "1") & (df["AWLEVEL"].isin(AWARDS))]
    df["CTOTALT"] = pd.to_numeric(df["CTOTALT"], errors="coerce").fillna(0)

    rows = []
    for aw, aw_name in AWARDS.items():
        d = df[df["AWLEVEL"] == aw]
        rows.append({"YEAR": year, "AWARD": aw_name, "FIELD": "All fields",
                     "DEGREES": d.loc[d["CIPCODE"] == "99", "CTOTALT"].sum()})
        for fam, field in FAMILIES.items():
            rows.append({"YEAR": year, "AWARD": aw_name, "FIELD": field,
                         "DEGREES": d.loc[d["CIPCODE"].str.startswith(fam), "CTOTALT"].sum()})
    return pd.DataFrame(rows)


def main():
    frames = []
    for y in YEARS:
        print(f"{y}:")
        path = download(y)
        if path:
            frames.append(read_year(path, y))
    if not frames:
        raise SystemExit("No IPEDS files downloaded. Check your connection and re-run.")
    deg = pd.concat(frames, ignore_index=True)
    deg.to_csv(CLEAN / "ipeds_engineering_degrees.csv", index=False)

    ba = deg[deg["AWARD"] == "Bachelor's"].pivot(index="YEAR", columns="FIELD", values="DEGREES")
    ma = deg[deg["AWARD"] == "Master's"].pivot(index="YEAR", columns="FIELD", values="DEGREES")
    first, last = int(ba.index.min()), int(ba.index.max())

    # ---------- Fig 8: bachelor's degrees indexed ----------
    fig, ax = plt.subplots(figsize=(10, 5.5))
    idx = ba / ba.loc[first] * 100
    ax.plot(idx.index, idx["All fields"], color="black", ls="--", lw=1.6, label="All bachelor's degrees")
    for f, c in COLORS.items():
        ax.plot(idx.index, idx[f], color=c, lw=2.4, marker="o", ms=4, label=f)
    ax.axhline(100, color="black", lw=0.6)
    ax.set_title(f"Bachelor's degrees awarded, indexed to {first} = 100 (first majors)", loc="left")
    ax.legend(frameon=False, fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.01, 0.01, "Source: NCES IPEDS Completions. Academic year ending in year shown. "
             "Author's calculations.", fontsize=8, color="grey")
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(OUT / "fig8_graduates_trend.png", dpi=200)
    plt.close(fig)

    # ---------- Fig 9: pipeline ratio = new bachelor's grads per 100 employed ----------
    nat = pd.read_csv(CLEAN / "oews_national.csv")
    emp = nat.pivot_table(index="YEAR", columns="OCC_TITLE", values="TOT_EMP")
    ratio = pd.DataFrame({f: ba[f] / emp[occs].sum(axis=1) * 100
                          for f, occs in OEWS_MATCH.items()}).dropna()
    fig, ax = plt.subplots(figsize=(10, 5))
    for f, c in COLORS.items():
        ax.plot(ratio.index, ratio[f], color=c, lw=2.4, marker="o", ms=4, label=f)
    ax.set_title("Pipeline: new bachelor's graduates per 100 employed engineers", loc="left")
    ax.set_ylim(bottom=0)
    ax.legend(frameon=False, fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.01, 0.01, "Sources: NCES IPEDS; BLS OEWS employment. Author's calculations.",
             fontsize=8, color="grey")
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(OUT / "fig9_pipeline_ratio.png", dpi=200)
    plt.close(fig)

    # ---------- Table ----------
    rows = []
    for f in list(FAMILIES.values()) + ["All fields"]:
        row = {"Field": f,
               f"Bachelor's {first}": int(ba.loc[first, f]),
               f"Bachelor's {last}": int(ba.loc[last, f]),
               "Bachelor's growth %": round((ba.loc[last, f] / ba.loc[first, f] - 1) * 100, 1),
               "Master's growth %": round((ma.loc[last, f] / ma.loc[first, f] - 1) * 100, 1)}
        if f in ratio:
            row[f"Grads per 100 employed {ratio.index.min()}"] = round(ratio[f].iloc[0], 1)
            row[f"Grads per 100 employed {ratio.index.max()}"] = round(ratio[f].iloc[-1], 1)
        rows.append(row)
    table = pd.DataFrame(rows).set_index("Field")
    table.to_csv(OUT / "table4_graduates.csv")
    pd.set_option("display.width", 180)
    print(f"\nEngineering degrees, {first}-{last}:\n")
    print(table.to_string())
    print(f"\nCharts saved to {OUT}/ (fig8, fig9)")


if __name__ == "__main__":
    main()
