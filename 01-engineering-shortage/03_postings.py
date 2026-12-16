"""
Engineering Talent Shortage Project — Step 3: the demand side
Indeed Hiring Lab job postings (free, CC BY 4.0) vs. BLS wages.

Question: if employers are posting far more engineering jobs than before
the pandemic, why did real engineering pay fall?

Run AFTER 01_pull_oews.py:   python 03_postings.py
Outputs:
  data/raw/indeed_*.csv                     cached Indeed data
  output/fig5_postings_trend.png            engineering postings vs. all jobs & software
  output/fig6_postings_ranking.png          where engineering ranks among all 47 sectors today
  output/fig7_postings_vs_wages.png         the puzzle: postings up, real wages down
  output/table3_postings_vs_wages.csv

Data note: Indeed's index = seasonally adjusted postings, Feb 1 2020 = 100.
It measures change vs. each sector's own pre-pandemic level, not the number of jobs.
"""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
import requests

HERE = Path(__file__).parent          # this week's folder (scripts + output)
ROOT = HERE.parent                     # repo root (shared data/)
RAW, CLEAN, OUT = ROOT / "data/raw", ROOT / "data/clean", HERE / "output"
for d in (RAW, OUT):
    d.mkdir(parents=True, exist_ok=True)

BASE = "https://raw.githubusercontent.com/hiring-lab/job_postings_tracker/master/US"
FILES = {"sector": "job_postings_by_sector_US.csv",
         "aggregate": "aggregate_job_postings_US.csv"}

# Indeed sector  ->  BLS OEWS occupation
MATCH = {"Civil Engineering": "Civil Engineers",
         "Mechanical Engineering": "Mechanical Engineers",
         "Electrical Engineering": "Electrical Engineers"}
ENG_COLORS = {"Civil Engineering": "#e36209", "Mechanical Engineering": "#8250df",
              "Electrical Engineering": "#2da44e", "Industrial Engineering": "#0969da"}


def load(name: str, refresh: bool = True) -> pd.DataFrame:
    """Download the latest Indeed file (updated weekly); fall back to the cached copy."""
    path = RAW / f"indeed_{FILES[name]}"
    if refresh:
        try:
            # requests ships its own SSL certificates (pandas' downloader can fail on macOS Python)
            r = requests.get(f"{BASE}/{FILES[name]}", timeout=(30, 120))
            r.raise_for_status()
            path.write_bytes(r.content)
        except Exception as e:  # offline or GitHub hiccup
            print(f"  ! could not refresh {name} ({type(e).__name__}); using cached copy")
    if not path.exists():
        raise SystemExit(f"No copy of {FILES[name]} yet. Check your internet connection and re-run.")
    return pd.read_csv(path, parse_dates=["date"])


