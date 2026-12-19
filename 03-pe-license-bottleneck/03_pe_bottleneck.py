"""
Week 03: The PE license bottleneck
==================================
The question I get asked: "Why can't we find a PE?"

Compares how many people pass the civil engineering licensing exams (NCEES FE and PE)
each year with how many civil engineering openings BLS projects each year.

NCEES publishes exam statistics only as PDF reports, so the figures are entered by hand
in ncees_civil_exam_stats.csv, with the source of every row. Update that file each year
when NCEES releases its "Squared" report.

Run:  python 03-pe-license-bottleneck/03_pe_bottleneck.py
"""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE.parent
CLEAN, OUT = ROOT / "data/clean", HERE / "output"
OUT.mkdir(parents=True, exist_ok=True)

# BLS Employment Projections 2024-34: "About 23,600 openings for civil engineers are
# projected each year, on average, over the decade." (Occupational Outlook Handbook)
BLS_ANNUAL_OPENINGS = 23_600
BLS_SOURCE = "https://www.bls.gov/ooh/architecture-and-engineering/civil-engineers.htm"
LATEST_FY = "2024-25"
EARLY_FY = "2016-17"

ACCENT, GREY, LIGHT = "#1f6feb", "#8c959f", "#d0d7de"


def passers(d: pd.DataFrame) -> tuple[float, float]:
    first = (d["first_time_volume"] * d["first_time_pass_rate"]).sum()
    repeat = (d["repeat_volume"].fillna(0) * d["repeat_pass_rate"].fillna(0)).sum()
    return first, repeat


def civil_bachelors(year: int = 2024) -> tuple[int, int]:
    path = CLEAN / "ipeds_engineering_degrees.csv"
    if path.exists():
        d = pd.read_csv(path)
        d = d[(d["AWARD"] == "Bachelor's") & (d["FIELD"] == "Civil Engineering")].set_index("YEAR")["DEGREES"]
        year = int(d.index.max())
        return year, int(d.loc[year])
    return 2024, 13_599  # IPEDS 2024, from week 01


def main():
    s = pd.read_csv(HERE / "ncees_civil_exam_stats.csv")
    pe_now = s[(s["exam"] == "PE") & (s["fiscal_year"] == LATEST_FY)]
    pe_then = s[(s["exam"] == "PE") & (s["fiscal_year"] == EARLY_FY)]
    fe_now = s[(s["exam"] == "FE") & (s["fiscal_year"] == LATEST_FY)]

    pe_first, pe_repeat = passers(pe_now)
    pe_total = pe_first + pe_repeat
    fe_first, fe_repeat = passers(fe_now)
    then_first, _ = passers(pe_then)
    grad_year, grads = civil_bachelors()

    # ---------- Fig 1: the pipeline vs. openings ----------
    stages = [
        (f"Civil engineering\nbachelor's degrees ({grad_year})", grads, LIGHT),
        (f"Passed the FE Civil exam\n(FY {LATEST_FY})", fe_first + fe_repeat, LIGHT),
        (f"Passed a PE Civil exam\n(FY {LATEST_FY})", pe_total, ACCENT),
        ("Civil engineering openings\nper year (BLS projection)", BLS_ANNUAL_OPENINGS, GREY),
    ]
    fig, ax = plt.subplots(figsize=(10, 5.8))
    labels = [x[0] for x in stages]
    vals = [x[1] for x in stages]
    bars = ax.bar(labels, vals, color=[x[2] for x in stages], width=0.62)
    for b, v in zip(bars, vals):
        ax.text(b.get_x() + b.get_width() / 2, v + 350, f"{v:,.0f}", ha="center", fontsize=12, fontweight="bold")
    ax.set_title(f"About {pe_total / 1000:.1f}k engineers pass a civil PE exam each year, "
                 f"vs. {BLS_ANNUAL_OPENINGS / 1000:.1f}k projected civil openings",
                 loc="left", fontsize=13)
    ax.set_ylim(0, max(vals) * 1.15)
    ax.set_yticks([])
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(axis="x", labelsize=9.5)
    fig.text(0.01, 0.01, "Sources: NCEES Squared 2025 (FY Oct 2024-Sep 2025, first-time + repeat passers, all civil modules); "
             "NCES IPEDS; BLS Employment Projections 2024-34. Author's calculations.", fontsize=7.5, color="grey")
    fig.tight_layout(rect=(0, 0.04, 1, 1))
    fig.savefig(OUT / "fig1_pe_pipeline_vs_openings.png", dpi=200)
    plt.close(fig)

    # ---------- Fig 2: passers by civil module ----------
    pe_now = pe_now.assign(passers=pe_now["first_time_volume"] * pe_now["first_time_pass_rate"]
                           + pe_now["repeat_volume"] * pe_now["repeat_pass_rate"],
                           short=pe_now["module"].str.replace("Civil: ", ""))
    d = pe_now.sort_values("passers")
    fig, ax = plt.subplots(figsize=(9, 4.2))
    ax.barh(d["short"], d["passers"], color=ACCENT)
    for y, (v, r) in enumerate(zip(d["passers"], d["first_time_pass_rate"])):
        ax.text(v + 40, y, f"{v:,.0f}  ({r:.0%} first-time pass rate)", va="center", fontsize=9)
    ax.set_title(f"New civil PEs by specialty, FY {LATEST_FY}", loc="left", fontsize=12)
    ax.set_xlim(0, d["passers"].max() * 1.6)
    ax.set_xticks([])
    ax.spines[["top", "right", "bottom"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig2_new_pes_by_specialty.png", dpi=200)
    plt.close(fig)

    # ---------- Table + summary ----------
    summary = pd.DataFrame([
        ["Civil bachelor's degrees", grad_year, grads],
        ["FE Civil passers (first-time + repeat)", LATEST_FY, round(fe_first + fe_repeat)],
        ["PE Civil first-time takers", EARLY_FY, int(pe_then["first_time_volume"].sum())],
        ["PE Civil first-time takers", LATEST_FY, int(pe_now["first_time_volume"].sum())],
        ["PE Civil first-time passers", EARLY_FY, round(then_first)],
        ["PE Civil first-time passers", LATEST_FY, round(pe_first)],
        ["PE Civil repeat passers", LATEST_FY, round(pe_repeat)],
        ["PE Civil passers, total", LATEST_FY, round(pe_total)],
        ["BLS projected civil openings per year", "2024-34", BLS_ANNUAL_OPENINGS],
        ["New civil PEs per projected opening", LATEST_FY, round(pe_total / BLS_ANNUAL_OPENINGS, 2)],
    ], columns=["Measure", "Period", "Value"])
    summary.to_csv(OUT / "table_pe_pipeline.csv", index=False)
    print(summary.to_string(index=False))
    print(f"\nFirst-time PE Civil passers changed {(pe_first / then_first - 1) * 100:+.1f}% "
          f"from FY {EARLY_FY} to FY {LATEST_FY}.")
    print(f"Charts saved to {OUT}/")


if __name__ == "__main__":
    main()
