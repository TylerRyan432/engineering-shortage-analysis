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


# ---------------------------------------------------------------------------
# Job-title shortcuts: common search titles -> (primary BLS occupation, alternate to compare).
# BLS classifies by duties, not titles, so many titles straddle two occupations.
# ---------------------------------------------------------------------------
TITLE_ROLES = {
    "Design / responsible engineer (aerospace & defense)": ("Aerospace engineers", "Mechanical engineers"),
    "Mechanical design engineer": ("Mechanical engineers", "Mechanical drafters"),
    "Test engineer": ("Mechanical engineers", "Engineers, all other"),
    "Manufacturing / process engineer": ("Industrial engineers", "Mechanical engineers"),
    "Quality engineer": ("Industrial engineers", "Mechanical engineers"),
    "Controls / automation engineer": ("Electrical engineers", "Electronics engineers"),
    "Power / electrical engineer": ("Electrical engineers", "Electronics engineers"),
    "Electronics / hardware engineer": ("Electronics engineers", "Electrical engineers"),
    "MEP / HVAC engineer": ("Mechanical engineers", "Electrical engineers"),
    "Civil / site engineer": ("Civil engineers", "Civil engineering technologists & technicians"),
    "Structural engineer": ("Civil engineers", None),
    "Water resources / environmental engineer": ("Civil engineers", "Environmental engineers"),
    "CAD designer / drafter": ("Mechanical drafters", "Architectural & civil drafters"),
    "Engineering manager": ("Architectural & engineering managers", None),
}


def band_coverage(lo: float, hi: float, row: pd.Series, factor: float = 1.0) -> dict:
    """Where both ends of a pay band land, plus a one-line summary.

    'reach' is the share of local workers in the role paid at or below the top of the band,
    a rough measure of how much of the market the band can attract.
    """
    lo, hi = min(lo, hi), max(lo, hi)
    p_lo, ph_lo = percentile_of(lo, row, factor)
    p_hi, ph_hi = percentile_of(hi, row, factor)

    def label(p, ph):
        return ordinal(round(p)) if p is not None else ph.replace(" the ", " ").replace(" percentile", "")

    reach = p_hi if p_hi is not None else (None if ph_hi.startswith("below") else 90)
    if ph_hi.startswith("below"):
        reach_txt = "under 10%"
    elif ph_hi.startswith("above"):
        reach_txt = "over 90%"
    elif reach is not None:
        reach_txt = f"about {round(reach)}%"
    else:
        reach_txt = "n/a"
    def bare(ph):  # 'at the 17th percentile' -> 'the 17th'
        return ph.replace("at the ", "the ").replace(" percentile", "")

    if ph_lo.startswith("below") and ph_hi.startswith("below"):
        span = "sits entirely below the 10th percentile"
    elif ph_lo.startswith("above") and ph_hi.startswith("above"):
        span = "sits entirely above the 90th percentile"
    else:
        span = f"runs from {bare(ph_lo)} to {bare(ph_hi)} percentile"
    return {"span": span, "hi_phrase": ph_hi, "lo_pct": p_lo, "hi_pct": p_hi, "lo_label": label(p_lo, ph_lo), "hi_label": label(p_hi, ph_hi),
            "reach": reach, "reach_txt": reach_txt}


def industry_note(premium: float) -> str:
    """'pays 12% more than' / 'pays about the same as' / 'pays 8% less than'."""
    diff = (premium - 1) * 100
    if abs(diff) < 2:
        return "pays about the same as the all-industry median"
    return f"pays {abs(diff):.0f}% {'more' if diff > 0 else 'less'} than the all-industry median"


# ---------------------------------------------------------------------------
# Search difficulty: a transparent rule of thumb built from three public signals.
# ---------------------------------------------------------------------------
TIER_POINTS = {"High": 2, "Above average": 1, "Average": 0, "Below average": 0, "Low": 0}