def main():
    print("Loading Indeed postings data...")
    sec = load("sector")
    sec = sec[sec["variable"] == "total postings"]
    agg = load("aggregate")
    agg = agg[agg["variable"] == "total postings"].set_index("date")["indeed_job_postings_index_SA"]
    latest = sec["date"].max()

    wide = sec.pivot(index="date", columns="display_name", values="indeed_job_postings_index")
    monthly = wide.resample("MS").mean()
    agg_m = agg.resample("MS").mean()

    # ---------- Fig 5: trend ----------
    fig, ax = plt.subplots(figsize=(10, 5.5))
    ax.plot(agg_m.index, agg_m, color="black", lw=1.6, ls="--", label="All jobs")
    ax.plot(monthly.index, monthly["Software Development"], color="#8c959f", lw=1.6, ls=":",
            label="Software Development (for contrast)")
    for s, c in ENG_COLORS.items():
        ax.plot(monthly.index, monthly[s], color=c, lw=2.4, label=s)
    ax.axhline(100, color="black", lw=0.6)
    ax.set_title("Job postings since the pandemic (Feb 1, 2020 = 100, seasonally adjusted)", loc="left")
    ax.legend(frameon=False, fontsize=9, ncol=2)
    ax.spines[["top", "right"]].set_visible(False)
    fig.text(0.01, 0.01, "Source: Indeed Hiring Lab (CC BY 4.0). Author's calculations.", fontsize=8, color="grey")
    fig.tight_layout(rect=(0, 0.03, 1, 1))
    fig.savefig(OUT / "fig5_postings_trend.png", dpi=200)
    plt.close(fig)

    # ---------- Fig 6: ranking of all sectors, latest reading ----------
    last = wide.loc[latest].dropna().sort_values()
    fig, ax = plt.subplots(figsize=(9, 11))
    colors = [ENG_COLORS.get(s, "#d0d7de") for s in last.index]
    ax.barh(last.index, last.values, color=colors)
    ax.axvline(100, color="black", lw=0.8)
    ax.axvline(agg.loc[:latest].iloc[-1], color="black", lw=0.8, ls="--")
    ax.set_title(f"Postings vs. pre-pandemic level, all {len(last)} sectors\n"
                 f"({latest:%b %d, %Y}; 100 = Feb 2020; dashed = all jobs)", loc="left")
    ax.tick_params(axis="y", labelsize=8)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig6_postings_ranking.png", dpi=200)
    plt.close(fig)
    rank = {s: int((last.rank(ascending=False))[s]) for s in ENG_COLORS}

    # ---------- Fig 7 + table: postings vs. real wages, annual, 2020 = 100 ----------
    nat = pd.read_csv(CLEAN / "oews_national.csv")
    wages = nat.pivot_table(index="YEAR", columns="OCC_TITLE", values="REAL_A_MEDIAN")
    annual_post = wide.groupby(wide.index.year).mean()
    years = [y for y in wages.index if y >= 2020 and y in annual_post.index]
    rows = []
    fig, axes = plt.subplots(1, len(MATCH), figsize=(13, 4.8), sharey=True)
    for ax, (indeed, bls) in zip(axes, MATCH.items()):
        p = annual_post.loc[years, indeed]
        w = wages.loc[years, bls] / wages.loc[2020, bls] * 100
        ax.plot(years, p, marker="o", color=ENG_COLORS[indeed], lw=2.4, label="Job postings")
        ax.plot(years, w, marker="s", color="#57606a", lw=2.0, ls="--", label="Real median wage")
        ax.axhline(100, color="black", lw=0.6)
        ax.set_title(bls, loc="left", fontsize=11)
        ax.spines[["top", "right"]].set_visible(False)
        rows.append({"Occupation": bls,
                     f"Avg postings index {years[-1]} (Feb 2020=100)": round(p.iloc[-1], 1),
                     "Peak postings index": round(p.max(), 1),
                     "Peak year": int(p.idxmax()),
                     f"Real median wage {years[-1]} (2020=100)": round(w.iloc[-1], 1),
                     f"Latest postings rank (of {len(last)})": rank[indeed]})
    axes[0].legend(frameon=False, fontsize=9)
    fig.suptitle("Employers posted far more engineering jobs, but real pay didn't follow\n"
                 "(postings: Feb 2020 = 100; real median wage: May 2020 = 100)",
                 x=0.01, ha="left", fontsize=13)
    fig.text(0.01, 0.01, "Sources: Indeed Hiring Lab (annual avg. of daily index); BLS OEWS (May); CPI-U. "
             "Author's calculations.", fontsize=8, color="grey")
    fig.tight_layout(rect=(0, 0.04, 1, 0.90))
    fig.savefig(OUT / "fig7_postings_vs_wages.png", dpi=200)
    plt.close(fig)

    table = pd.DataFrame(rows).set_index("Occupation")
    table.to_csv(OUT / "table3_postings_vs_wages.csv")
    pd.set_option("display.width", 160)
    print(f"\nLatest Indeed reading: {latest:%Y-%m-%d}. All jobs: {agg.loc[:latest].iloc[-1]:.0f}\n")
    print("Engineering postings rank among all sectors (1 = biggest growth since Feb 2020):")
    for s, r in sorted(rank.items(), key=lambda x: x[1]):
        print(f"  #{r:<3d} {s:24s} {last[s]:.0f}")
    print("\nPostings vs. real wages:\n")
    print(table.to_string())
    print(f"\nCharts saved to {OUT}/ (fig5, fig6, fig7)")


if __name__ == "__main__":
    main()
