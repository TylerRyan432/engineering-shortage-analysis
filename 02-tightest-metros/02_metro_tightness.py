"""
Week 02: Where is engineering hiring pressure highest?
=========================================================
The question a search consultant gets: "Is it just us, or is it hard to hire engineers here?"

For every U.S. metro with 1,000+ civil, mechanical, electrical and electronics engineers,
this script builds a tightness index from three free signals:

  1. Pay premium:      engineer pay relative to ALL local workers, vs. the same ratio nationally
                       (this removes cost of living: San Jose pays everyone more, not just engineers)
  2. Pay momentum:     real median pay growth, 2019 -> latest year (employers bidding up pay)
  3. Hiring momentum:  Indeed job postings for ALL jobs in the metro (Feb 2020 = 100)

Each signal is turned into a z-score across metros and averaged. Higher = tighter.

Optional: fill in openings_template.csv with live job-board counts (see README) and the
script adds "openings per 100 employed engineers", the most direct tightness measure.

Run AFTER 01-engineering-shortage/01_pull_oews.py (uses data/clean/oews_metro.csv):
    python 02-tightest-metros/02_metro_tightness.py
"""

from __future__ import annotations

import io
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
import requests

HERE = Path(__file__).parent
ROOT = HERE.parent
RAW, CLEAN, OUT = ROOT / "data/raw", ROOT / "data/clean", HERE / "output"
for d in (RAW, OUT):
    d.mkdir(parents=True, exist_ok=True)

ENGINEERING = {"17-2051": "Civil", "17-2141": "Mechanical",
               "17-2071": "Electrical", "17-2072": "Electronics"}
MIN_ENGINEERS = 1000          # metros smaller than this are too noisy to rank
BASE_YEAR = 2019              # pre-pandemic, avoids the 2020-21 composition swings
FOCUS_METRO = "41740"         # San Diego-Chula Vista-Carlsbad, CA
TEMPLATE = HERE / "openings_template.csv"

INDEED_METRO = ("https://raw.githubusercontent.com/hiring-lab/job_postings_tracker/"
                "master/US/metro_job_postings_us.csv")
CENSUS_POP = ("https://api.census.gov/data/{year}/acs/acs1?get=NAME,B01003_001E"
              "&for=metropolitan%20statistical%20area/micropolitan%20statistical%20area:*")

ACCENT, GREY = "#1f6feb", "#afb8c1"


# ---------------------------------------------------------------------------
# DATA
# ---------------------------------------------------------------------------
def load_oews() -> pd.DataFrame:
    m = pd.read_csv(CLEAN / "oews_metro.csv", dtype={"AREA": str})
    m["AREA"] = m["AREA"].str.zfill(5)
    return m


def load_indeed_metro() -> pd.DataFrame:
    path = RAW / "indeed_metro_job_postings_us.csv"
    try:
        r = requests.get(INDEED_METRO, timeout=(30, 120))
        r.raise_for_status()
        path.write_bytes(r.content)
    except Exception as e:
        print(f"  ! could not refresh Indeed metro data ({type(e).__name__}); using cached copy")
    if not path.exists():
        raise SystemExit("No Indeed metro data yet. Check your internet connection and re-run.")
    d = pd.read_csv(path, parse_dates=["date"], dtype={"cbsa_code": str})
    d["cbsa_code"] = d["cbsa_code"].str.zfill(5)
    latest = d["date"].max()
    recent = d[d["date"] > latest - pd.Timedelta(days=91)]       # last ~13 weeks
    year_ago = d[(d["date"] <= latest - pd.Timedelta(days=365)) &
                 (d["date"] > latest - pd.Timedelta(days=456))]
    out = recent.groupby("cbsa_code")["indeed_job_postings_index"].mean().rename("postings_index").to_frame()
    out["postings_yoy_pts"] = out["postings_index"] - year_ago.groupby("cbsa_code")["indeed_job_postings_index"].mean()
    out.attrs["latest"] = latest
    return out


