"""
Pure functions behind the Offer Competitiveness Checker (no Streamlit), so they can be tested.

BLS OEWS publishes annual pay at five percentiles (10th, 25th, 50th, 75th, 90th) per occupation
and area. An offer's percentile is estimated by linear interpolation in log pay between those
points. Outside the 10th-90th range BLS publishes nothing, so no number is invented there.
"""

from __future__ import annotations

import math

import numpy as np
import pandas as pd

PCT_COLS = {"A_PCT10": 10, "A_PCT25": 25, "A_MEDIAN": 50, "A_PCT75": 75, "A_PCT90": 90}

# Rule-of-thumb mapping from experience level to the pay percentiles a competitive offer
# usually targets. OEWS pools all experience levels, so this is an assumption, stated in the app.
LEVEL_BANDS = {
    "Any level (no adjustment)": None,
    "Entry (0–2 years)": (10, 25),
    "Intermediate (3–5 years)": (25, 50),
    "Senior (6–10 years, often PE)": (50, 75),
    "Lead / principal (10+ years)": (75, 90),
}


def points(row: pd.Series, factor: float = 1.0) -> tuple[tuple[int, ...], tuple[float, ...]]:
    """(percentiles, pay) pairs BLS published for this row, scaled by `factor`."""
    pts = [(p, float(row[c]) * factor) for c, p in PCT_COLS.items() if pd.notna(row.get(c))]
    if not pts:
        return (), ()
    ps, ws = zip(*pts)
    return ps, ws


def percentile_of(offer: float, row: pd.Series, factor: float = 1.0) -> tuple[float | None, str]:
    """Estimated percentile of `offer` plus a phrase for the headline.

    Returns (None, phrase) when the offer is outside the published range or data are missing.
    """
    ps, ws = points(row, factor)
    if len(ps) < 2:
        return None, "not enough BLS data"
    if offer < ws[0]:
        return None, f"below the {ordinal(ps[0])} percentile"
    if offer > ws[-1]:
        return None, f"above the {ordinal(ps[-1])} percentile"
    pct = float(np.interp(math.log(offer), np.log(ws), ps))
    return pct, f"at the {ordinal(round(pct))} percentile"


def pay_at(pct: float, row: pd.Series, factor: float = 1.0) -> float | None:
    """Estimated pay at a given percentile (inverse of percentile_of), within the published range."""
    ps, ws = points(row, factor)
    if len(ps) < 2 or not ps[0] <= pct <= ps[-1]:
        return None
    return float(math.exp(np.interp(pct, ps, np.log(ws))))


def level_verdict(pct: float | None, phrase: str, band: tuple[int, int] | None) -> str | None:
    """'below' / 'within' / 'above' the assumed band for an experience level."""
    if band is None:
        return None
    lo, hi = band
    if pct is None:
        return "below" if phrase.startswith("below") else "above" if phrase.startswith("above") else None
    return "below" if pct < lo else "above" if pct > hi else "within"


def ordinal(n: int) -> str:
    n = int(n)
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def short(metro: str) -> str:
    """'San Diego-Chula Vista-Carlsbad, CA' -> 'San Diego, CA'"""
    city, _, state = metro.partition(", ")
    return f"{city.split('-')[0]}, {state.split('-')[0]}" if state else metro


def money(x: float) -> str:
    return f"${x:,.0f}"


def md_money(x: float) -> str:
    """Dollar amount for Streamlit markdown: escape $ so it isn't read as a math formula."""
    return money(x).replace("$", "\\$")
