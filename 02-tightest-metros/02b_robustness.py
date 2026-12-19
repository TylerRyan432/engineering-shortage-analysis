"""
Week 02 robustness: how much should anyone trust the metro ranking?
===================================================================
Responds to four reviewer objections to the Engineering Labor Market Pressure Index:

  1. "Two of three signals are wage-based"   -> correlation between the three signals
  2. "Equal weights are arbitrary"           -> 1,000 random weightings; each metro's rank range
  3. "One number hides different markets"    -> market types (broad, pay-led, hiring-led, low, mixed)
                                                and five pressure tiers instead of exact ranks
  4. "Engineering isn't one labor market"    -> separate rankings for civil, mechanical, electrical

Run AFTER 02_metro_tightness.py (reads its output table and the data it cached; no downloads):
    python 02-tightest-metros/02b_robustness.py
"""

from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

HERE = Path(__file__).parent
ROOT = HERE.parent
CLEAN, RAW, OUT = ROOT / "data/clean", ROOT / "data/raw", HERE / "output"

SIGNALS = {"pay_premium_pct": "Pay premium", "growth": "Pay momentum", "postings_index": "Hiring momentum"}
DISCIPLINES = {"17-2051": "Civil", "17-2141": "Mechanical", "17-2071": "Electrical"}
BASE_YEAR = 2019
MIN_DISC_WORKERS = 500        # per-discipline rankings need enough workers in that discipline
N_DRAWS = 1000
SEED = 42
ACCENT, GREY = "#1f6feb", "#8c959f"


def short(name: str) -> str:
    city, _, state = name.partition(", ")
    return f"{city.split('-')[0]}, {state.split('-')[0]}"


def zscores(df: pd.DataFrame) -> pd.DataFrame:
    return (df - df.mean()) / df.std()


# ---------------------------------------------------------------------------
# Combined index: load what 02_metro_tightness.py produced
# ---------------------------------------------------------------------------
def load_combined() -> pd.DataFrame:
    t = pd.read_csv(OUT / "table_metro_tightness.csv", dtype={"cbsa": str}).set_index("cbsa")
    growth_col = next(c for c in t.columns if c.startswith("real_pay_growth_"))
    t = t.rename(columns={growth_col: "growth"})
    return t.dropna(subset=list(SIGNALS))


# ---------------------------------------------------------------------------
# 1. Correlations
# ---------------------------------------------------------------------------
def correlations(t: pd.DataFrame) -> pd.DataFrame:
    s = t[list(SIGNALS)].rename(columns=SIGNALS)
    pear, spear = s.corr(), s.corr(method="spearman")
    out = pear.round(2).astype(str) + " (" + spear.round(2).astype(str) + ")"
    out.to_csv(OUT / "table_r1_signal_correlations.csv")
    return pear


# ---------------------------------------------------------------------------
# 2. Weight sensitivity
# ---------------------------------------------------------------------------
def weight_sensitivity(t: pd.DataFrame) -> pd.DataFrame:
    z = zscores(t[list(SIGNALS)]).to_numpy()
    rng = np.random.default_rng(SEED)
    w = rng.dirichlet([1, 1, 1], size=N_DRAWS)            # every combination of weights summing to 1
    scores = z @ w.T                                       # metros x draws
    ranks = (-scores).argsort(axis=0).argsort(axis=0) + 1  # 1 = highest pressure in that draw
    r = pd.DataFrame({
        "metro": t["metro"].map(short),
        "rank_equal_weights": t["rank"].astype(int),
        "rank_median": np.median(ranks, axis=1).astype(int),
        "rank_p5": np.percentile(ranks, 5, axis=1).astype(int),
        "rank_p95": np.percentile(ranks, 95, axis=1).astype(int),
        "share_draws_top10_pct": (ranks <= 10).mean(axis=1) * 100,
        "share_draws_top25_pct": (ranks <= 25).mean(axis=1) * 100,
    }, index=t.index).sort_values("rank_median")
    r.round(1).to_csv(OUT / "table_r2_rank_sensitivity.csv")

    d = r.head(20).iloc[::-1]
    fig, ax = plt.subplots(figsize=(9, 7))
    y = range(len(d))
    ax.hlines(y, d["rank_p5"], d["rank_p95"], color=GREY, lw=3, alpha=0.6, label="Middle 90% of weightings")
    ax.scatter(d["rank_median"], y, color=ACCENT, zorder=3, s=40, label="Median rank")
    ax.scatter(d["rank_equal_weights"], y, color="black", marker="|", s=120, zorder=4, label="Equal-weight rank")
    ax.set_yticks(list(y))
    ax.set_yticklabels(d["metro"], fontsize=9)
    ax.invert_xaxis()
    ax.set_xlabel(f"Rank among {len(t)} metros (1 = highest pressure)")
    ax.set_title(f"How stable is each metro's rank? {N_DRAWS:,} random weightings of the three signals",
                 loc="left", fontsize=11)
    ax.legend(frameon=False, fontsize=8.5, loc="lower left")
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "fig4_rank_sensitivity.png", dpi=200)
    plt.close(fig)
    return r


