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

DEFAULT_CUTS = (25, 40, 60, 75)   # market-positioning cutoffs (percentiles), adjustable in the app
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
                      tier: str | None, cuts: tuple = DEFAULT_CUTS) -> dict:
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
    if top_phrase.startswith("below") or (top_pct is not None and top_pct < cuts[0]):
        p_pay, txt = 3, f"Pay is below the {ordinal(cuts[0])} percentile of local pay, so most candidates would take a cut"
        short_ = f"pay below the {ordinal(cuts[0])} percentile"
    elif top_pct is not None and top_pct < cuts[1]:
        p_pay, txt = 2, "Pay is below the near-market range, so it works mainly for less experienced candidates"
        short_ = "pay below the near-market range"
    else:
        p_pay, txt, short_ = 0, "Pay is in or above the near-market range", "pay near or above market"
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
              published_median: float | None = None, flags: list | None = None,
              expected: tuple[float, str] | None = None) -> str:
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
    if expected:
        lines.append(f"- The expected hiring salary of {money(expected[0])} lands {expected[1]}.")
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
        lines.append(f"- Recent LCA wage filings for this role {c['scope']} ({c['period']}) include "
                     f"{', '.join(c['names'])}{share}.")
        if share:
            lines.append("- Filing share is interpolated from wage percentiles, not an exact count.")
    if flags:
        real = [f for f in flags if f["level"] != INSUFFICIENT]
        if real:
            lines.append("- Requirements likely to slow the search: "
                         + "; ".join(f"{_soft(f['issue'])} ({f['level'].lower()})" for f in real) + ".")
    if difficulty:
        why = "; ".join(r[2] for r in difficulty["reasons"] if r[0] > 0) or "no major flags"
        lines.append(f"- Indicative search difficulty (rule of thumb): {difficulty['label']} ({why}).")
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
        share = (100 - p) if p is not None else None  # no invented tail proportions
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
# Market positioning, with tolerance bands so the 48th and 50th percentile read the same
# ---------------------------------------------------------------------------
POSITIONS = ("Substantial compensation concern", "Potential compensation constraint", "Near market",
             "Above market", "Strong relative positioning")


def positioning(pct: float | None, phrase: str, cuts: tuple = DEFAULT_CUTS) -> str:
    """Interpretive label (a heuristic, not a prediction). Default cutoffs: below the 25th percentile,
    25th-40th, 40th-60th (near market), 60th-75th, above the 75th."""
    c1, c2, c3, c4 = cuts
    if phrase.startswith("below") or (pct is not None and pct < c1):
        return POSITIONS[0]
    if phrase.startswith("above") or (pct is not None and pct > c4):
        return POSITIONS[4]
    if pct is None:
        return "Insufficient data"
    if pct < c2:
        return POSITIONS[1]
    if pct <= c3:
        return POSITIONS[2]
    return POSITIONS[3]


# ---------------------------------------------------------------------------
# Requisition assessment: transparent rules, no score.
# Each flag: level, issue, why, evidence, assumption, action.
# ---------------------------------------------------------------------------
SIGNIFICANT, POTENTIAL, INSUFFICIENT = "Significant constraint", "Potential constraint", "Insufficient information"
LEVEL_ORDER = {SIGNIFICANT: 0, POTENTIAL: 1, INSUFFICIENT: 2}
NOT_SPECIFIED = "Not specified"