def load_population() -> pd.Series | None:
    """Metro population from the Census ACS 1-year API (no key needed). Optional."""
    path = RAW / "census_metro_population.csv"
    for year in (2024, 2023):
        try:
            r = requests.get(CENSUS_POP.format(year=year), timeout=(20, 60))
            r.raise_for_status()
            rows = r.json()
            pop = pd.DataFrame(rows[1:], columns=rows[0])
            pop = pop.rename(columns={"B01003_001E": "population",
                                      "metropolitan statistical area/micropolitan statistical area": "cbsa"})
            pop["population"] = pd.to_numeric(pop["population"], errors="coerce")
            pop[["cbsa", "population"]].to_csv(path, index=False)
            print(f"  population: Census ACS {year}")
            break
        except Exception:
            continue
    if not path.exists():
        print("  ! Census population unavailable; skipping per-resident measures")
        return None
    pop = pd.read_csv(path, dtype={"cbsa": str})
    return pop.set_index(pop["cbsa"].str.zfill(5))["population"]


# ---------------------------------------------------------------------------
# BUILD THE METRO TABLE
# ---------------------------------------------------------------------------
def build_table() -> tuple[pd.DataFrame, int]:
    m = load_oews()
    nat = pd.read_csv(CLEAN / "oews_national.csv")
    latest = int(m["YEAR"].max())

    eng = m[m["OCC_CODE"].isin(ENGINEERING)].copy()
    eng["DISC"] = eng["OCC_CODE"].map(ENGINEERING)
    nat_med = nat[nat["OCC_CODE"].isin(ENGINEERING)].set_index(["YEAR", "OCC_CODE"])["REAL_A_MEDIAN"]

    # Cost-of-living-adjusted premium: (engineer pay / all-worker pay locally) vs. the same ratio nationally
    nat_all = nat[nat["OCC_CODE"] == "00-0000"].set_index("YEAR")["REAL_A_MEDIAN"]
    metro_all = m[(m["OCC_CODE"] == "00-0000") & (m["YEAR"] == latest)].set_index("AREA")["REAL_A_MEDIAN"]
    now = eng[eng["YEAR"] == latest].copy()
    now["raw_premium"] = now["REAL_A_MEDIAN"] / now.apply(lambda r: nat_med.get((latest, r["OCC_CODE"])), axis=1)
    local_ratio = now["REAL_A_MEDIAN"] / now["AREA"].map(metro_all)
    nat_ratio = now["OCC_CODE"].map(lambda c: nat_med.get((latest, c))) / nat_all.get(latest)
    now["premium"] = local_ratio / nat_ratio

    base = eng[eng["YEAR"] == BASE_YEAR].set_index(["AREA", "OCC_CODE"])["REAL_A_MEDIAN"]
    now["growth"] = now.apply(lambda r: r["REAL_A_MEDIAN"] / base.get((r["AREA"], r["OCC_CODE"]), float("nan")) - 1, axis=1)

    def wavg(g, col):
        g = g.dropna(subset=[col, "TOT_EMP"])
        return (g[col] * g["TOT_EMP"]).sum() / g["TOT_EMP"].sum() if len(g) else float("nan")

    rows = []
    for area, g in now.groupby("AREA"):
        row = {"cbsa": area, "metro": g["AREA_TITLE"].iloc[0],
               "engineers": g["TOT_EMP"].sum(min_count=1),
               "eng_per_1000_jobs": g["JOBS_1000"].sum(min_count=1),
               "pay_vs_national_pct": (wavg(g, "raw_premium") - 1) * 100,
               "pay_premium_pct": (wavg(g, "premium") - 1) * 100,
               f"real_pay_growth_{BASE_YEAR}_{latest}_pct": wavg(g, "growth") * 100}
        for code, disc in ENGINEERING.items():
            row[f"{disc.lower()}_engineers"] = g.loc[g["OCC_CODE"] == code, "TOT_EMP"].sum(min_count=1)
            row[f"{disc.lower()}_median_pay"] = g.loc[g["OCC_CODE"] == code, "A_MEDIAN"].sum(min_count=1)
        rows.append(row)
    t = pd.DataFrame(rows).set_index("cbsa")
    t = t[t["engineers"] >= MIN_ENGINEERS]

    post = load_indeed_metro()
    t = t.join(post, how="left")
    t.attrs["postings_date"] = post.attrs["latest"]

    pop = load_population()
    if pop is not None:
        t["population"] = pop.reindex(t.index)
        t["engineers_per_10k_residents"] = t["engineers"] / t["population"] * 10_000

    # Tightness index: average z-score of the three signals (needs all three)
    growth_col = f"real_pay_growth_{BASE_YEAR}_{latest}_pct"
    sig = t[["pay_premium_pct", growth_col, "postings_index"]]
    z = (sig - sig.mean()) / sig.std()
    t["tightness_index"] = z.mean(axis=1, skipna=False)
    t = t.sort_values("tightness_index", ascending=False)
    t["rank"] = range(1, len(t) + 1)
    return t, latest


