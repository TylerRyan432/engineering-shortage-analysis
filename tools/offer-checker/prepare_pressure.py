"""
Copies the Week 02 engineering labor market pressure tiers into the Offer Checker folder,
for the app's search difficulty rating.

Run from the repo root, after 02-tightest-metros/02b_robustness.py:
    python tools/offer-checker/prepare_pressure.py
Writes: tools/offer-checker/metro_pressure.csv  (commit this file)
"""

from pathlib import Path

import pandas as pd

HERE = Path(__file__).parent
SRC = HERE.parent.parent / "02-tightest-metros" / "output" / "table_r3_market_types.csv"
OUT = HERE / "metro_pressure.csv"

if __name__ == "__main__":
    t = pd.read_csv(SRC, dtype={"cbsa": str})
    out = t.rename(columns={"cbsa": "AREA"})[["AREA", "metro", "pressure_index", "market_type", "tier"]]
    out.to_csv(OUT, index=False)
    print(f"Wrote {len(out)} metros to {OUT}")