def requisition_flags(*, pay_pct: float | None, pay_phrase: str, pay_label: str, pool: float | None,
                      occupation: str = "", years: int = 0, work: str = NOT_SPECIFIED,
                      relocation: str = NOT_SPECIFIED, citizenship: str = NOT_SPECIFIED,
                      export_control: str = NOT_SPECIFIED, clearance: str = NOT_SPECIFIED,
                      license_req: str = NOT_SPECIFIED, must_haves: int = 0,
                      cuts: tuple = DEFAULT_CUTS) -> list[dict]:
    """pay_pct / pay_phrase: percentile of the salary the client expects to hire at (or an illustrative
    figure). Pay is flagged below cuts[0] (significant) and cuts[1] (potential), so offers in the
    near-market range are not flagged."""
    flags = []

    def add(level, issue, why, evidence, assumption, action):
        flags.append(dict(level=level, issue=issue, why=why, evidence=evidence, assumption=assumption,
                          action=action))

    bottom = pay_phrase.startswith("below") or (pay_pct is not None and pay_pct < cuts[0])
    under = bottom or (pay_pct is not None and pay_pct < cuts[1])
    small_pool = pool is not None and not pd.isna(pool) and pool < 1_000
    pct_txt = "below the 10th" if pay_phrase.startswith("below") else (
        f"about the {ordinal(round(pay_pct))}" if pay_pct is not None else "unknown")

    if bottom:
        add(SIGNIFICANT, f"{pay_label} sits below the {ordinal(cuts[0])} percentile of local pay",
            "Most people already doing this job locally earn more, so most candidates would take a cut.",
            f"BLS pay distribution for the role: {pct_txt} percentile (calculated).",
            "The BLS distribution covers all experience levels and is aged to today.",
            "Raise the ceiling, or target earlier-career candidates and scale the requirements to match.")
    elif under:
        add(POTENTIAL, f"{pay_label} sits below the near-market range",
            "Pay in this range mainly attracts less experienced candidates or people moving for other reasons.",
            f"BLS pay distribution for the role: {pct_txt} percentile (calculated).",
            f"Near market is set at the {ordinal(cuts[1])}–{ordinal(cuts[2])} percentile (adjustable), so offers "
            "close to the median are not flagged.",
            "Confirm how much flexibility exists above the posted band before the search starts.")
    if years >= 8 and under:
        add(SIGNIFICANT if bottom else POTENTIAL, f"Asks for {years}+ years of experience at below-market pay",
            "Engineers with this much experience usually earn above the median for the role.",
            f"Pay at {pct_txt} percentile with {years}+ years required.",
            "Seniority and pay percentile are linked by a rule of thumb, not BLS data.",
            "Lower the years required, or raise pay toward the median or above.")
    if work == "On-site" and relocation == "Not offered":
        if small_pool:
            add(SIGNIFICANT, "On-site only, no relocation help, and a small local talent pool",
                "Candidates must already live within commuting distance, and few do this job locally.",
                f"About {pool:,.0f} people hold this role in the metro (published BLS employment).",
                "Employed workers are not the same as people open to a move.",
                "Offer relocation assistance or some hybrid days to widen the pool.")
        else:
            add(POTENTIAL, "On-site only with no relocation help",
                "The search is limited to commuting distance.",
                "Work arrangement and relocation policy as entered.",
                "Assumes few qualified candidates will relocate at their own cost.",
                "Consider relocation assistance if the local pool runs thin.")
    elif relocation == "Not offered" and small_pool and work != "Remote":
        add(POTENTIAL, "Small local talent pool and no relocation help",
            "Few people do this job locally, and candidates from elsewhere would move at their own cost.",
            f"About {pool:,.0f} people hold this role in the metro (published BLS employment).",
            "Employed workers are not the same as people open to a move.",
            "Budget for relocation or widen the search radius.")
    if clearance == "Active clearance required":
        add(SIGNIFICANT, "An active security clearance is required",
            "Only people who already hold a clearance qualify, a small share of most engineering pools.",
            "Requirement as entered; public data does not show how many local engineers hold clearances.",
            "Assumes the program cannot wait for a new clearance to be granted.",
            "Ask whether candidates who can obtain a clearance would be accepted.")
    elif clearance == "Must be able to obtain":
        add(POTENTIAL, "Candidates must be able to obtain a security clearance",
            "Eligibility rules narrow the pool and add time before the person can start on the program.",
            "Requirement as entered.", "Eligibility is decided by the government process, not by this tool.",
            "Screen early for eligibility and confirm the timeline with the client.")
    if citizenship == "Required":
        add(POTENTIAL, "U.S. citizenship is required",
            "Excludes permanent residents and visa holders.",
            "Requirement as entered.", "The client's legal or compliance team confirms what is actually required.",
            "Confirm whether the requirement is citizenship specifically or a narrower export-control rule.")
    if export_control == "Applies":
        add(POTENTIAL, "Export controls (ITAR/EAR) apply",
            "Access to controlled data can depend on a person's status, which can narrow the pool.",
            "Requirement as entered.",
            "Export-control eligibility is a legal determination by the employer; this tool does not make it.",
            "Ask the client's export-control contact which candidates they can consider.")
    if license_req == "Required":
        evidence = "Requirement as entered."
        if occupation == "Civil engineers":
            evidence += " About 10,900 people pass a civil PE exam a year vs about 23,600 projected civil openings (Week 03)."
        add(POTENTIAL, "A professional license (such as a PE) is required",
            "Only licensed engineers qualify, and licensure takes years to earn.",
            evidence, "Assumes the license is needed at hire rather than within a set period.",
            "Make it preferred, or accept candidates on a path to licensure (FE/EIT passed).")
    if must_haves >= 5:
        add(SIGNIFICANT, f"{must_haves} must-have skills or tools",
            "Each extra must-have removes candidates who match everything else.",
            "Count of must-haves as entered.", "Assumes each listed item is a hard screen.",
            "Keep two or three true must-haves and move the rest to preferred or trainable.")
    elif must_haves >= 3:
        add(POTENTIAL, f"{must_haves} must-have skills or tools",
            "Several hard screens together narrow the pool quickly.",
            "Count of must-haves as entered.", "Assumes each listed item is a hard screen.",
            "Confirm each one is truly needed on day one.")

    missing = [name for name, v in (("work arrangement", work), ("relocation policy", relocation),
                                    ("citizenship requirement", citizenship), ("export controls", export_control),
                                    ("security clearance", clearance), ("licensure", license_req))
               if v == NOT_SPECIFIED]
    if missing and len(missing) < 6:
        add(INSUFFICIENT, "Not yet specified: " + ", ".join(missing),
            "These requirements often decide how wide the search can go.", "No answer entered.",
            "Nothing is assumed for unspecified items.", "Confirm them with the hiring manager.")
    return sorted(flags, key=lambda f: LEVEL_ORDER[f["level"]])