# ---------------------------------------------------------------------------
# 3. Market types and tiers
# ---------------------------------------------------------------------------
def classify(t: pd.DataFrame) -> pd.DataFrame:
    z = zscores(t[list(SIGNALS)])
    pay = z[["pay_premium_pct", "growth"]].mean(axis=1)
    hire = z["postings_index"]

    def kind(i):
        zi = z.loc[i]
        if (zi > 0).all():
            return "Broad pressure"
        if (zi < 0).all():
            return "Low pressure"
        if pay[i] > 0.25 and hire[i] < 0:
            return "Pay-led"
        if hire[i] > 0.25 and pay[i] < 0:
            return "Hiring-led"
        return "Mixed"

    c = pd.DataFrame({"metro": t["metro"].map(short), "engineers": t["engineers"],
                      "z_pay_premium": z["pay_premium_pct"].round(2), "z_pay_momentum": z["growth"].round(2),
                      "z_hiring": z["postings_index"].round(2), "pressure_index": t["tightness_index"].round(2)},
                     index=t.index)
    c["market_type"] = [kind(i) for i in c.index]
    c["tier"] = pd.qcut(c["pressure_index"].rank(method="first"), 5,
                        labels=["Low", "Below average", "Average", "Above average", "High"])
    c = c.sort_values("pressure_index", ascending=False)
    c.to_csv(OUT / "table_r3_market_types.csv")
    return c


# ---------------------------------------------------------------------------
# 4. Discipline-specific rankings
# ---------------------------------------------------------------------------
def by_discipline() -> pd.DataFrame:
    m = pd.read_csv(CLEAN / "oews_metro.csv", dtype={"AREA": str})
    m["AREA"] = m["AREA"].str.zfill(5)
    nat = pd.read_csv(CLEAN / "oews_national.csv")
    latest = int(m["YEAR"].max())
    nat_med = nat.set_index(["YEAR", "OCC_CODE"])["REAL_A_MEDIAN"]
    metro_all = m[(m["OCC_CODE"] == "00-0000") & (m["YEAR"] == latest)].set_index("AREA")["REAL_A_MEDIAN"]

    post = pd.read_csv(RAW / "indeed_metro_job_postings_us.csv", parse_dates=["date"], dtype={"cbsa_code": str})
    post["cbsa_code"] = post["cbsa_code"].str.zfill(5)
    recent = post[post["date"] > post["date"].max() - pd.Timedelta(days=91)]
    postings = recent.groupby("cbsa_code")["indeed_job_postings_index"].mean()

    rows = []
    for code, disc in DISCIPLINES.items():
        now = m[(m["OCC_CODE"] == code) & (m["YEAR"] == latest) & (m["TOT_EMP"] >= MIN_DISC_WORKERS)].set_index("AREA")
        base = m[(m["OCC_CODE"] == code) & (m["YEAR"] == BASE_YEAR)].set_index("AREA")["REAL_A_MEDIAN"]
        local_ratio = now["REAL_A_MEDIAN"] / metro_all.reindex(now.index)
        nat_ratio = nat_med[(latest, code)] / nat_med[(latest, "00-0000")]
        d = pd.DataFrame({"metro": now["AREA_TITLE"].map(short), "workers": now["TOT_EMP"],
                          "pay_premium_pct": (local_ratio / nat_ratio - 1) * 100,
                          "growth": (now["REAL_A_MEDIAN"] / base.reindex(now.index) - 1) * 100,
                          "postings_index": postings.reindex(now.index)}).dropna()
        d["pressure_index"] = zscores(d[list(SIGNALS)]).mean(axis=1)
        d = d.sort_values("pressure_index", ascending=False)
        d["rank"] = range(1, len(d) + 1)
        d["discipline"] = disc
        rows.append(d)
    out = pd.concat(rows)
    out.round(2).to_csv(OUT / "table_r4_rankings_by_discipline.csv")
    return out


def main():
    t = load_combined()
    pd.set_option("display.width", 170)

    pear = correlations(t)
    print("1. Correlation between signals (Pearson; Spearman in the CSV):\n")
    print(pear.round(2).to_string())

    r = weight_sensitivity(t)
    print(f"\n2. Rank stability across {N_DRAWS:,} random weightings (top 15 by median rank):\n")
    print(r.head(15).round(0).to_string(index=False))
    robust = r[r["share_draws_top10_pct"] >= 50]
    print(f"\n   Metros in the top 10 under at least half of all weightings: "
          f"{', '.join(robust['metro']) if len(robust) else 'none'}")

    c = classify(t)
    print("\n3. Market types (count of metros):\n")
    print(c["market_type"].value_counts().to_string())
    print("\n   High-pressure tier by market type:\n")
    print(c[c["tier"] == "High"].groupby("market_type")["metro"].apply(lambda s: ", ".join(s.head(8))).to_string())

    d = by_discipline()
    print(f"\n4. Top 5 by discipline (metros with {MIN_DISC_WORKERS}+ workers in the discipline):\n")
    for disc, g in d.groupby("discipline", sort=False):
        print(f"   {disc} ({len(g)} metros): " + ", ".join(g.head(5)["metro"]))
    tops = {disc: set(g.head(10)["metro"]) for disc, g in d.groupby("discipline")}
    overlap = set.intersection(*tops.values())
    print(f"\n   Metros in the top 10 for all three disciplines: {', '.join(sorted(overlap)) or 'none'}")
    print(f"\nSaved tables and fig4 to {OUT}/")


if __name__ == "__main__":
    main()
