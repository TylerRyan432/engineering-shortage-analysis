"""
Week 01 robustness checks
=========================
Responds to three reviewer objections to the week 01 finding:

  R1. "Your periods don't line up."  -> Split the wage change into 2015-19, 2019-22, 2022-25,
      in real AND nominal terms, to see WHEN engineering pay fell relative to the demand surge.
  R2. "All workers is the wrong benchmark."  -> Compare engineers with professions that need a
      similar education (accountants, architects, financial analysts, chemists, management analysts).
  R3. "Postings are not demand."  -> Compare growth in Indeed postings with growth in actual
      BLS employment, discipline by discipline.

Run AFTER 01_pull_oews.py and 03_postings.py (uses their downloads in data/raw and data/clean):
    python 01-engineering-shortage/robustness/robustness_checks.py
"""

from __future__ import annotations

import io
import re
import zipfile
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
RAW, CLEAN, OUT = ROOT / "data/raw", ROOT / "data/clean", HERE / "output"
OUT.mkdir(parents=True, exist_ok=True)

ENGINEERS = {"17-2051": "Civil engineers", "17-2141": "Mechanical engineers",
             "17-2071": "Electrical engineers", "17-2072": "Electronics engineers"}
COMPARATORS = {"13-2011": "Accountants & auditors", "17-1011": "Architects",
               "13-2051": "Financial analysts", "19-2031": "Chemists",
               "13-1111": "Management analysts"}
BENCH = {"00-0000": "All occupations"}
CODES = {**ENGINEERS, **COMPARATORS, **BENCH}
PERIODS = [(2015, 2019), (2019, 2022), (2022, 2025)]
INDEED_MATCH = {"Civil Engineering": "17-2051", "Mechanical Engineering": "17-2141",
                "Electrical Engineering": "17-2071"}
ENG_COLOR, COMP_COLOR, ALL_COLOR = "#1f6feb", "#cf7b2e", "#8c959f"


# ---------------------------------------------------------------------------
# DATA
# ---------------------------------------------------------------------------
def read_national(year: int) -> pd.DataFrame | None:
    path = RAW / f"oesm{str(year)[-2:]}nat.zip"
    if not path.exists():
        return None
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist()
                    if re.search("national", Path(n).name, re.I) and n.lower().endswith((".xlsx", ".xls")))
        df = pd.read_excel(io.BytesIO(z.read(name)), dtype=str)
    df.columns = [c.strip().upper() for c in df.columns]
    df = df.rename(columns={"OCC_GROUP": "O_GROUP"})
    if "O_GROUP" in df:  # national files repeat codes at several aggregation levels
        df = df[df["O_GROUP"].str.lower().isin(["detailed", "total", "major"]) | df["O_GROUP"].isna()]
    df = df[df["OCC_CODE"].isin(CODES)].drop_duplicates("OCC_CODE")
    out = pd.DataFrame({"YEAR": year, "OCC_CODE": df["OCC_CODE"],
                        "TOT_EMP": pd.to_numeric(df["TOT_EMP"].str.replace(",", ""), errors="coerce"),
                        "A_MEDIAN": pd.to_numeric(df["A_MEDIAN"].str.replace(",", ""), errors="coerce")})
    return out


def deflator() -> pd.Series:
    """CPI factor to latest-year dollars, recovered from 01_pull_oews.py's output (real / nominal)."""
    n = pd.read_csv(CLEAN / "oews_national.csv")
    a = n[n["OCC_CODE"] == "00-0000"].set_index("YEAR")
    return a["REAL_A_MEDIAN"] / a["A_MEDIAN"]


def load() -> pd.DataFrame:
    frames = [f for y in range(2015, 2026) if (f := read_national(y)) is not None]
    d = pd.concat(frames, ignore_index=True)
    d["TITLE"] = d["OCC_CODE"].map(CODES)
    d["GROUP"] = d["OCC_CODE"].map(lambda c: "Engineers" if c in ENGINEERS
                                   else "Comparable professions" if c in COMPARATORS else "All occupations")
    d["REAL_A_MEDIAN"] = d["A_MEDIAN"] * d["YEAR"].map(deflator())
    return d


def pct(a, b):
    return (b / a - 1) * 100