# ---------------------------------------------------------------------------
# Sourcing markets: pay competitiveness x talent availability, by metro
# ---------------------------------------------------------------------------
def sourcing_strategy(pct: float | None, phrase: str, lq: float | None, workers: float | None,
                      competitive_pct: float = 50) -> str:
    """Primary / Secondary / Relocation pitch / Low priority, from where the pay ranks there and how
    much talent the metro has (concentration, or sheer size)."""
    pay_ok = phrase.startswith("above") or (pct is not None and pct >= competitive_pct)
    deep = (workers is not None and workers >= 5_000) or (
        lq is not None and not pd.isna(lq) and lq >= 1.2 and workers is not None and workers >= 500)
    if pay_ok and deep:
        return "Primary"
    if pay_ok:
        return "Secondary"
    if deep:
        return "Needs a strong pitch"
    return "Low priority"


def relocation_equivalent(pay: float, row_from: pd.Series, row_to: pd.Series,
                          f_from: float = 1.0, f_to: float = 1.0) -> tuple[float, str]:
    """Pay in the destination metro at the same percentile as `pay` in the origin metro.
    Outside the published 10th-90th range, falls back to the ratio of the two medians."""
    p, _ = percentile_of(pay, row_from, f_from)
    if p is not None:
        v = pay_at(p, row_to, f_to)
        if v is not None:
            return v, f"same percentile ({ordinal(round(p))})"
    return pay * (row_to["A_MEDIAN"] * f_to) / (row_from["A_MEDIAN"] * f_from), "ratio of the two medians"



# ---------------------------------------------------------------------------
# Offer package and contract helpers
# ---------------------------------------------------------------------------
def offer_package(base: float, bonus_pct: float = 0, signing: float = 0, relocation: float = 0) -> dict:
    """Annual recurring cash (base + target bonus) and first-year cash (adds one-time items)."""
    recurring = base * (1 + bonus_pct / 100)
    return {"recurring": recurring, "first_year": recurring + signing + relocation}


def contract_margin(bill_rate: float, pay_rate: float, burden_pct: float) -> dict:
    """Gross margin per hour after the pay rate and employer burden (payroll taxes, insurance, benefits)."""
    cost = pay_rate * (1 + burden_pct / 100)
    margin = bill_rate - cost
    return {"cost": cost, "margin": margin, "margin_pct": (margin / bill_rate * 100) if bill_rate else 0.0,
            "markup_pct": (bill_rate / pay_rate - 1) * 100 if pay_rate else 0.0}


# ---------------------------------------------------------------------------
# Boolean sourcing strings
# ---------------------------------------------------------------------------
TITLE_SYNONYMS = {
    "Aerospace engineers": ["aerospace engineer", "design engineer", "responsible engineer", "structures engineer",
                            "propulsion engineer", "mechanical design engineer"],
    "Mechanical engineers": ["mechanical engineer", "design engineer", "product engineer", "mechanical design engineer",
                             "test engineer", "R&D engineer"],
    "Electrical engineers": ["electrical engineer", "power engineer", "controls engineer", "power systems engineer",
                             "electrical design engineer"],
    "Electronics engineers": ["electronics engineer", "hardware engineer", "electrical engineer", "PCB design engineer",
                              "embedded hardware engineer"],
    "Industrial engineers": ["industrial engineer", "manufacturing engineer", "process engineer", "quality engineer",
                             "continuous improvement engineer", "production engineer"],
    "Civil engineers": ["civil engineer", "project engineer", "site engineer", "structural engineer",
                        "transportation engineer", "water resources engineer"],
    "Environmental engineers": ["environmental engineer", "water resources engineer", "wastewater engineer",
                                "environmental project engineer"],
    "Engineers, all other": ["engineer", "systems engineer", "test engineer", "reliability engineer"],
    "Architectural & engineering managers": ["engineering manager", "director of engineering", "engineering lead",
                                             "chief engineer"],
    "Civil engineering technologists & technicians": ["civil engineering technician", "engineering technician",
                                                      "CAD technician", "field technician"],
    "Architectural & civil drafters": ["civil drafter", "CAD drafter", "civil designer", "Civil 3D designer"],
    "Mechanical drafters": ["mechanical drafter", "mechanical designer", "CAD designer", "design drafter"],
}