def search_difficulty(pool: float | None, top_pct: float | None, top_phrase: str,
                      tier: str | None) -> dict:
    """Score 0-7 from talent pool size (0-2), where the pay lands (0-3, weighted most), and local
    market pressure (0-2). 4+ = Hard, 2-3 = Moderate, 0-1 = Easier.

    pool: workers in the role locally. top_pct / top_phrase: percentile of the offer (or top of band).
    tier: Week 02 engineering market pressure tier for the metro (None if not covered).
    """
    reasons = []
    # 1. Talent pool
    if pool is None or pd.isna(pool):
        p_pool, txt, short_ = 1, "Talent pool: size not published here", "talent pool size unknown"
    elif pool < 1_000:
        p_pool, txt = 2, f"Small talent pool: about {pool:,.0f} people hold this role locally"
        short_ = f"small talent pool of about {pool:,.0f}"
    elif pool < 5_000:
        p_pool, txt = 1, f"Mid-sized talent pool: about {pool:,.0f} people hold this role locally"
        short_ = f"mid-sized talent pool of about {pool:,.0f}"
    else:
        p_pool, txt = 0, f"Large talent pool: about {pool:,.0f} people hold this role locally"
        short_ = "large talent pool"
    reasons.append((p_pool, txt, short_))
    # 2. Pay position
    if top_phrase.startswith("below") or (top_pct is not None and top_pct < 25):
        p_pay, txt = 3, "Pay is in the bottom quarter of local pay, so most candidates would take a cut"
        short_ = "pay in the bottom quarter of local pay"
    elif top_pct is not None and top_pct < 50:
        p_pay, txt = 2, "Pay is below the local median, so it works mainly for less experienced candidates"
        short_ = "pay below the local median"
    else:
        p_pay, txt, short_ = 0, "Pay is at or above the local median", "pay at or above the median"
    reasons.append((p_pay, txt, short_))
    # 3. Market pressure
    if tier is None:
        p_mkt, txt, short_ = 0, "Market pressure: not rated for this area", "market pressure not rated"
    else:
        p_mkt = TIER_POINTS.get(tier, 0)
        txt = f"Engineering market pressure here: {tier.lower()} (of five tiers, from public pay and postings data)"
        short_ = f"{tier.lower()} engineering market pressure"
    reasons.append((p_mkt, txt, short_))

    score = p_pool + p_pay + p_mkt
    label = "Hard" if score >= 4 else "Moderate" if score >= 2 else "Easier"
    return {"score": score, "label": label, "reasons": reasons}


def _soft(text: str) -> str:
    """Lower-case the first letter unless the word is an abbreviation (U.S., PE)."""
    return text if len(text) > 1 and (text[1].isupper() or text[1] == ".") else text[0].lower() + text[1:]


def comp_note(*, title: str, role: str, place: str, pay_txt: str, is_band: bool, cov: dict,
              median: float, ind_label: str = "", second: dict | None = None,
              to_median: float | None = None, difficulty: dict | None = None,
              year: int = 0, link: str = "", competitors: dict | None = None,
              published_median: float | None = None, flags: list | None = None) -> str:
    """Plain-text summary to paste into a client email. Amounts are plain $ (not markdown)."""
    head = f"Market check: {title}, {place}" if title else f"Market check: {role}, {place}"
    where = "nationally" if place == "United States" else "locally"
    what = "Your band of" if is_band else "An offer of"
    pos = cov["span"] if is_band else f"lands {cov['hi_phrase']}"
    lines = [head, "",
             f"- {what} {pay_txt} {pos} for {role.lower()}{ind_label} {where} "
             f"(median about {money(median)} today"
             + (f"; BLS published {money(published_median)} for May {year}" if published_median else "")
             + ")."]
    if second:
        s_pos = second["cov"]["span"] if is_band else f"lands {second['cov']['hi_phrase']}"
        lines.append(f"- Measured against {second['role'].lower()}, the same pay {s_pos} "
                     f"(median about {money(second['median'])}).")
    if to_median and to_median > 0:
        lines.append(f"- Reaching the median would take about {money(median)} (+{money(to_median)}).")
    if competitors and competitors["names"]:
        c = competitors
        share = ""
        if c.get("share_above") is not None:
            above = "over 90%" if c["share_above"] >= 95 else "under 10%" if c["share_above"] <= 5 \
                else f"about {c['share_above']:.0f}%"
            share = f"; {above} of filings commit more than {money(c['top'])}"
        lines.append(f"- Recent H-1B wage filings for this role {c['scope']} ({c['period']}) include "
                     f"{', '.join(c['names'])}{share}.")
    if flags:
        lines.append("- Requirements likely to slow the search: "
                     + "; ".join(f"{_soft(issue)} ({lvl.lower()})" for lvl, issue, _ in flags) + ".")
    if difficulty:
        why = "; ".join(r[2] for r in difficulty["reasons"] if r[0] > 0) or "no major flags"
        lines.append(f"- Search difficulty: {difficulty['label']} ({why}).")
    lines += ["", f"Source: BLS Occupational Employment and Wage Statistics, May {year}, aged to today "
                  "(an estimate). "
                  "Covers wages and incentive pay (not overtime, signing or year-end bonuses, equity or "
                  "benefits) for all experience levels."]
    if link:
        lines.append(f"Full check: {link}")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Competitor pay from H-1B wage filings (DOL LCA disclosure data)
# ---------------------------------------------------------------------------
def competitor_view(employers: pd.DataFrame, dist: pd.Series | None, top_pay: float, n: int = 3) -> dict:
    """Headline facts for one metro x occupation: who files most, and what share of filings
    commit more than `top_pay` (the offer, or the top of a band)."""
    emp = employers.sort_values("FILINGS", ascending=False)
    names = [f"{e} ({money(m)} median)" for e, m in zip(emp["EMPLOYER"].head(n), emp["WAGE_MEDIAN"].head(n))]
    share = None
    if dist is not None:
        p, phrase = percentile_of(top_pay, dist)
        share = (100 - p) if p is not None else (95.0 if phrase.startswith("below") else 5.0)
    return {"names": names, "filings": int(emp["FILINGS"].sum()), "employers": len(emp),
            "share_above": share}


