"""
Engineering Offer Competitiveness Checker
=========================================
Where does a salary offer, or a pay band, land in the local pay distribution for an engineering role?

Data: BLS Occupational Employment and Wage Statistics (OEWS): annual pay percentiles by metro, plus
national pay by industry (NAICS) for the optional industry adjustment.
Run locally (from the repo root):   streamlit run tools/offer-checker/app.py
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

import altair as alt
import pandas as pd
import streamlit as st

from urllib.parse import urlencode

import importlib

import pay_math

importlib.reload(pay_math)  # the hosted app can keep an old copy in memory after an update

from pay_math import (LEVEL_BANDS, PCT_COLS, TITLE_ROLES, band_coverage, comp_note, competitor_view, industry_note,
                      level_verdict, md_money, money, ordinal, pay_at, percentile_of, search_difficulty, short,
                      annualize, hourly_equivalent, requisition_flags, sourcing_strategy, switching_target)

HERE = Path(__file__).parent
DATA = HERE / "oews_engineering_pay.csv"
IND_DATA = HERE / "oews_industry_pay.csv"
PRESSURE = HERE / "metro_pressure.csv"
COMP_EMP = HERE / "competitor_pay.csv"
COMP_DIST = HERE / "competitor_pay_dist.csv"
APP_URL = "https://engineering-offer-checker.streamlit.app/"
ACCENT, GREY, BAND = "#1f6feb", "#8c959f", "#1f6feb"
SMALL_SAMPLE = 300          # below this many workers, BLS estimates are noisier
REPO = "https://github.com/TylerRyan432/engineering-shortage-analysis"
NO_TITLE, NO_COMPARE, ALL_IND = "(choose a BLS role directly)", "(none)", "All industries"

st.set_page_config(page_title="Engineering Offer Checker", page_icon="📐", layout="centered")


def show(fn, obj, **kw):
    """Full-width display that works on old and new Streamlit versions."""
    try:
        return fn(obj, width="stretch", **kw)
    except TypeError:
        return fn(obj, use_container_width=True, **kw)


def stamp(p: Path) -> float:
    """File modification time, so cached data reload when a data file changes."""
    return p.stat().st_mtime if p.exists() else 0.0


@st.cache_data
def load(version: float = 0.0) -> pd.DataFrame:
    return pd.read_csv(DATA, dtype={"AREA": str})


@st.cache_data
def load_industry(version: float = 0.0) -> pd.DataFrame | None:
    return pd.read_csv(IND_DATA, dtype={"NAICS": str}) if version else None


@st.cache_data
def load_pressure(version: float = 0.0) -> pd.DataFrame | None:
    return pd.read_csv(PRESSURE, dtype={"AREA": str}) if version else None


@st.cache_data
def load_competitors(version: float = 0.0) -> tuple[pd.DataFrame, pd.DataFrame] | None:
    if not version or not COMP_DIST.exists():
        return None
    return (pd.read_csv(COMP_EMP, dtype={"AREA": str}), pd.read_csv(COMP_DIST, dtype={"AREA": str}))


def months_since_survey(year: int) -> int:
    """OEWS estimates are for May of the survey year."""
    t = date.today()
    return max(0, (t.year - year) * 12 + (t.month - 5))


def param(name: str, default):
    """Read a value from the URL, so a check can be shared as a link."""
    try:
        v = st.query_params.get(name)
    except Exception:
        return default
    return v if v not in (None, "") else default


def int_param(name: str, default: int) -> int:
    try:
        return min(max(int(float(param(name, default))), 20_000), 600_000)
    except ValueError:
        return default


def pick(label, options, default, **kw):
    return st.selectbox(label, options, index=options.index(default) if default in options else 0, **kw)


def rank_label(p, ph):
    return ordinal(round(p)) if p is not None else ph.replace(" the ", " ").replace(" percentile", "")


# ---------------------------------------------------------------------------
# Inputs
# ---------------------------------------------------------------------------
d = load(stamp(DATA))
ind = load_industry(stamp(IND_DATA))
pressure = load_pressure(stamp(PRESSURE))
competitors = load_competitors(stamp(COMP_EMP) + stamp(COMP_DIST))
year = int(d["YEAR"].max())
occupations = sorted(d["OCCUPATION"].unique())

st.title("Engineering Offer Competitiveness Checker")
st.caption(f"Where does a salary or pay band land in the local pay range? Based on BLS pay data for May {year}.")

titles = [NO_TITLE] + list(TITLE_ROLES)
title = pick("Job title (optional shortcut)", titles, param("title", NO_TITLE),
             help="Picks the BLS occupation(s) that usually cover this title. BLS classifies jobs by duties, "
                  "not titles, so many titles straddle two occupations; the app compares both.")

# When the title changes, its suggested roles win; otherwise keep what's in the URL (shared links).
title_changed = st.session_state.get("_last_title", param("title", NO_TITLE)) != title
st.session_state["_last_title"] = title
t_primary, t_alt = TITLE_ROLES.get(title, (None, None))
role_default = t_primary if (title_changed and t_primary) else param("role", t_primary or "Civil engineers")
occ = pick("BLS role", occupations, role_default)

compare_opts = [NO_COMPARE] + [o for o in occupations if o != occ]
compare_default = (t_alt or NO_COMPARE) if title_changed and t_primary else param("role2", t_alt or NO_COMPARE)
occ2 = pick("Compare with a second role (optional)", compare_opts, compare_default,
            help="Useful when a job could be classed either way, e.g. an aerospace design engineer "
                 "competing with both aerospace and mechanical employers.")
occ2 = None if occ2 == NO_COMPARE else occ2

areas = d[d["OCCUPATION"] == occ]
metros = ["United States"] + sorted(m for m in areas["AREA_TITLE"].unique() if m != "United States")
metro = pick("Metro area", metros, param("metro", "United States"),
             help="BLS metropolitan statistical areas. 'United States' = national figures.")

industry = ALL_IND
if ind is not None:
    ind_opts = [ALL_IND] + sorted(ind.loc[ind["OCCUPATION"] == occ, "INDUSTRY"].unique())
    industry = pick("Hiring industry (optional)", ind_opts, param("industry", ALL_IND),
                    help="Adjusts local pay by how much this industry pays the role nationally, relative to all "
                         "industries. BLS publishes industry pay nationally only, so this is an estimate.")

modes = ["Single salary", "Pay band"]
mode = st.radio("Compare", modes, index=1 if param("mode", "") == "band" else 0, horizontal=True)
col_a, col_b = st.columns([3, 2])
if mode == "Pay band":
    lo_c, hi_c = col_a.columns(2)
    band_lo = lo_c.number_input("Band minimum ($)", 20_000, 600_000, int_param("salary", 105_000), 1_000)
    band_hi = hi_c.number_input("Band maximum ($)", 20_000, 600_000, int_param("salary_max", 140_000), 1_000)
    band_lo, band_hi = min(band_lo, band_hi), max(band_lo, band_hi)
    offer = band_hi
else:
    offer = col_a.number_input("Base salary offered ($ per year)", 20_000, 600_000,
                               int_param("salary", 105_000), 1_000)
    band_lo = band_hi = offer
is_band = mode == "Pay band" and band_lo != band_hi
levels = list(LEVEL_BANDS)
level = col_b.selectbox("Seniority benchmark (rule of thumb)", levels,
                        index=levels.index(param("level", levels[0])) if param("level", levels[0]) in levels else 0,
                        help="Optional. BLS does not publish pay by experience level. This compares the offer "
                             "with an assumed percentile band for each level (entry 10th–25th, intermediate "
                             "25th–50th, senior 50th–75th, lead 75th–90th). A rule of thumb, not BLS data.")

with st.expander("Adjust BLS data to today"):
    months = months_since_survey(year)
    growth = st.slider("Assumed annual wage growth since the survey (%)", 0.0, 6.0, 3.5, 0.5,
                       help="BLS pay data are for May of the survey year. This ages them forward to today. "
                            "Set to 0 to use the published figures as-is.")
    age = (1 + growth / 100) ** (months / 12)
    st.caption(f"{months} months since May {year}: BLS figures scaled by {age:.3f}.")

qp = {"role": occ, "metro": metro, "salary": str(int(band_lo)), "level": level}
if title != NO_TITLE:
    qp["title"] = title
if occ2:
    qp["role2"] = occ2
if industry != ALL_IND:
    qp["industry"] = industry
if mode == "Pay band":
    qp.update({"mode": "band", "salary_max": str(int(band_hi))})
if not st.session_state.get("_hide_staff", True):
    qp["staffing"] = "show"
try:  # keep the URL in sync so the page can be shared
    st.query_params.clear()
    st.query_params.update(qp)
except Exception:
    pass


def premium_for(role: str) -> float | None:
    if ind is None or industry == ALL_IND:
        return None
    r = ind[(ind["OCCUPATION"] == role) & (ind["INDUSTRY"] == industry)]
    return float(r["PREMIUM"].iloc[0]) if len(r) else None


def area_row(role: str) -> pd.Series | None:
    r = d[(d["OCCUPATION"] == role) & (d["AREA_TITLE"] == metro)]
    return r.iloc[0] if len(r) else None


place = "nationally" if metro == "United States" else f"in {short(metro)}"
prem = premium_for(occ)
factor = age * (prem or 1.0)
row = area_row(occ)
pay_txt = f"{md_money(band_lo)}–{md_money(band_hi)}" if is_band else md_money(offer)

# ---------------------------------------------------------------------------
# Side-by-side comparison (when a second role is chosen)
# ---------------------------------------------------------------------------
if occ2:
    st.markdown(f"#### {'This band' if is_band else 'This offer'} against both roles {place}")
    recs = []
    for role in (occ, occ2):
        r, p = area_row(role), premium_for(role)
        if r is None:
            recs.append({"Role": role, "Local median": "no BLS data here", "Position": "–",
                         "Industry adj.": "–", "Workers": "–"})
            continue
        f = age * (p or 1.0)
        b = band_coverage(band_lo, band_hi, r, f)
        recs.append({
            "Role": role,
            "Local median": money(pay_at(50, r, f)),
            "Position": f"{b['lo_label']} – {b['hi_label']}" if is_band else b["hi_label"],
            "Industry adj.": ("n/a" if industry == ALL_IND else
                              f"{(p - 1) * 100:+.0f}%" if p else "no BLS data"),
            "Workers": f"{r['TOT_EMP']:,.0f}" if pd.notna(r["TOT_EMP"]) else "n/a",
        })
    table = pd.DataFrame(recs)
    if industry == ALL_IND:
        table = table.drop(columns="Industry adj.")
    show(st.dataframe, table, hide_index=True)
    meds = [pay_at(50, area_row(r), age * (premium_for(r) or 1.0)) for r in (occ, occ2) if area_row(r) is not None]
    if len(meds) == 2 and min(meds) > 0:
        gap = (meds[0] / meds[1] - 1) * 100
        st.caption(f"The local median for {occ.lower()} is {abs(gap):.0f}% {'above' if gap >= 0 else 'below'} "
                   f"{occ2.lower()}. If a job could be classed either way, the gap shows what's at stake in "
                   f"which employers you're competing with. Details below are for {occ.lower()}.")
    st.divider()

# ---------------------------------------------------------------------------
# Result for the primary role
# ---------------------------------------------------------------------------
if row is None:
    st.error(f"BLS publishes no pay data for {occ.lower()} {place}.")
    st.stop()

ind_label = "" if prem is None else f" at {industry.split(' (')[0].lower()} employers"
cov = band_coverage(band_lo, band_hi, row, factor)
if is_band:
    st.subheader(f"This band ({pay_txt}) {cov['span']} for {occ.lower()}{ind_label} {place}.")
else:
    pct, phrase = percentile_of(offer, row, factor)
    st.subheader(f"This offer is {phrase} for {occ.lower()}{ind_label} {place}.")

evidence = ["percentile **calculated** from BLS's published 10th–90th percentiles",
            f"aged to today at {growth:.1f}% a year (**modeled**)" if age > 1 else "BLS figures **as published**"]
if prem is not None:
    evidence.append("industry adjustment (**modeled**)")
if LEVEL_BANDS[level]:
    evidence.append("seniority range (**rule of thumb**)")
st.caption("Evidence: " + " · ".join(evidence) + ". Details under *How this is calculated*.")

if industry != ALL_IND:
    if prem is None:
        st.caption(f"BLS has no national pay figure for {occ.lower()} in this industry, so no industry "
                   "adjustment is applied.")
    else:
        st.info(f"**Industry adjustment:** nationally, {industry.split(' (')[0].lower()} "
                f"{industry_note(prem)} for {occ.lower()}. Local figures below are scaled by {prem:.2f}, "
                "an estimate, because BLS doesn't publish industry pay by metro.")

median = pay_at(50, row, factor)
c1, c2, c3 = st.columns(3)
if is_band:
    def tight(lbl):  # keep the metric short enough not to be cut off
        return lbl.replace("below ", "<").replace("above ", ">")
    c1.metric("Band covers", f"{tight(cov['lo_label'])}–{tight(cov['hi_label'])}")
    c1.caption(f"Top of band out-pays {cov['reach_txt']} of local workers in this role")
else:
    c1.metric("Estimated percentile", cov["hi_label"].capitalize())
c2.metric("National median" if metro == "United States" else "Local median", money(median))
top = band_hi
c2.caption(f"{'Band top' if is_band else 'Offer'} is {abs(top / median - 1) * 100:.1f}% "
           f"{'above' if top >= median else 'below'} the median")
published = f"BLS published, May {year}: {money(row['A_MEDIAN'])}"
if prem is not None:
    published += f"; before industry adjustment: {money(row['A_MEDIAN'] * age)}"
c2.caption(published)
emp = row["TOT_EMP"]
c3.metric("Employed nationally" if metro == "United States" else "Employed in this metro",
          f"{emp:,.0f}" if pd.notna(emp) else "n/a")

level_band = LEVEL_BANDS[level]
if level_band:
    lo_pay, hi_pay = pay_at(level_band[0], row, factor), pay_at(level_band[1], row, factor)
    rng = f"{md_money(lo_pay)}–{md_money(hi_pay)} ({ordinal(level_band[0])}–{ordinal(level_band[1])} percentile)"
    p_hi, ph_hi = percentile_of(band_hi, row, factor)
    p_lo, ph_lo = percentile_of(band_lo, row, factor)
    v_hi, v_lo = level_verdict(p_hi, ph_hi, level_band), level_verdict(p_lo, ph_lo, level_band)
    if v_hi == "below":
        what = "The top of the band is" if is_band else "This offer is"
        st.warning(f"**{what} below the assumed range for this level:** {rng}. Reaching {md_money(lo_pay)} "
                   f"(+{md_money(lo_pay - band_hi)}) gets to the bottom of it.")
    elif v_lo == "above":
        st.info(f"**{'The whole band is' if is_band else 'This offer is'} above the assumed range for this level:** {rng}.")
    elif is_band and v_lo == "below":
        st.success(f"**The upper part of the band reaches the assumed range for this level:** {rng}. "
                   "Offers near the bottom of the band would be light for this level.")
    else:
        st.success(f"**Within the assumed range for this level:** {rng}.")
elif not is_band and cov["hi_pct"] is not None and cov["hi_pct"] < 50:
    st.info(f"To reach the median: **{md_money(median)}** (+{md_money(median - offer)}). "
            f"75th percentile: **{md_money(pay_at(75, row, factor))}**.")
elif not is_band and cov["hi_pct"] is not None and cov["hi_pct"] < 75:
    st.info(f"Above the median. The 75th percentile is **{md_money(pay_at(75, row, factor))}**.")
elif is_band and cov["hi_pct"] is not None and cov["hi_pct"] < 50:
    st.info(f"Even the top of the band is below the median (**{md_money(median)}**). Most experienced "
            "candidates in this role already earn more than the band allows.")

if pd.notna(emp) and emp < SMALL_SAMPLE:
    st.caption(f"⚠️ Only about {emp:,.0f} people work in this role here, so BLS's pay estimates are less precise.")

# ---------- Search difficulty ----------
difficulty = None
if metro != "United States":
    tier = None
    if pressure is not None:
        pr = pressure[pressure["AREA"] == str(row["AREA"])]
        tier = pr["tier"].iloc[0] if len(pr) else None
    p_top, ph_top = percentile_of(band_hi, row, factor)
    difficulty = search_difficulty(emp, p_top, ph_top, tier)
    icon = {"Hard": "🔴", "Moderate": "🟠", "Easier": "🟢"}[difficulty["label"]]
    st.markdown(f"#### Search difficulty: {icon} {difficulty['label']}")
    st.markdown("\n".join(f"- {'**' if p else ''}{t}{'**' if p else ''}" for p, t, _ in difficulty["reasons"]))
    st.caption("A rule of thumb from public data (talent pool, pay position, local market pressure), scored 0–7, with pay weighted most. "
               "It can't see niche requirements such as clearances, ITAR, specific software or licensure, "
               "which usually make a search harder.")

# ---------- Pay range chart ----------
pts = pd.DataFrame([{"Percentile": "Median" if p == 50 else f"{ordinal(p)}", "Pay": row[c] * factor}
                    for c, p in PCT_COLS.items() if pd.notna(row[c])])
lo, hi = min(pts["Pay"].min(), band_lo) * 0.92, max(pts["Pay"].max(), band_hi) * 1.05
sc = alt.Scale(domain=[lo, hi], zero=False, nice=False)
x = alt.X("Pay:Q", title="Annual pay ($)", scale=sc,
          axis=alt.Axis(format="$,.0f", tickCount=6))
layers = []
if level_band:
    layers.append(alt.Chart(pd.DataFrame({"Pay": [lo_pay], "Pay2": [hi_pay]}))
                  .mark_rule(color=BAND, opacity=0.18, strokeWidth=26).encode(x=x, x2="Pay2:Q"))
line = pd.DataFrame({"Pay": [pts["Pay"].min()], "Pay2": [pts["Pay"].max()]})
layers.append(alt.Chart(line).mark_rule(color=GREY, strokeWidth=6, opacity=0.35).encode(x=x, x2="Pay2:Q"))
layers.append(alt.Chart(pts).mark_tick(color=GREY, thickness=2, size=26)
              .encode(x=x, tooltip=["Percentile", alt.Tooltip("Pay:Q", format="$,.0f")]))
layers.append(alt.Chart(pts).mark_text(dy=-24, color=GREY, fontSize=11).encode(x=x, text="Percentile"))
if is_band:
    bdf = pd.DataFrame({"Pay": [band_lo], "Pay2": [band_hi], "label": [f"Band {money(band_lo)}–{money(band_hi)}"],
                        "mid": [(band_lo + band_hi) / 2]})
    layers.append(alt.Chart(bdf).mark_rule(color=ACCENT, strokeWidth=8).encode(x=x, x2="Pay2:Q"))
    layers.append(alt.Chart(bdf).mark_text(dy=24, color=ACCENT, fontSize=12, fontWeight="bold")
                  .encode(x=alt.X("mid:Q", scale=sc), text="label"))
else:
    odf = pd.DataFrame({"Pay": [offer], "label": [f"Offer {money(offer)}"]})
    layers.append(alt.Chart(odf).mark_point(color=ACCENT, size=260, filled=True, shape="diamond").encode(x=x))
    layers.append(alt.Chart(odf).mark_text(dy=24, color=ACCENT, fontSize=12, fontWeight="bold")
                  .encode(x=x, text="label"))
chart = alt.layer(*layers).properties(height=150, padding={"top": 28, "left": 10, "right": 20, "bottom": 5})
show(st.altair_chart, chart)
if level_band:
    st.caption("Shaded: the assumed range for the selected seniority (rule of thumb, not BLS data).")

# ---------- Requisition check ----------
req_flags = None
with st.expander("Check the requisition (optional): what will constrain this search?"):
    r1, r2 = st.columns(2)
    years_req = r1.number_input("Years of experience required", 0, 40, 0, 1)
    on_site = r2.selectbox("Work arrangement", ["Hybrid", "On-site only", "Remote"])
    r3, r4 = st.columns(2)
    clearance = r3.selectbox("Security clearance", ["None", "Must be able to obtain", "Active clearance required"])
    license_req = r4.selectbox("Professional license (e.g. PE)", ["Not required", "Preferred", "Required"])
    r5, r6 = st.columns(2)
    relocation = r5.checkbox("Relocation assistance offered")
    citizenship = r6.checkbox("U.S. citizenship / ITAR required")
    must_txt = st.text_area("Must-have skills or tools, one per line", height=90,
                            placeholder="PTC Creo\nGD&T\nComposite pressure vessels")
    must_haves = len([ln for ln in must_txt.splitlines() if ln.strip()])
    touched = (years_req > 0 or on_site != "Hybrid" or relocation or citizenship or clearance != "None"
               or license_req != "Not required" or must_haves > 0)
    if touched:
        p_req, ph_req = percentile_of(band_hi, row, factor)
        req_flags = requisition_flags(top_pct=p_req, top_phrase=ph_req, pool=emp, years=years_req,
                                      on_site=on_site, relocation=relocation, clearance=clearance,
                                      citizenship=citizenship, license_req=license_req, must_haves=must_haves)
        if not req_flags:
            st.success("Nothing in these requirements stands out as a major constraint.")
        icons = {"Restrictive": "🔴", "Concern": "🟠", "Watch": "🟡"}
        for lvl, issue, tip in req_flags:
            st.markdown(f"{icons[lvl]} **{lvl}: {issue}.** {tip}.")
        st.caption("Rule-based flags from what you entered plus the pay data above (**rule of thumb**, not a "
                   "score). They point to what to discuss with the client, not what will happen.")
    else:
        st.caption("Enter what the job requires to see which requirements are most likely to slow the search, "
                   "with a suggested fix for each. Flags also go into the copy-ready summary.")

# ---------- Recent employer wage filings (H-1B) ----------
comp_for_note = None
if competitors is not None:
    c_emp, c_dist = competitors
    where = "nationally" if metro == "United States" else place
    st.markdown(f"#### Recent employer wage filings: {occ.lower()} {where}")
    hide_staff = st.checkbox("Hide staffing and IT-services firms", value=param("staffing", "hide") == "hide",
                             help="Firms such as Infosys, HCL or L&T often file for engineers they place at client "
                                  "sites, so they are not direct competitors for a hire. Flagged by name, so a few "
                                  "may slip through.", key="_hide_staff")

    def comp_slice(area):
        e = c_emp[(c_emp["AREA"] == area) & (c_emp["OCCUPATION"] == occ)]
        if hide_staff:
            e = e[~e["STAFFING"].astype(bool)]
        d_ = c_dist[(c_dist["AREA"] == area) & (c_dist["OCCUPATION"] == occ)
                    & (c_dist["SCOPE"] == ("direct" if hide_staff else "all"))]
        return e, d_

    area_code = "99" if metro == "United States" else str(row["AREA"])
    e_rows, d_rows = comp_slice(area_code)
    scope = "nationally" if metro == "United States" else "locally"
    if metro != "United States" and e_rows["FILINGS"].sum() < 5:
        n_local = int(e_rows["FILINGS"].sum())
        st.caption(("No" if n_local == 0 else f"Only {n_local}") + " filings for this role here, "
                   "too few to quote. Showing national filings instead.")
        e_rows, d_rows = comp_slice("99")
        scope = "nationally"
    if len(e_rows):
        period = e_rows["PERIOD"].iat[0]
        view = competitor_view(e_rows, d_rows.iloc[0] if len(d_rows) else None, band_hi)
        what = "the top of the band" if is_band else "this offer"
        msg = (f"{view['employers']:,} employers filed {view['filings']:,} H-1B wage filings for this role {scope} "
               f"({period}).")
        if view["share_above"] is not None:
            msg += f" **About {view['share_above']:.0f}% commit more than {what}** ({md_money(band_hi)})."
        st.markdown(msg)
        top = e_rows.sort_values("FILINGS", ascending=False).head(10)
        lead_share = top["FILINGS"].iat[0] / view["filings"]
        warn = []
        if view["filings"] < 20:
            warn.append(f"only {view['filings']} filings, so treat these as examples of what specific employers "
                        "offered, not a market rate")
        if view["employers"] > 1 and lead_share > 0.25:
            warn.append(f"{top['EMPLOYER'].iat[0]} accounts for {lead_share:.0%} of filings, so one employer "
                        "shapes these figures")
        if warn:
            st.caption("⚠️ " + "; ".join(w[0].upper() + w[1:] for w in warn) + ".")
        table = {"Employer": top["EMPLOYER"],
                 "Filings": top["FILINGS"].astype(int),
                 "Median filed wage": [money(x) for x in top["WAGE_MEDIAN"]],
                 "Range": [f"{money(a)}–{money(b)}" for a, b in zip(top["WAGE_MIN"], top["WAGE_MAX"])],
                 "Typical title": top["TOP_TITLE"]}
        if not hide_staff:
            table["Type"] = ["Staffing / IT services" if f else "Direct employer" for f in top["STAFFING"].astype(bool)]
        show(st.dataframe, pd.DataFrame(table), hide_index=True)
        st.caption("Source: U.S. Department of Labor H-1B wage filings (LCA disclosure data). Each is the wage an "
                   "employer committed to pay a visa worker. These are filings, not open jobs or completed hires. "
                   "Only visa-sponsoring employers appear, so defense and ITAR-restricted employers are "
                   "under-represented, and seniority varies within each employer's filings. Not adjusted for "
                   "industry or to today.")
        if citizenship:
            st.caption("ℹ️ This role requires U.S. citizenship, so these visa filings are context, not direct "
                       "competitors, and they are left out of the copy-ready summary.")
        elif view["filings"] >= 5:
            comp_for_note = {**view, "scope": scope, "period": period, "top": band_hi}
    else:
        st.caption("No filings for this role here.")

# ---------- Copy-ready summary ----------
st.markdown("#### Copy-ready summary")
second = None
if occ2 and area_row(occ2) is not None:
    r2, f2 = area_row(occ2), age * (premium_for(occ2) or 1.0)
    second = {"role": occ2, "cov": band_coverage(band_lo, band_hi, r2, f2), "median": pay_at(50, r2, f2)}
note = comp_note(published_median=float(row["A_MEDIAN"]), 
    title="" if title == NO_TITLE else title, role=occ, place=short(metro) if metro != "United States" else "United States",
    pay_txt=f"{money(band_lo)}–{money(band_hi)}" if is_band else money(offer), is_band=is_band, cov=cov,
    median=median, ind_label=ind_label, second=second,
    to_median=(median - band_hi) if band_hi < median else None, difficulty=difficulty, year=year,
    link=APP_URL + "?" + urlencode(qp), competitors=comp_for_note, flags=req_flags)
try:
    st.code(note, language=None, wrap_lines=True)
except TypeError:
    st.code(note, language=None)
st.caption("Use the copy icon at the top right of the box, then paste into an email. Edit freely.")

# ---------- Where to source ----------
st.markdown("#### Where to source")
st.caption(f"Metros with 500+ {occ.lower()}, sorted by sourcing priority: how {'the top of your band' if is_band else 'your offer'} "
           "would rank in local pay there" + (" (with the same industry adjustment)" if prem else "")
           + ", and how much talent the metro has.")
rank = {"Primary": 0, "Needs a strong pitch": 1, "Secondary": 2, "Low priority": 3}
rows = []
for _, r in areas[(areas["AREA_TITLE"] != "United States") & (areas["TOT_EMP"] >= 500)].iterrows():
    b = band_coverage(band_lo, band_hi, r, factor)
    strat = sourcing_strategy(b["hi_pct"], b["hi_phrase"], r.get("LOC_QUOTIENT"), r["TOT_EMP"])
    lq = r.get("LOC_QUOTIENT")
    rows.append({"Metro": short(r["AREA_TITLE"]), "Priority": strat,
                 "Workers": int(r["TOT_EMP"]),
                 "Concentration": f"{lq:.1f}×" if pd.notna(lq) else "n/a",
                 ("Band covers" if is_band else "Pay ranks"):
                     f"{b['lo_label']}–{b['hi_label']}" if is_band else b["hi_label"],
                 "Local median": money(r["A_MEDIAN"] * factor),
                 "_r": rank[strat]})
if rows:
    src = pd.DataFrame(rows).sort_values(["_r", "Workers"], ascending=[True, False]).drop(columns="_r")
    counts = src["Priority"].value_counts()
    st.markdown(" · ".join(f"**{counts.get(k, 0)}** {k.lower()}" for k in rank))
    show(st.dataframe, src.head(15), hide_index=True)
    with st.expander(f"All {len(src)} metros"):
        show(st.dataframe, src, hide_index=True)
    st.caption("**Primary:** pay ranks at or above the local median and the metro has deep talent (5,000+ in the "
               "role, or 500+ and at least 1.2× the national concentration). **Needs a strong pitch:** deep talent, "
               "but your pay ranks below their median, so lead with relocation, remote days or career upside. "
               "**Secondary:** competitive pay, thinner talent. Concentration is BLS's location quotient: 2.0× "
               "means the role makes up twice its national share of local jobs. Workers are employed, not "
               "necessarily looking (**rule of thumb**).")
else:
    st.caption("No metros with 500+ workers in this role.")

# ---------- Calculators ----------
with st.expander("Calculators: candidate raise and contract rates"):
    st.markdown("**What will it take to move a candidate?**")
    k1, k2 = st.columns(2)
    current = k1.number_input("Candidate's current base pay ($)", 20_000, 600_000,
                              int(round(median / 1_000) * 1_000), 1_000)
    raise_pct = k2.slider("Raise needed to move (%)", 0, 30, 10)
    target = switching_target(current, raise_pct)
    _, ph_t = percentile_of(target, row, factor)
    gap = target - band_hi
    vs = (f"{md_money(gap)} above the top of the band" if is_band else f"{md_money(gap)} above this offer") \
        if gap > 0 else ("within the band" if is_band and target >= band_lo else
                         "below the band" if is_band else "covered by this offer")
    st.markdown(f"Target offer: **{md_money(target)}** (+{md_money(target - current)}), which is {ph_t} for "
                f"{occ.lower()} {place} and {vs}.")
    st.caption("Illustrative: the raise is your assumption, not a measured switching premium. Set it from what "
               "candidates tell you.")
    st.markdown("**Contract rate and annual salary**")
    q1, q2, q3 = st.columns(3)
    rate = q1.number_input("Hourly rate ($)", 10.0, 500.0, float(round(hourly_equivalent(band_hi))), 1.0)
    hours = q2.number_input("Hours per week", 10, 80, 40, 1)
    weeks = q3.number_input("Paid weeks per year", 30, 52, 52, 1)
    annual = annualize(rate, hours, weeks)
    _, ph_a = percentile_of(annual, row, factor)
    st.markdown(f"**{md_money(rate)}/hour** is **{md_money(annual)} a year** at straight time, {ph_a} for "
                f"{occ.lower()} {place}. {'The top of the band' if is_band else 'The offer'} works out to "
                f"**{md_money(hourly_equivalent(band_hi))}/hour** at 40 hours × 52 weeks.")
    st.caption("Straight time only: no overtime, benefits, bonuses or paid time off. Contractors usually cover "
               "their own benefits and gaps between assignments, so contract rates tend to run above the salary "
               "equivalent.")

# ---------- Industry view ----------
if ind is not None:
    with st.expander(f"Which industries pay {occ.lower()} the most (national)"):
        iv = ind[ind["OCCUPATION"] == occ].sort_values("PREMIUM", ascending=False)
        if iv.empty:
            st.caption("No industry figures for this role.")
        else:
            show(st.dataframe, pd.DataFrame({
                "Industry": iv["INDUSTRY"],
                "vs all industries": [f"{(p - 1) * 100:+.0f}%" for p in iv["PREMIUM"]],
                "National median": [money(m * age) for m in iv["A_MEDIAN"]],
                "Workers": [f"{e:,.0f}" for e in iv["TOT_EMP"]],
            }), hide_index=True)
            st.caption("Curated list of industries that hire engineers. Industries with fewer than 200 workers "
                       "in the role are left out.")

st.caption("🔗 The page address updates with your inputs, so you can copy it to share this exact check.")

# ---------- Method ----------
with st.expander("How this is calculated"):
    st.markdown(f"""