def _q(term: str) -> str:
    term = term.strip()
    return f'"{term}"' if " " in term else term


def boolean_strings(titles: list[str], must: list[str], preferred: list[str] | None = None,
                    industries: list[str] | None = None) -> dict:
    """Broad: any title AND any must-have skill. Narrow: any title AND every must-have AND an industry term.
    Duplicates are dropped; empty parts are left out rather than producing an invalid string."""
    def ors(items):
        items = list(dict.fromkeys(i.strip() for i in items if i and i.strip()))
        return "(" + " OR ".join(_q(i) for i in items) + ")" if items else ""
    t, m, ind = ors(titles), [x for x in must if x.strip()], ors(industries or [])
    broad = " AND ".join(p for p in (t, ors(m[:3] + (preferred or [])[:2])) if p)
    narrow = " AND ".join(p for p in [t] + [_q(x) for x in m] + [ind] if p)
    return {"broad": broad, "narrow": narrow}


# ---------------------------------------------------------------------------
# Geography: distances between metros and cost-of-living (BEA Regional Price Parities)
# ---------------------------------------------------------------------------
def miles_between(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in miles between two points (haversine)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 3958.8 * 2 * math.asin(math.sqrt(a))


def price_equivalent(pay: float, rpp_from: float, rpp_to: float) -> float:
    """Pay needed in the destination for the same buying power, using BEA price levels (U.S. = 100)."""
    return pay * rpp_to / rpp_from


# ---------------------------------------------------------------------------
# Client decision brief
# ---------------------------------------------------------------------------
def reach_text(pct: float | None, phrase: str = "") -> str:
    """What a pay ceiling typically buys, using the seniority bands above (a rule of thumb, not a pay scale)."""
    if pct is None:
        return ("Sits above typical pay for all experience levels" if "above" in phrase
                else "Matches entry-level pay; below what most experienced engineers earn")
    p = round(pct)
    if p < 25:
        return "Matches entry-level pay; below what most experienced engineers earn"
    if p < 50:
        return "Matches typical intermediate (3-5 year) pay; below what most senior candidates earn"
    if p < 63:
        return "Reaches the lower half of typical senior (6-10 year) pay"
    if p < 75:
        return "Covers most typical senior (6-10 year) pay"
    return "Covers senior pay and reaches lead / principal candidates"


def pay_options(row: pd.Series, factor: float, band_lo: float, band_hi: float, *, stretch: float | None = None,
                rec: tuple[float, float] | None = None, cuts: tuple = DEFAULT_CUTS) -> list[dict]:
    """Pay choices for the client, each judged by where its ceiling lands in the local market.
    Current range first, then any recommended range and approved exception, then market reference
    points (median, 75th percentile) when the current ceiling is below them. At most five rows."""
    def opt(name, lo, hi):
        p, ph = percentile_of(hi, row, factor)
        return {"option": name, "lo": lo, "hi": hi, "pct": p, "phrase": ph,
                "position": positioning(p, ph, cuts), "reach": reach_text(p, ph)}
    out = [opt("Current range" if band_lo != band_hi else "Current offer", band_lo, band_hi)]
    if rec and rec[1] > 0:
        out.append(opt("Recommended range", rec[0] or rec[1], rec[1]))
    if stretch and stretch > band_hi:
        out.append(opt("Approved exception", band_hi, stretch))
    ceilings = [o["hi"] for o in out]
    for p_, name in ((50, "Ceiling at market median"), (75, "Ceiling at 75th percentile")):
        v = pay_at(p_, row, factor)
        if v and v > band_hi * 1.01 and all(abs(v - c) > 0.02 * v for c in ceilings):
            out.append(opt(name, band_lo, round(v, -3)))
            ceilings.append(v)
    return [out[0]] + sorted(out[1:], key=lambda o: o["hi"])[:4]