# ---------------------------------------------------------------------------
# Calculators
# ---------------------------------------------------------------------------
def switching_target(current: float, premium_pct: float) -> float:
    """Offer needed to move someone earning `current`, at an assumed raise of `premium_pct`."""
    return current * (1 + premium_pct / 100)


def annualize(hourly: float, hours_per_week: float = 40, weeks: float = 52) -> float:
    """Straight-time annual equivalent of an hourly rate (no overtime, benefits or bonuses)."""
    return hourly * hours_per_week * weeks


def hourly_equivalent(annual: float, hours_per_week: float = 40, weeks: float = 52) -> float:
    return annual / (hours_per_week * weeks)


# ---------------------------------------------------------------------------
# Requisition check: transparent rules, no score. Each flag is (level, issue, suggestion).
# ---------------------------------------------------------------------------
LEVEL_ORDER = {"Restrictive": 0, "Concern": 1, "Watch": 2}


def requisition_flags(*, top_pct: float | None, top_phrase: str, pool: float | None, years: int,
                      on_site: str, relocation: bool, clearance: str, citizenship: bool,
                      license_req: str, must_haves: int) -> list[tuple[str, str, str]]:
    f = []
    low_pay = top_phrase.startswith("below") or (top_pct is not None and top_pct < 25)
    below_median = low_pay or (top_pct is not None and top_pct < 50)
    small_pool = pool is not None and not pd.isna(pool) and pool < 1_000

    if low_pay:
        f.append(("Restrictive", "Pay tops out in the bottom quarter of local pay",
                  "Raise the ceiling, or target earlier-career candidates and adjust the requirements to match"))
    elif below_median:
        f.append(("Concern", "Pay tops out below the local median",
                  "Expect to win mainly less experienced candidates, or candidates motivated by something other than pay"))
    if years >= 8 and below_median:
        f.append(("Concern", f"Asks for {years}+ years of experience at below-median pay",
                  "Experienced engineers usually already earn above the median; lower the years or raise the band"))
    if on_site == "On-site only" and small_pool and not relocation:
        f.append(("Restrictive", "On-site only, no relocation, and a small local talent pool",
                  "Offer relocation help or hybrid days so candidates outside commuting range become viable"))
    elif on_site == "On-site only" and not relocation:
        f.append(("Watch", "On-site only with no relocation help limits you to commuting distance",
                  "Consider relocation assistance for a hard-to-fill role"))
    elif small_pool and not relocation:
        f.append(("Concern", "Small local talent pool and no relocation help",
                  "Budget for relocation or widen the search radius"))
    if clearance == "Active clearance required":
        f.append(("Restrictive", "Requires an active security clearance",
                  "Accept candidates who can obtain one, if the program schedule allows the wait"))
    elif clearance == "Must be able to obtain":
        f.append(("Watch", "Candidates must be able to obtain a clearance", "Screen early for eligibility"))
    if citizenship:
        f.append(("Watch", "U.S. citizenship or ITAR restrictions",
                  "Excludes visa holders; H-1B filing data is a weaker benchmark for this role"))
    if license_req == "Required":
        f.append(("Concern", "Professional license (such as a PE) required",
                  "Make it preferred, or accept candidates on track to licensure (EIT/FE passed)"))
    if must_haves >= 5:
        f.append(("Restrictive", f"{must_haves} must-have skills or tools",
                  "Separate true must-haves (two or three) from trainable nice-to-haves"))
    elif must_haves >= 3:
        f.append(("Watch", f"{must_haves} must-have skills or tools", "Confirm each one is truly required on day one"))
    return sorted(f, key=lambda x: LEVEL_ORDER[x[0]])


# ---------------------------------------------------------------------------
# Sourcing markets: pay competitiveness x talent availability, by metro
# ---------------------------------------------------------------------------
def sourcing_strategy(pct: float | None, phrase: str, lq: float | None, workers: float | None) -> str:
    """Primary / Secondary / Relocation pitch / Low priority, from where the pay ranks there and how
    much talent the metro has (concentration, or sheer size)."""
    pay_ok = phrase.startswith("above") or (pct is not None and pct >= 50)
    deep = (workers is not None and workers >= 5_000) or (
        lq is not None and not pd.isna(lq) and lq >= 1.2 and workers is not None and workers >= 500)
    if pay_ok and deep:
        return "Primary"
    if pay_ok:
        return "Secondary"
    if deep:
        return "Needs a strong pitch"
    return "Low priority"