def add_openings(t: pd.DataFrame) -> pd.DataFrame:
    """Write a template for manual job-board counts the first time; use it once filled."""
    if not TEMPLATE.exists():
        top = t.sort_values("engineers", ascending=False).head(30)
        tmpl = pd.DataFrame({"cbsa": top.index, "metro": top["metro"].values,
                             "civil_openings": "", "mechanical_openings": "",
                             "electrical_openings": "", "search_date": "", "source": ""})
        tmpl.to_csv(TEMPLATE, index=False)
        print(f"\n  Created {TEMPLATE.name}: fill in job-board counts to add openings per engineer.")
        return t
    o = pd.read_csv(TEMPLATE, dtype={"cbsa": str})
    o["cbsa"] = o["cbsa"].str.zfill(5)
    cols = ["civil_openings", "mechanical_openings", "electrical_openings"]
    for c in cols:
        o[c] = pd.to_numeric(o[c], errors="coerce")
    o = o.dropna(subset=cols, how="all").set_index("cbsa")
    if o.empty:
        print(f"\n  {TEMPLATE.name} is still blank; fill it in to add openings per engineer.")
        return t
    t = t.join(o[cols + ["search_date"]], how="left")
    t["openings"] = t[cols].sum(axis=1, min_count=1)
    elec = t["electrical_engineers"].fillna(0) + t["electronics_engineers"].fillna(0)
    t["openings_per_100_engineers"] = t["openings"] / t["engineers"] * 100
    t["civil_openings_per_100"] = t["civil_openings"] / t["civil_engineers"] * 100
    t["mechanical_openings_per_100"] = t["mechanical_openings"] / t["mechanical_engineers"] * 100
    t["electrical_openings_per_100"] = t["electrical_openings"] / elec.where(elec > 0) * 100
    print(f"\n  Openings counts found for {t['openings'].notna().sum()} metros.")
    return t


# ---------------------------------------------------------------------------
# CHARTS
# ---------------------------------------------------------------------------
def short(name: str) -> str:
    """'San Diego-Chula Vista-Carlsbad, CA' -> 'San Diego, CA'"""
    city, _, state = name.partition(", ")
    return f"{city.split('-')[0]}, {state.split('-')[0]}"


def fig_ranking(t: pd.DataFrame, latest: int, n: int = 20):
    d = t.head(n).iloc[::-1]
    colors = [ACCENT if i == FOCUS_METRO else GREY for i in d.index]
    fig, ax = plt.subplots(figsize=(9, 7.5))
    ax.barh([short(x) for x in d["metro"]], d["tightness_index"], color=colors)
    ax.axvline(0, color="black", lw=0.6)
    ax.set_title(f"Engineering labor market pressure index: top {n} of {len(t)} metros\n"
                 f"Index = avg. z-score of: engineer pay premium (cost-of-living adjusted),\n"
                 f"real pay growth {BASE_YEAR}–{latest}, and hiring momentum",
                 loc="left", fontsize=11)
    ax.set_xlabel("Pressure index (0 = average metro)")
    ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.01, 0.01, "Sources: BLS OEWS; Indeed Hiring Lab; CPI-U. Civil, mechanical, electrical & "
             "electronics engineers. Author's calculations.", fontsize=7.5, color="grey")
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(OUT / "fig1_tightness_ranking.png", dpi=200)
    plt.close(fig)