- **Data:** BLS Occupational Employment and Wage Statistics (OEWS), May {year}. BLS publishes annual pay at the
  10th, 25th, 50th, 75th and 90th percentiles for each occupation and metro.
- **Percentile estimate:** interpolated between those five points on a log scale. Pay below the 10th or above
  the 90th percentile is reported as such, because BLS publishes nothing beyond them.
- **Pay bands:** both ends are placed on the same distribution. "Out-pays X% of local workers" is the percentile
  of the top of the band.
- **Job-title shortcuts:** BLS classifies jobs by duties, not titles. The shortcuts pick the occupations a title
  usually falls under; check the duties if a role is unusual.
- **Industry adjustment:** BLS publishes pay by industry (4-digit NAICS) nationally only. The app scales the local
  distribution by the industry's national median for the role divided by the all-industry median. That assumes
  the industry gap is similar everywhere, so treat it as an estimate.
- **Seniority benchmark (rule of thumb, not BLS data):** OEWS pools all experience levels, and BLS does not
  publish pay by years of experience. The bands (entry 10th–25th, intermediate 25th–50th, senior 50th–75th,
  lead 75th–90th) are an assumption. Specialty, clearance and licensure can move a candidate well outside them.
- **Aging:** figures are scaled to today at the growth rate you choose (default 3.5% a year).
- **What BLS counts as pay:** base wages plus incentive pay such as production bonuses and commissions. It excludes overtime, nonproduction bonuses (such as year-end or signing bonuses), equity and employer-paid benefits.
- **Not advice:** a quick market check, not a compensation study. Licensure (PE), clearances and niche
  specialties can move pay well outside these ranges.

Code, data and tests: [{REPO.split('github.com/')[1]}]({REPO}/tree/main/tools/offer-checker)
""")