# ---------------------------------------------------------------------------
# R1 + R2: timing and comparison group
# ---------------------------------------------------------------------------
def r1_r2(d: pd.DataFrame):
    real = d.pivot_table(index="TITLE", columns="YEAR", values="REAL_A_MEDIAN")
    nom = d.pivot_table(index="TITLE", columns="YEAR", values="A_MEDIAN")
    first, last = int(real.columns.min()), int(real.columns.max())
    rows = []
    for title in real.index:
        row = {"Occupation": title, "Group": d.loc[d["TITLE"] == title, "GROUP"].iloc[0]}
        for a, b in PERIODS:
            if a in real.columns and b in real.columns:
                row[f"Real {a}-{b} %"] = pct(real.loc[title, a], real.loc[title, b])
        row[f"Real {first}-{last} %"] = pct(real.loc[title, first], real.loc[title, last])
        row[f"Nominal {first}-{last} %"] = pct(nom.loc[title, first], nom.loc[title, last])
        rows.append(row)
    t = pd.DataFrame(rows).set_index("Occupation").sort_values(["Group", f"Real {first}-{last} %"])
    t.round(1).to_csv(OUT / "table_r1_r2_wage_change_by_period.csv")

    # Group averages (simple mean across occupations in each group)
    g = t.drop(columns="Group").groupby(t["Group"]).mean().round(1)
    g.to_csv(OUT / "table_r1_r2_group_averages.csv")

    # Chart: real change by period, three groups side by side
    cols = [c for c in g.columns if c.startswith("Real") and c != f"Real {first}-{last} %"]
    order = ["Engineers", "Comparable professions", "All occupations"]
    colors = {"Engineers": ENG_COLOR, "Comparable professions": COMP_COLOR, "All occupations": ALL_COLOR}
    fig, ax = plt.subplots(figsize=(9.5, 5))
    w = 0.26
    for i, grp in enumerate(order):
        vals = g.loc[grp, cols]
        xs = [j + (i - 1) * w for j in range(len(cols))]
        bars = ax.bar(xs, vals, width=w, color=colors[grp], label=grp)
        for x, v in zip(xs, vals):
            ax.text(x, v + (0.4 if v >= 0 else -0.4), f"{v:+.1f}", ha="center",
                    va="bottom" if v >= 0 else "top", fontsize=8.5)
    ax.axhline(0, color="black", lw=0.8)
    ax.set_ylim(g[cols].min().min() - 2, g[cols].max().max() + 2)
    ax.set_xticks(range(len(cols)))
    ax.set_xticklabels([c.replace("Real ", "").replace(" %", "") for c in cols])
    ax.set_ylabel("Real median wage change (%)")
    ax.set_title("When did engineering pay fall? Real median wage change by period", loc="left", fontsize=12)
    ax.legend(frameon=False, fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.01, 0.01, "Engineers = civil, mechanical, electrical, electronics. Comparable = accountants, architects, "
             "financial analysts, chemists, management analysts. Simple averages. Source: BLS OEWS; CPI-U.",
             fontsize=7.5, color="grey")
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(OUT / "fig_r1_r2_wage_change_by_period.png", dpi=200)
    plt.close(fig)
    return t, g, first, last


# ---------------------------------------------------------------------------
# R3: postings vs. employment
# ---------------------------------------------------------------------------
def r3(d: pd.DataFrame):
    path = RAW / "indeed_job_postings_by_sector_US.csv"
    if not path.exists():
        print("  ! Indeed sector file missing: run 03_postings.py first. Skipping R3.")
        return None
    s = pd.read_csv(path, parse_dates=["date"])
    s = s[(s["variable"] == "total postings") & s["display_name"].isin(INDEED_MATCH)]
    post = s.groupby(["display_name", s["date"].dt.year])["indeed_job_postings_index"].mean()
    emp = d.pivot_table(index="OCC_CODE", columns="YEAR", values="TOT_EMP")
    last = int(min(emp.columns.max(), post.index.get_level_values(1).max()))
    rows = []
    for sector, code in INDEED_MATCH.items():
        p = post.loc[sector, last]                         # Feb 2020 = 100
        e = pct(emp.loc[code, 2020], emp.loc[code, last])  # May 2020 -> May latest
        quadrant = ("Postings up, employment up: real expansion" if p > 105 and e > 3 else
                    "Postings up, employment flat: hard to fill, or postings overstate openings" if p > 105 else
                    "Postings flat or down")
        rows.append({"Occupation": ENGINEERS[code], f"Postings {last} avg (Feb 2020=100)": round(p, 1),
                     f"Postings change vs Feb 2020 %": round(p - 100, 1),
                     f"Employment change 2020-{last} %": round(e, 1),
                     "Employment 2020": int(emp.loc[code, 2020]), f"Employment {last}": int(emp.loc[code, last]),
                     "Reading": quadrant})
    t = pd.DataFrame(rows).set_index("Occupation")
    t.to_csv(OUT / "table_r3_postings_vs_employment.csv")

    fig, ax = plt.subplots(figsize=(8.5, 4.2))
    y = range(len(t))
    ax.barh([i + 0.18 for i in y], t["Postings change vs Feb 2020 %"], height=0.34, color=ENG_COLOR, label="Job postings")
    ax.barh([i - 0.18 for i in y], t[f"Employment change 2020-{last} %"], height=0.34, color=ALL_COLOR, label="Employment")
    for i, (pv, ev) in enumerate(zip(t["Postings change vs Feb 2020 %"], t[f"Employment change 2020-{last} %"])):
        ax.text(pv + 1, i + 0.18, f"{pv:+.0f}%", va="center", fontsize=9)
        ax.text(max(ev, 0) + 1, i - 0.18, f"{ev:+.0f}%", va="center", fontsize=9)
    ax.set_yticks(list(y))
    ax.set_yticklabels(t.index)
    ax.axvline(0, color="black", lw=0.8)
    ax.set_title(f"Postings grew far faster than employment (2020 to {last})", loc="left", fontsize=12)
    ax.legend(frameon=False, fontsize=9, loc="lower right")
    ax.set_xticks([])
    ax.spines[["top", "right", "bottom"]].set_visible(False)
    fig.text(0.01, 0.01, f"Postings: Indeed Hiring Lab, {last} average vs Feb 1, 2020. Employment: BLS OEWS, May 2020 to May {last}.",
             fontsize=7.5, color="grey")
    fig.tight_layout(rect=(0, 0.05, 1, 1))
    fig.savefig(OUT / "fig_r3_postings_vs_employment.png", dpi=200)
    plt.close(fig)
    return t


def main():
    d = load()
    t, g, first, last = r1_r2(d)
    pd.set_option("display.width", 180)
    print("R1/R2. Real median wage change by period (%):\n")
    print(t.round(1).to_string())
    print("\nGroup averages:\n")
    print(g.to_string())
    r = r3(d)
    if r is not None:
        print("\nR3. Postings vs employment:\n")
        print(r.drop(columns="Reading").to_string())
        for occ, reading in r["Reading"].items():
            print(f"  {occ}: {reading}")
    print(f"\nSaved to {OUT}/")


if __name__ == "__main__":
    main()