def fig_scatter(t: pd.DataFrame, latest: int):
    growth_col = f"real_pay_growth_{BASE_YEAR}_{latest}_pct"
    d = t.dropna(subset=["eng_per_1000_jobs", growth_col])
    fig, ax = plt.subplots(figsize=(10, 6.5))
    sizes = d["engineers"] / d["engineers"].max() * 900 + 15
    colors = [ACCENT if i == FOCUS_METRO else GREY for i in d.index]
    ax.scatter(d["eng_per_1000_jobs"], d[growth_col], s=sizes, c=colors, alpha=0.7, edgecolors="white", lw=0.6)
    ax.axhline(0, color="black", lw=0.6)
    label = set(d.nlargest(10, "engineers").index) | {FOCUS_METRO}
    for i in label & set(d.index):
        ax.annotate(short(d.loc[i, "metro"]), (d.loc[i, "eng_per_1000_jobs"], d.loc[i, growth_col]),
                    xytext=(6, 4), textcoords="offset points", fontsize=8.5,
                    fontweight="bold" if i == FOCUS_METRO else "normal")
    ax.set_xlabel("Engineers per 1,000 jobs (how engineering-heavy the metro is)")
    ax.set_ylabel(f"Real median pay growth, {BASE_YEAR}–{latest} (%)")
    ax.set_title("Engineering-heavy metros vs. where engineer pay is rising (bubble = engineers employed)",
                 loc="left", fontsize=11)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig2_concentration_vs_pay_growth.png", dpi=200)
    plt.close(fig)


def fig_openings(t: pd.DataFrame):
    if "openings_per_100_engineers" not in t:
        return
    d = t.dropna(subset=["openings_per_100_engineers"]).sort_values("openings_per_100_engineers").tail(20)
    colors = [ACCENT if i == FOCUS_METRO else GREY for i in d.index]
    fig, ax = plt.subplots(figsize=(9, 7))
    ax.barh([short(x) for x in d["metro"]], d["openings_per_100_engineers"], color=colors)
    ax.set_title("Open engineering roles per 100 employed engineers", loc="left", fontsize=11)
    ax.set_xlabel("Openings per 100 engineers (job-board counts / BLS employment)")
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig3_openings_per_engineer.png", dpi=200)
    plt.close(fig)


# ---------------------------------------------------------------------------
def main():
    print("Building metro table...")
    t, latest = build_table()
    t = add_openings(t)
    t.round(2).to_csv(OUT / "table_metro_tightness.csv")
    fig_ranking(t, latest)
    fig_scatter(t, latest)
    fig_openings(t)

    growth_col = f"real_pay_growth_{BASE_YEAR}_{latest}_pct"
    show = t[["metro", "engineers", "pay_vs_national_pct", "pay_premium_pct", growth_col, "postings_index", "tightness_index"]].copy()
    show["metro"] = show["metro"].map(short)
    show.columns = ["Metro", "Engineers", "Pay vs US %", "Premium vs local %", f"Real pay growth {BASE_YEAR}-{latest} %",
                    "Postings (Feb20=100)", "Pressure"]
    pd.set_option("display.width", 160)
    print(f"\n{len(t)} metros with {MIN_ENGINEERS:,}+ engineers. Indeed data through "
          f"{t.attrs['postings_date']:%Y-%m-%d}.\n\nTop 15 by pressure index:\n")
    print(show.head(15).round(1).to_string(index=False))
    if FOCUS_METRO in t.index:
        r = t.loc[FOCUS_METRO]
        print(f"\nSan Diego: rank #{int(r['rank'])} of {len(t)} | {int(r['engineers']):,} engineers | "
              f"pay vs U.S. {r['pay_vs_national_pct']:+.1f}% | premium vs local workers {r['pay_premium_pct']:+.1f}% | real pay growth {r[growth_col]:+.1f}% | "
              f"postings index {r['postings_index']:.0f}")
    print(f"\nSaved table and charts to {OUT}/")


if __name__ == "__main__":
    main()
