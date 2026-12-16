"""
Engineering Talent Shortage Project — Step 2
Did engineering pay fall evenly, or did the top or bottom of the pay ladder move differently?

If the 75th percentile (more senior pay) fell much more than the 25th
(more junior pay), that is consistent with experienced, highly paid engineers
retiring and being replaced by younger ones (a composition effect), not
with across-the-board pay cuts.

Run AFTER 01_pull_oews.py:   python 02_wage_distribution.py
Outputs:
  output/fig4_wage_distribution.png
  output/table2_growth_by_percentile.csv
"""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd

HERE = Path(__file__).parent          # this week's folder (scripts + output)
ROOT = HERE.parent                     # repo root (shared data/)
CLEAN, OUT = ROOT / "data/clean", HERE / "output"

ENGINEERING = ["Civil Engineers", "Mechanical Engineers",
               "Electrical Engineers", "Electronics Engineers"]
PCTS = {"REAL_A_PCT25": "25th percentile (junior)",
        "REAL_A_MEDIAN": "Median",
        "REAL_A_PCT75": "75th percentile (senior)"}
COLORS = {"REAL_A_PCT25": "#2da44e", "REAL_A_MEDIAN": "#57606a", "REAL_A_PCT75": "#cf222e"}


def main():
    nat = pd.read_csv(CLEAN / "oews_national.csv")
    first, last = int(nat["YEAR"].min()), int(nat["YEAR"].max())

    # ---- Table: real growth by percentile, first year to last ----
    rows = []
    for occ in ENGINEERING + ["All Occupations"]:
        d = nat[nat["OCC_TITLE"] == occ].set_index("YEAR")
        row = {"Occupation": occ}
        for col, label in PCTS.items():
            if first in d.index and last in d.index and pd.notna(d.loc[first, col]) and pd.notna(d.loc[last, col]):
                row[label + " growth %"] = round((d.loc[last, col] / d.loc[first, col] - 1) * 100, 1)
            else:
                row[label + " growth %"] = None
        # Spread between senior and junior pay: falling = ladder compressing
        try:
            s0 = d.loc[first, "REAL_A_PCT75"] / d.loc[first, "REAL_A_PCT25"]
            s1 = d.loc[last, "REAL_A_PCT75"] / d.loc[last, "REAL_A_PCT25"]
            row[f"P75/P25 ratio {first}"] = round(s0, 2)
            row[f"P75/P25 ratio {last}"] = round(s1, 2)
        except (KeyError, ZeroDivisionError):
            pass
        rows.append(row)
    table = pd.DataFrame(rows).set_index("Occupation")
    table.to_csv(OUT / "table2_growth_by_percentile.csv")

    # ---- Chart: 2x2 panels, each percentile indexed to first year = 100 ----
    fig, axes = plt.subplots(2, 2, figsize=(11, 7.5), sharey=True)
    for ax, occ in zip(axes.flat, ENGINEERING):
        d = nat[nat["OCC_TITLE"] == occ].set_index("YEAR").sort_index()
        for col, label in PCTS.items():
            s = d[col].dropna()
            if s.empty:
                continue
            ax.plot(s.index, s / s.iloc[0] * 100, label=label, color=COLORS[col],
                    lw=2.4 if col != "REAL_A_MEDIAN" else 1.4,
                    ls="-" if col != "REAL_A_MEDIAN" else "--")
        ax.axhline(100, color="black", lw=0.6)
        ax.set_title(occ, loc="left", fontsize=11)
        ax.spines[["top", "right"]].set_visible(False)
    axes[0, 0].legend(frameon=False, fontsize=9)
    fig.suptitle(f"Real annual wage by pay percentile, indexed to {first} = 100 ({last} dollars)",
                 x=0.01, ha="left", fontsize=13)
    fig.text(0.01, 0.01, "Source: BLS OEWS; CPI-U (FRED). Author's calculations.",
             fontsize=8, color="grey")
    fig.tight_layout(rect=(0, 0.03, 1, 0.96))
    fig.savefig(OUT / "fig4_wage_distribution.png", dpi=200)
    plt.close(fig)

    # ---- Print results with a plain-English read ----
    pd.set_option("display.width", 160)
    print(f"\nReal wage growth by percentile, U.S., {first}-{last}:\n")
    print(table.to_string())
    print("\nHow to read this:")
    j, s = "25th percentile (junior) growth %", "75th percentile (senior) growth %"
    for occ in ENGINEERING:
        if occ not in table.index or pd.isna(table.loc[occ, j]) or pd.isna(table.loc[occ, s]):
            continue
        gap = table.loc[occ, s] - table.loc[occ, j]
        if gap < -3:
            note = "senior pay fell more -> consistent with retirements/composition"
        elif gap > 3:
            note = "junior pay fell more -> entry-level pay squeezed"
        else:
            note = "roughly even decline -> looks like broad real pay erosion"
        print(f"  {occ:24s} senior minus junior: {gap:+.1f} pts  ({note})")
    print(f"\nChart saved to {OUT / 'fig4_wage_distribution.png'}")


if __name__ == "__main__":
    main()
