"""
Engineering Market Intelligence
===============================
Compensation, talent markets and hiring strategy for engineering searches, from public data:
BLS Occupational Employment and Wage Statistics (pay percentiles, employment, location quotients,
industry pay) and DOL LCA wage filings.

Run locally (from the repo root):   streamlit run tools/offer-checker/app.py
"""

from __future__ import annotations

import importlib
import json
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlencode

import altair as alt
import pandas as pd
import streamlit as st

import pay_math
from filing_records import aggregate_records, exact_share, filter_records

importlib.reload(pay_math)  # the hosted app can keep an old copy in memory after an update

from pay_math import (DEFAULT_CUTS, POSITIONS, TITLE_SYNONYMS, boolean_strings, contract_margin,  # noqa: E402
                      offer_package, miles_between, price_equivalent)
from pay_math import (INSUFFICIENT, LEVEL_BANDS, NOT_SPECIFIED, PCT_COLS, POTENTIAL, SIGNIFICANT,  # noqa: E402
                      TITLE_ROLES, annualize, band_coverage, comp_note, competitor_view, hourly_equivalent,
                      industry_note, level_verdict, md_money, money, ordinal, pay_at, percentile_of, positioning,
                      relocation_equivalent, requisition_flags, search_difficulty, short, sourcing_strategy,
                      switching_target, pay_options)

try:
    import report

    importlib.reload(report)
    HAS_PDF = True
except Exception:          # fpdf2 not installed locally: the app still runs, without the PDF button
    HAS_PDF = False

HERE = Path(__file__).parent
DATA = HERE / "oews_engineering_pay.csv"
IND_DATA = HERE / "oews_industry_pay.csv"
PRESSURE = HERE / "metro_pressure.csv"
COMP_EMP = HERE / "competitor_pay.csv"
COMP_DIST = HERE / "competitor_pay_dist.csv"
COMP_RECORDS = HERE / "competitor_filings.csv.gz"
GEO = HERE / "metro_geo.csv"
US_MAP = "https://cdn.jsdelivr.net/npm/vega-datasets@2/data/us-10m.json"
APP_URL = "https://engineering-offer-checker.streamlit.app/"
REPO = "https://github.com/TylerRyan432/engineering-shortage-analysis"
DOL_URL = "https://www.dol.gov/agencies/eta/foreign-labor/performance"
BLS_URL = "https://www.bls.gov/oes/"
ECI_DATA = HERE / "eci_wage_growth.json"
try:
    eci = json.loads(ECI_DATA.read_text())
    assert 0 <= float(eci["annual_pct"]) <= 20
except (OSError, ValueError, KeyError, TypeError, AssertionError):
    eci = None

NAVY, BLUE, TEAL, AMBER, SLATE, GREY = "#10243B", "#2563EB", "#0D9488", "#D97706", "#F1F5F9", "#8C959F"
SMALL_SAMPLE = 300
NO_TITLE, NO_COMPARE, ALL_IND = "(choose a BLS role directly)", "(none)", "All industries"
BADGE = {POSITIONS[0]: "red", POSITIONS[1]: "orange", POSITIONS[2]: "blue", POSITIONS[3]: "green",
         POSITIONS[4]: "green", "Insufficient data": "gray",
         SIGNIFICANT: "red", POTENTIAL: "orange", INSUFFICIENT: "gray"}

st.set_page_config(page_title="Engineering Market Intelligence", page_icon=":material/engineering:",
                   layout="wide", initial_sidebar_state="collapsed" if st.query_params.get("view") == "briefing" else "expanded")
# Let metric values wrap instead of cutting off (e.g. "$105–140k" on narrow cards). If Streamlit changes
# its markup this rule is ignored and the default metric style applies.
st.markdown("<style>[data-testid='stMetricValue']{font-size:clamp(1.1rem,1.7vw,1.75rem);white-space:normal;overflow:visible;overflow-wrap:anywhere;}"
            "[data-testid='stMetricValue'] *{white-space:normal;overflow:visible;text-overflow:clip;}</style>",
            unsafe_allow_html=True)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def show(fn, obj, **kw):
    """Full-width display that works on old and new Streamlit versions."""
    try:
        return fn(obj, width="stretch", **kw)
    except TypeError:
        return fn(obj, use_container_width=True, **kw)


def card():
    try:
        return st.container(border=True)
    except TypeError:
        return st.container()


def badge(text: str) -> str:
    return f":{BADGE.get(text, 'gray')}-background[{text}]"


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
    return pd.read_csv(COMP_EMP, dtype={"AREA": str}), pd.read_csv(COMP_DIST, dtype={"AREA": str})


@st.cache_data
def load_filing_records(version: float = 0.0) -> pd.DataFrame | None:
    if not version:
        return None
    try:
        records = pd.read_csv(COMP_RECORDS, dtype={"AREA": str})
        required = {"AREA", "OCCUPATION", "PERIOD", "EMP_KEY", "EMPLOYER_NAME", "JOB_TITLE",
                    "STAFFING", "WAGE", "RECEIVED_DATE", "PW_WAGE_LEVEL", "CASE_STATUS"}
        return records if required.issubset(records.columns) else None
    except (OSError, ValueError):
        return None


def today_pt() -> date:
    """The hosted server runs on UTC; date reports in Pacific time."""
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("America/Los_Angeles")).date()
    except Exception:
        return date.today()


REQ_KEYS = {"req_years": 0, "req_work": NOT_SPECIFIED, "req_reloc": NOT_SPECIFIED, "req_cit": NOT_SPECIFIED,
            "req_export": NOT_SPECIFIED, "req_clear": NOT_SPECIFIED, "req_lic": NOT_SPECIFIED, "req_must": "",
            "req_pref": "", "req_type": NOT_SPECIFIED, "req_rtitle": "", "req_bon_lo": 0.0, "req_bon_hi": 0.0,
            "req_stretch": 0, "req_rec_lo": 0, "req_rec_hi": 0, "req_sell": "", "req_tradeoffs": "",
            "req_decisions": ""}
CUT_KEYS = ("cut1", "cut2", "cut3", "cut4")
KEEP_STATE = ("scenarios", "recent", "report_scen", "saved_searches", "client_pack", "pack_client", "pack_contact")


def settings_to_state(qp_: dict) -> dict:
    """Map link-style settings to the sidebar widgets' session-state keys."""
    def num(v, d, lo=20_000, hi=600_000):
        try:
            return min(hi, max(lo, int(float(v))))
        except (TypeError, ValueError, OverflowError):
            return d
    def rate(v):
        try:
            x = float(v)
            return x if 0 <= x <= 6 else 3.5
        except (TypeError, ValueError):
            return 3.5
    band = qp_.get("mode") == "band"
    t_p, t_a = TITLE_ROLES.get(qp_.get("title", ""), (None, None))
    out = {"w_title": qp_.get("title", NO_TITLE), "w_occ": qp_.get("role", t_p or "Civil engineers"),
           "w_metro": qp_.get("metro", "United States"), "w_mode": "Pay band" if band else "Single salary",
           "w_exp": num(qp_.get("exp"), 0, lo=0), "w_level": qp_.get("level", list(LEVEL_BANDS)[0]),
           "w_occ2": qp_.get("role2", t_a or NO_COMPARE), "w_ind": qp_.get("industry", ALL_IND),
           "w_growth": rate(qp_.get("growth", 3.5)), "w_aging": "BLS ECI proxy" if qp_.get("aging") == "eci" else "Manual annual rate", "w_staff": qp_.get("staffing", "hide") == "hide",
           "w_view": "Client briefing" if qp_.get("view") == "briefing" else "Consultant workspace"}
    if band:
        out.update({"w_lo": num(qp_.get("salary"), 105_000), "w_hi": num(qp_.get("salary_max"), 140_000)})
    else:
        out["w_offer"] = num(qp_.get("salary"), 105_000)
    try:
        link_cuts = tuple(int(x) for x in qp_.get("cuts", "").split(","))
        if len(link_cuts) == 4 and sorted(set(link_cuts)) == list(link_cuts) and all(1 <= x <= 99 for x in link_cuts):
            out.update(dict(zip(CUT_KEYS, link_cuts)))
    except (ValueError, AttributeError):
        pass
    return out


def apply_config(cfg: dict):
    """Callback: load a saved configuration (settings + requisition details) into the setup."""
    for key in [k_ for k_ in st.session_state.keys() if k_ not in KEEP_STATE]:
        del st.session_state[key]
    qp_ = cfg.get("settings", {})
    st.query_params.clear()
    st.query_params.update(qp_)
    st.session_state.update(settings_to_state(qp_))
    st.session_state["_last_title"] = qp_.get("title", NO_TITLE)
    for key, default in REQ_KEYS.items():
        st.session_state[key] = cfg.get("requisition", {}).get(key, default)
    for key, v in zip(CUT_KEYS, cfg.get("assumptions", {}).get("positioning_cutoffs", ())):
        st.session_state[key] = min(99, max(1, int(v)))
    st.session_state["_loaded_from"] = cfg


def config_label(cfg: dict) -> str:
    st_ = cfg.get("settings", {})
    pay_ = (f"${int(st_.get('salary', 0)) / 1000:,.0f}–{int(st_.get('salary_max', 0)) / 1000:,.0f}k"
            if st_.get("mode") == "band" else f"${int(st_.get('salary', 0)) / 1000:,.0f}k")
    return f"{st_.get('title') or st_.get('role', '?')} · {short(st_.get('metro', ''))} · {pay_}"


def reset_all():
    for key in [k_ for k_ in st.session_state.keys() if k_ not in ("scenarios", "saved_searches")]:
        del st.session_state[key]
    st.query_params.clear()


@st.cache_data
def load_geo(version: float = 0.0) -> pd.DataFrame | None:
    return pd.read_csv(GEO, dtype={"AREA": str}) if version else None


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


def int_param(name: str, default: int, lo: int = 20_000) -> int:
    try:
        return min(max(int(float(param(name, default))), lo), 600_000)
    except ValueError:
        return default


def pick(label, options, default, container=st, **kw):
    return container.selectbox(label, options, index=options.index(default) if default in options else 0, **kw)


def krange(lo: float, hi: float) -> str:
    return f"${lo / 1000:,.0f}–{hi / 1000:,.0f}k"


def tight(lbl: str) -> str:
    return lbl.replace("below ", "<").replace("above ", ">")


def kselect(container, label, options, key, default, **kw):
    """Selectbox whose value lives in session state, so saved searches and scenarios can restore it."""
    if st.session_state.get(key) not in options:
        st.session_state[key] = default if default in options else options[0]
    return container.selectbox(label, options, key=key, **kw)


def knum(container, label, lo, hi, key, default, step, **kw):
    if key not in st.session_state:
        st.session_state[key] = min(max(default, lo), hi)
    return container.number_input(label, lo, hi, key=key, step=step, **kw)


def k(x: float) -> str:
    return f"${x / 1000:,.0f}k" if x < 1_000_000 else money(x)


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------
d = load(stamp(DATA))
ind = load_industry(stamp(IND_DATA))
pressure = load_pressure(stamp(PRESSURE))
competitors = load_competitors(stamp(COMP_EMP) + stamp(COMP_DIST))
filing_records = load_filing_records(stamp(COMP_RECORDS))
geo = load_geo(stamp(GEO))
GEO_BY_AREA = {} if geo is None else geo.set_index("AREA").to_dict("index")
RPP_YEAR = int(geo["RPP_YEAR"].dropna().max()) if geo is not None and "RPP_YEAR" in geo and geo["RPP_YEAR"].notna().any() else None
year = int(d["YEAR"].max())
occupations = sorted(d["OCCUPATION"].unique())

# ---------------------------------------------------------------------------
# Sidebar: search setup (every tab reads from here)
# ---------------------------------------------------------------------------
sb = st.sidebar
VIEWS = ["Consultant workspace", "Client briefing"]
if "w_occ" not in st.session_state:                      # first load: start from the link's settings
    for key_, v_ in settings_to_state(dict(st.query_params)).items():
        st.session_state.setdefault(key_, v_)
view = sb.radio("View", VIEWS, horizontal=True, key="w_view",
                help="Client briefing is a clean, presentation-ready page without the analysis controls.")
sb.markdown("### Search setup")
sb.button("New search (reset inputs)", on_click=reset_all,
          help="Clear every input and start a new search. Saved scenarios are kept.")

titles = [NO_TITLE] + list(TITLE_ROLES)
title = kselect(sb, "Job title (shortcut)", titles, "w_title", NO_TITLE,
                help="Picks the BLS occupation(s) that usually cover this title. BLS classifies jobs by duties, "
                     "not titles, so many titles straddle two occupations.")
title_changed = st.session_state.get("_last_title", title) != title
st.session_state["_last_title"] = title
t_primary, t_alt = TITLE_ROLES.get(title, (None, None))
if title_changed and t_primary:
    st.session_state["w_occ"] = t_primary
    st.session_state["w_occ2"] = t_alt or NO_COMPARE
occ = kselect(sb, "BLS occupation", occupations, "w_occ", "Civil engineers")

areas = d[d["OCCUPATION"] == occ]
metros = ["United States"] + sorted(m for m in areas["AREA_TITLE"].unique() if m != "United States")
metro = kselect(sb, "Hiring location (metro)", metros, "w_metro", "United States",
                help="BLS metropolitan statistical areas. 'United States' = national figures.")

modes = ["Single salary", "Pay band"]
mode = sb.radio("Compensation", modes, horizontal=True, key="w_mode")
if mode == "Pay band":
    c_lo, c_hi = sb.columns(2)
    band_lo = knum(c_lo, "Band minimum ($)", 20_000, 600_000, "w_lo", st.session_state.get("w_offer", 105_000), 1_000)
    band_hi = knum(c_hi, "Band maximum ($)", 20_000, 600_000, "w_hi", max(band_lo, 140_000), 1_000)
    if band_lo > band_hi:
        sb.warning("The band minimum is above the maximum, so the two have been swapped for the analysis.")
    band_lo, band_hi = min(band_lo, band_hi), max(band_lo, band_hi)
    offer = band_hi
else:
    offer = knum(sb, "Base salary offered ($ per year)", 20_000, 600_000, "w_offer",
                 st.session_state.get("w_lo", 105_000), 1_000)
    band_lo = band_hi = offer
is_band = mode == "Pay band" and band_lo != band_hi
expected = knum(sb, "Expected hiring salary ($, optional)", 0, 600_000, "w_exp", 0, 1_000,
                help="What the client realistically expects to pay, if different from the posted figure. "
                     "Leave at 0 if not known.")
expected = expected if expected > 0 else None
if expected and mode == "Pay band" and not band_lo <= expected <= band_hi:
    sb.warning("The expected hiring salary is outside the band. It is still used as entered; check whether the "
               "band or the expected figure needs updating.")
levels = list(LEVEL_BANDS)
level = kselect(sb, "Seniority benchmark (rule of thumb)", levels, "w_level", levels[0],
                help="BLS does not publish pay by experience level. Each level maps to an assumed percentile band "
                     "(entry 10th–25th, intermediate 25th–50th, senior 50th–75th, lead 75th–90th).")

with sb.expander("Client report details (optional)"):
    st.caption("Used in the client report. These stay on this screen and are not put in shared links.")
    for key_ in ("req_rtitle", "req_bon_lo", "req_bon_hi", "req_stretch", "req_rec_lo", "req_rec_hi", "req_sell",
                 "req_tradeoffs", "req_decisions"):
        st.session_state.setdefault(key_, REQ_KEYS[key_])
    report_title = st.text_input("Role title on reports", key="req_rtitle", placeholder="e.g. Senior Test Engineer",
                                 help="The client's own job title. Leave blank to use the shortcut or BLS occupation.").strip()
    bc1, bc2 = st.columns(2)
    bonus_lo = bc1.number_input("Target bonus from (% of base)", 0.0, 100.0, step=0.5, key="req_bon_lo")
    bonus_hi = bc2.number_input("to (%, optional)", 0.0, 100.0, step=0.5, key="req_bon_hi")
    bonus_lo, bonus_hi = (min(bonus_lo, bonus_hi), max(bonus_lo, bonus_hi)) if bonus_hi else (bonus_lo, bonus_lo)
    if not bonus_lo:
        bonus_lo = bonus_hi
    stretch = st.number_input("Exception maximum ($, optional)", 0, 1_000_000, step=1_000, key="req_stretch",
                              help="The most the client would approve for an exceptional candidate, if above the "
                                   "posted pay. Shown as its own percentile; the posted pay is still the benchmark.")
    stretch = stretch if stretch and stretch > band_hi else None
    rc1, rc2 = st.columns(2)
    rec_lo = rc1.number_input("Recommended range from ($)", 0, 1_000_000, step=1_000, key="req_rec_lo",
                              help="Your recommendation, if you want one in the report. Leave at 0 to omit.")
    rec_hi = rc2.number_input("to ($)", 0, 1_000_000, step=1_000, key="req_rec_hi")
    rec = (min(rec_lo or rec_hi, rec_hi), max(rec_lo, rec_hi)) if rec_hi else None
    sell_list = [x.strip() for x in st.text_area(
        "Selling points, one per line", key="req_sell", height=90,
        placeholder="7% 401(k) match, immediate vesting\nHybrid: 3 days on site\nNo security clearance needed").splitlines() if x.strip()]
    trade_list = [x.strip() for x in st.text_area(
        "Requirements to weigh, one per line", key="req_tradeoffs", height=80,
        placeholder="BS in mechanical engineering required; related degrees excluded").splitlines() if x.strip()]
    decision_list = [x.strip() for x in st.text_area(
        "Decisions needed from the client, one per line", key="req_decisions", height=80,
        help="The pay-ceiling decision is added automatically. Leave blank to also get suggestions from the analysis."
    ).splitlines() if x.strip()]

with sb.expander("Advanced settings"):
    compare_opts = [NO_COMPARE] + [o for o in occupations if o != occ]
    occ2 = kselect(st, "Compare with a second occupation", compare_opts, "w_occ2", NO_COMPARE)
    occ2 = None if occ2 == NO_COMPARE else occ2
    industry = ALL_IND
    if ind is not None:
        ind_opts = [ALL_IND] + sorted(ind.loc[ind["OCCUPATION"] == occ, "INDUSTRY"].unique())
        industry = kselect(st, "Hiring industry", ind_opts, "w_ind", ALL_IND,
                        help="Adjusts local pay by how much this industry pays the role nationally, relative to "
                             "all industries. BLS publishes industry pay nationally only, so this is modeled.")
    months = months_since_survey(year)
    st.session_state["w_growth"] = min(max(float(st.session_state.get("w_growth", 3.5)), 0.0), 6.0)
    aging_opts = ["Manual annual rate"] + (["BLS ECI proxy"] if eci else [])
    aging_mode = kselect(st, "Wage aging method", aging_opts, "w_aging", aging_opts[0])
    manual_growth = st.slider("Wage growth since the BLS survey (% a year)", 0.0, 6.0, step=0.5, key="w_growth",
                              disabled=aging_mode == "BLS ECI proxy",
                              help="Manual assumption. Set to 0 to use the published figures as-is.")
    if eci:
        st.caption(f"[BLS ECI: {eci['annual_pct']:.1f}%]({eci['source']}) — civilian wages and salaries, "
                   f"12 months ending {eci['period']} (not seasonally adjusted). National proxy, not engineering-specific.")
    else:
        st.caption("ECI snapshot not available; use a manual assumption.")
    growth = float(eci["annual_pct"]) if aging_mode == "BLS ECI proxy" else manual_growth
    age = (1 + growth / 100) ** (months / 12)
    aging_desc = (f"BLS ECI proxy ({eci['period']}, {growth:.1f}% annual wage growth)" if aging_mode == "BLS ECI proxy"
                  else f"manual annual assumption ({growth:.1f}%)")
    st.caption(f"{months} months since May {year}: BLS figures × {age:.3f}. "
               f"Using {aging_desc}; modeled, not measured cumulative growth.")
    if aging_mode == "BLS ECI proxy":
        st.caption(f"Manual comparison: × {(1 + manual_growth / 100) ** (months / 12):.3f}. "
                   "The ECI snapshot is refreshed in the repository, not live.")
    st.markdown("**Market positioning cutoffs (percentiles)**")
    for key_, v_ in zip(CUT_KEYS, DEFAULT_CUTS):
        st.session_state.setdefault(key_, v_)
    cc = st.columns(4)
    cut_vals = [cc[i].number_input(lbl, 1, 99, key=key_, step=1) for i, (lbl, key_) in
                enumerate(zip(("Concern", "Potential", "Near to", "Strong"), CUT_KEYS))]
    if cut_vals == sorted(cut_vals) and len(set(cut_vals)) == 4:
        cuts = tuple(cut_vals)
    else:
        cuts = DEFAULT_CUTS
        st.warning("Cutoffs must increase from left to right; using the defaults (25, 40, 60, 75).")
    st.caption("Below the first: substantial compensation concern. Between the first two: potential constraint. "
               "Between the second and third: near market. Above the fourth: strong relative positioning. "
               "Interpretive heuristics, not hiring predictions.")

with sb.expander("Requisition details (optional)"):
    st.caption("Leave anything unknown as 'Not specified'. These stay on this screen and are not put in "
               "shared links.")
    for key_, v_ in REQ_KEYS.items():
        st.session_state.setdefault(key_, v_)
    years_req = st.number_input("Years of experience required (0 = not specified)", 0, 40, step=1, key="req_years")
    employment_type = st.selectbox("Employment type", [NOT_SPECIFIED, "Direct hire", "Contract", "Contract-to-hire"], key="req_type")
    if employment_type in ("Contract", "Contract-to-hire"):
        st.caption("The benchmark is annual employee wages, not contractor bill rates. Use Tools for hourly equivalents and margins.")
    work = st.selectbox("Work arrangement", [NOT_SPECIFIED, "On-site", "Hybrid", "Remote"], key="req_work")
    relocation = st.selectbox("Relocation assistance", [NOT_SPECIFIED, "Offered", "Not offered"], key="req_reloc")
    citizenship = st.selectbox("U.S. citizenship (verify with the client)", [NOT_SPECIFIED, "Required", "Not required"],
                               key="req_cit")
    export_control = st.selectbox("Export controls (ITAR/EAR)", [NOT_SPECIFIED, "Applies", "Does not apply"],
                                  key="req_export")
    clearance = st.selectbox("Security clearance", [NOT_SPECIFIED, "None", "Must be able to obtain",
                                                    "Active clearance required"], key="req_clear")
    license_req = st.selectbox("Professional license (e.g. PE)", [NOT_SPECIFIED, "Not required", "Preferred",
                                                                  "Required"], key="req_lic")
    must_txt = st.text_area("Must-have skills or tools, one per line", height=90, key="req_must",
                            placeholder="PTC Creo\nGD&T\nComposite pressure vessels")
    pref_txt = st.text_area("Preferred skills, one per line", height=70, key="req_pref")
    must_list = [x.strip() for x in must_txt.splitlines() if x.strip()]
    pref_list = [x.strip() for x in pref_txt.splitlines() if x.strip()]
    must_haves, preferred = len(must_list), len(pref_list)
req_entered = (years_req > 0 or must_haves > 0 or any(v != NOT_SPECIFIED for v in
               (work, relocation, citizenship, export_control, clearance, license_req, employment_type)) or preferred > 0)

with sb.expander("Employer filings filters"):
    st.session_state.setdefault("w_staff", True)
    hide_staff = st.checkbox("Hide staffing and IT-services firms", key="w_staff",
                             help="Firms such as Infosys, HCL or L&T often file for engineers they place at client "
                                  "sites. Flagged by name, so a few may slip through.")

# Shareable link: only non-confidential settings (no requisition details)
qp = {"role": occ, "metro": metro, "salary": str(int(band_lo)), "level": level}
if title != NO_TITLE:
    qp["title"] = title
if occ2:
    qp["role2"] = occ2
if industry != ALL_IND:
    qp["industry"] = industry
if mode == "Pay band":
    qp.update({"mode": "band", "salary_max": str(int(band_hi))})
if expected:
    qp["exp"] = str(int(expected))
if not hide_staff:
    qp["staffing"] = "show"
if manual_growth != 3.5:
    qp["growth"] = str(manual_growth)
if aging_mode == "BLS ECI proxy":
    qp["aging"] = "eci"
if cuts != DEFAULT_CUTS:
    qp["cuts"] = ",".join(map(str, cuts))
if view == "Client briefing":
    qp["view"] = "briefing"
try:
    st.query_params.clear()
    st.query_params.update(qp)
except Exception:
    pass
share_link = APP_URL + "?" + urlencode(qp)

with sb.expander("Saved searches"):
    recent = st.session_state.setdefault("recent", [])
    sig = json.dumps(qp, sort_keys=True)
    if not recent or recent[0][0] != sig:
        recent.insert(0, (sig, {"settings": dict(qp)}))
        del recent[6:]
    if len(recent) > 1:
        opts = {f"{i}. {config_label(c)}": c for i, (_, c) in enumerate(recent[1:], 1)}
        pick_r = st.selectbox("Recent searches this session", list(opts))
        st.button("Reopen recent search", on_click=apply_config, args=(opts[pick_r],),
                  help="Restores the pay setup. Requisition details are not part of recent searches.")
    else:
        st.caption("Recent searches appear here as you work.")
    saved_searches = st.session_state.setdefault("saved_searches", [])
    if saved_searches:
        saved_idx = st.selectbox("Search copies in this session", range(len(saved_searches)),
                                 format_func=lambda i: f"{i+1}. {config_label(saved_searches[i])}")
        st.button("Open search copy", on_click=apply_config, args=(saved_searches[saved_idx],))
    st.caption("Save the full setup (including requisition details) as a file to reopen later or on another device.")
    upl = st.file_uploader("Open a saved search file", type=["json"], key="cfg_upload")
    if upl is not None:
        try:
            loaded = json.loads(upl.getvalue().decode())
            st.button("Load this saved search", type="primary", on_click=apply_config, args=(loaded,))
        except Exception:
            st.error("That file is not a saved search from this app.")


# ---------------------------------------------------------------------------
# Core results (shared by every tab)
# ---------------------------------------------------------------------------
def premium_for(role: str) -> float | None:
    if ind is None or industry == ALL_IND:
        return None
    r = ind[(ind["OCCUPATION"] == role) & (ind["INDUSTRY"] == industry)]
    return float(r["PREMIUM"].iloc[0]) if len(r) else None


def area_row(role: str, area_title: str | None = None) -> pd.Series | None:
    r = d[(d["OCCUPATION"] == role) & (d["AREA_TITLE"] == (area_title or metro))]
    return r.iloc[0] if len(r) else None


place = "nationally" if metro == "United States" else f"in {short(metro)}"
where = "United States" if metro == "United States" else short(metro)
prem = premium_for(occ)
factor = age * (prem or 1.0)
row = area_row(occ)
role_label = report_title or (title if title != NO_TITLE else occ)

if row is None:
    st.title("Engineering Market Intelligence")
    st.error(f"BLS publishes no pay data for {occ.lower()} {place}. Pick another location or occupation.")
    st.stop()

cov = band_coverage(band_lo, band_hi, row, factor)
median = pay_at(50, row, factor)
emp = row["TOT_EMP"]
level_band = LEVEL_BANDS[level]
# The figure assessments use: the expected hiring salary if given; otherwise, for a band, the midpoint
# (labeled illustrative, never presented as the client's target); otherwise the single offer.
ref_illustrative = bool(is_band and not expected)
ref_pay = expected or ((band_lo + band_hi) / 2 if is_band else offer)
ref_label = ("The expected hiring salary" if expected else
             "The band midpoint (illustrative)" if is_band else "The offer")
p_ref, ph_ref = percentile_of(ref_pay, row, factor)
pos = positioning(p_ref, ph_ref, cuts)
p_noage, ph_noage = percentile_of(ref_pay, row, prem or 1.0)
pos_noage = positioning(p_noage, ph_noage, cuts)
exp_cov = percentile_of(expected, row, factor) if expected else None

flags = requisition_flags(pay_pct=p_ref, pay_phrase=ph_ref, pay_label=ref_label, pool=emp, occupation=occ,
                          years=years_req, work=work, relocation=relocation, citizenship=citizenship,
                          export_control=export_control, clearance=clearance, license_req=license_req,
                          must_haves=must_haves, cuts=cuts) if req_entered else []
real_flags = [f for f in flags if f["level"] != INSUFFICIENT]

tier = None
if pressure is not None and metro != "United States":
    pr = pressure[pressure["AREA"] == str(row["AREA"])]
    tier = pr["tier"].iloc[0] if len(pr) else None
difficulty = search_difficulty(emp, p_ref, ph_ref, tier, cuts) if metro != "United States" else None


def home_geo() -> dict:
    return GEO_BY_AREA.get(str(row["AREA"]), {}) if metro != "United States" else {}


def sourcing_table(min_workers: int = 500, exclude_home: bool = False, max_miles: float | None = None
                   ) -> pd.DataFrame:
    """Metros for the role with sourcing priority; adds distance from the hiring metro and BEA price levels
    when the geography file is present."""
    rank = {"Primary": 0, "Needs a strong pitch": 1, "Secondary": 2, "Low priority": 3}
    hg = home_geo()
    out = []
    for _, r in areas[(areas["AREA_TITLE"] != "United States") & (areas["TOT_EMP"] >= min_workers)].iterrows():
        if exclude_home and r["AREA_TITLE"] == metro:
            continue
        g = GEO_BY_AREA.get(str(r["AREA"]), {})
        dist = (miles_between(hg["LAT"], hg["LON"], g["LAT"], g["LON"])
                if hg.get("LAT") is not None and pd.notna(hg.get("LAT")) and pd.notna(g.get("LAT", float("nan")))
                else None)
        if max_miles is not None and (dist is None or dist > max_miles):
            continue
        p, ph = percentile_of(ref_pay, r, factor)
        lq = r.get("LOC_QUOTIENT")
        rec = {"Metro": short(r["AREA_TITLE"]),
               "Priority": sourcing_strategy(p, ph, lq, r["TOT_EMP"], competitive_pct=cuts[1]),
               "Workers": int(r["TOT_EMP"]),
               "Concentration": round(float(lq), 1) if pd.notna(lq) else None,
               "Pay percentile there": rank_txt(p, ph),
               "Local median": round(r["A_MEDIAN"] * factor, -2)}
        if GEO_BY_AREA:
            rec["Distance (mi)"] = None if dist is None else round(dist)
            rpp_ = g.get("RPP")
            rec["Price level"] = None if rpp_ is None or pd.isna(rpp_) else round(float(rpp_), 1)
            if hg.get("RPP") is not None and pd.notna(hg.get("RPP")) and rec["Price level"]:
                rec["Local median in hiring-metro prices"] = round(price_equivalent(
                    r["A_MEDIAN"] * factor, float(rpp_), float(hg["RPP"])), -2)
            rec["_lat"], rec["_lon"] = g.get("LAT"), g.get("LON")
        rec["_r"] = rank[rec["Priority"]]
        out.append(rec)
    t = pd.DataFrame(out)
    if t.empty:
        return t
    return t.sort_values(["_r", "Workers"], ascending=[True, False]).drop(columns="_r")


def public_cols(t: pd.DataFrame) -> pd.DataFrame:
    return t[[c for c in t.columns if not c.startswith("_")]]


def us_map(t: pd.DataFrame) -> alt.LayerChart | None:
    """U.S. map of sourcing metros: circle size = people in the role, color = priority (also in the tooltip)."""
    if t.empty or "_lat" not in t or t["_lat"].isna().all():
        return None
    pts = t.dropna(subset=["_lat", "_lon"])
    states = alt.topo_feature(US_MAP, "states")
    base = alt.Chart(states).mark_geoshape(fill="#F1F5F9", stroke="#CBD5E1", strokeWidth=0.6)
    colors = alt.Scale(domain=["Primary", "Needs a strong pitch", "Secondary", "Low priority"],
                       range=[TEAL, AMBER, BLUE, GREY])
    tip = ["Metro", "Priority", alt.Tooltip("Workers:Q", format=","), "Pay percentile there",
           alt.Tooltip("Local median:Q", format="$,.0f")] + (["Distance (mi)"] if "Distance (mi)" in pts else [])
    dots = alt.Chart(pts).mark_circle(opacity=0.8, stroke="white", strokeWidth=0.6).encode(
        longitude="_lon:Q", latitude="_lat:Q",
        size=alt.Size("Workers:Q", scale=alt.Scale(range=[20, 900]), legend=None),
        color=alt.Color("Priority:N", scale=colors, legend=alt.Legend(orient="bottom", title=None)),
        tooltip=tip)
    layers = [base, dots]
    hg = home_geo()
    if hg.get("LAT") is not None and pd.notna(hg.get("LAT")):
        home = pd.DataFrame({"_lat": [hg["LAT"]], "_lon": [hg["LON"]], "label": [f"Hiring location: {where}"]})
        layers.append(alt.Chart(home).mark_point(shape="diamond", size=220, filled=True, color=NAVY)
                      .encode(longitude="_lon:Q", latitude="_lat:Q", tooltip=["label"]))
    return alt.layer(*layers).project(type="albersUsa").properties(height=420)


def rank_txt(p, ph) -> str:
    return ordinal(round(p)) if p is not None else ph.replace(" the ", " ").replace(" percentile", "")


def chart(r: pd.Series, f: float) -> alt.LayerChart:
    pts = pd.DataFrame([{"Percentile": "Median" if p == 50 else ordinal(p), "Pay": r[c] * f}
                        for c, p in PCT_COLS.items() if pd.notna(r[c])])
    marks = [band_lo, band_hi] + ([expected] if expected else [])
    lo, hi = min(pts["Pay"].min(), *marks) * 0.92, max(pts["Pay"].max(), *marks) * 1.05
    sc = alt.Scale(domain=[lo, hi], zero=False, nice=False)
    x = alt.X("Pay:Q", title="Annual pay ($)", scale=sc, axis=alt.Axis(format="$,.0f", tickCount=6))
    layers = []
    if level_band:
        lp, hp = pay_at(level_band[0], r, f), pay_at(level_band[1], r, f)
        layers.append(alt.Chart(pd.DataFrame({"Pay": [lp], "Pay2": [hp]}))
                      .mark_rule(color=TEAL, opacity=0.18, strokeWidth=34).encode(x=x, x2="Pay2:Q"))
    layers.append(alt.Chart(pd.DataFrame({"Pay": [pts["Pay"].min()], "Pay2": [pts["Pay"].max()]}))
                  .mark_rule(color=NAVY, strokeWidth=6, opacity=0.25).encode(x=x, x2="Pay2:Q"))
    layers.append(alt.Chart(pts).mark_tick(color=NAVY, thickness=2, size=28)
                  .encode(x=x, tooltip=["Percentile", alt.Tooltip("Pay:Q", format="$,.0f")]))
    layers.append(alt.Chart(pts.assign(lbl=[f"{a} {k(b)}" for a, b in zip(pts["Percentile"], pts["Pay"])]))
                  .mark_text(dy=-26, color=NAVY, fontSize=11).encode(x=x, text="lbl"))
    if is_band:
        bdf = pd.DataFrame({"Pay": [band_lo], "Pay2": [band_hi], "mid": [(band_lo + band_hi) / 2],
                            "label": [f"Band {k(band_lo)}–{k(band_hi)}"]})
        layers.append(alt.Chart(bdf).mark_rule(color=BLUE, strokeWidth=9).encode(x=x, x2="Pay2:Q"))
        layers.append(alt.Chart(bdf).mark_text(dy=26, color=BLUE, fontSize=12, fontWeight="bold")
                      .encode(x=alt.X("mid:Q", scale=sc), text="label"))
    else:
        odf = pd.DataFrame({"Pay": [offer], "label": [f"Offer {k(offer)}"]})
        layers.append(alt.Chart(odf).mark_point(color=BLUE, size=260, filled=True, shape="diamond").encode(x=x))
        layers.append(alt.Chart(odf).mark_text(dy=26, color=BLUE, fontSize=12, fontWeight="bold")
                      .encode(x=x, text="label"))
    if expected:
        edf = pd.DataFrame({"Pay": [expected], "label": [f"Expected {k(expected)}"]})
        layers.append(alt.Chart(edf).mark_point(color=AMBER, size=200, filled=True, shape="triangle-down")
                      .encode(x=x))
        layers.append(alt.Chart(edf).mark_text(dy=44, color=AMBER, fontSize=12, fontWeight="bold")
                      .encode(x=x, text="label"))
    return alt.layer(*layers).properties(height=190, padding={"top": 34, "left": 10, "right": 24, "bottom": 5})


# ---------------------------------------------------------------------------
# Shared text and data (the workspace, the client briefing and the PDF all use these)
# ---------------------------------------------------------------------------
def build_interpretation() -> tuple[str, str, list[str]]:
    if is_band:
        p1 = f"The band of {md_money(band_lo)}–{md_money(band_hi)} {cov['span']} for {occ.lower()} {place}."
        if expected:
            p1 += (f" The expected hiring salary of {md_money(expected)} lands {exp_cov[1]}, which is the figure "
                   "candidates will weigh.")
    else:
        p1 = f"An offer of {md_money(offer)} lands {cov['hi_phrase']} for {occ.lower()} {place}."
        if expected and expected != offer:
            p1 += f" The expected hiring salary of {md_money(expected)} lands {exp_cov[1]}."
    if ref_illustrative:
        p1 += (f" No expected hiring salary was given, so the band midpoint ({md_money(ref_pay)}, {ph_ref}) is used "
               "for illustration; it is not the client's stated target.")
    p1 += f" Market positioning: **{pos.lower()}** (median about {md_money(median)})."
    if stretch:
        p_st, ph_st = percentile_of(stretch, row, factor)
        p1 += (f" The exception maximum of {md_money(stretch)} would sit {ph_st} "
               f"({positioning(p_st, ph_st, cuts).lower()}), for an exceptional candidate only.")
    if bonus_lo:
        bon_txt = f"{bonus_lo:g}%" if bonus_lo == bonus_hi else f"{bonus_lo:g}–{bonus_hi:g}%"
        tc_lo, tc_hi = band_lo * (1 + bonus_lo / 100), band_hi * (1 + bonus_hi / 100)
        tc_txt = md_money(tc_lo) if not is_band and bonus_lo == bonus_hi else f"{md_money(tc_lo)}–{md_money(tc_hi)}"
        p1 += (f" A target bonus of {bon_txt} puts target total cash at about {tc_txt}. BLS wage figures exclude "
               "nonproduction bonuses such as annual performance bonuses, so base pay is compared like-for-like and "
               "the bonus is additional value to present to candidates, not part of the benchmark.")
    if pos_noage != pos:
        p1 += (f" Without wage aging (published May {year} figures), the positioning would read "
               f"**{pos_noage.lower()}**, so the conclusion depends on the aging assumption.")
    if not req_entered:
        p2 = "No requisition details entered yet."
    elif real_flags:
        n_sig = sum(f["level"] == SIGNIFICANT for f in real_flags)
        n_pot = len(real_flags) - n_sig
        p2 = (f"{n_sig} significant and {n_pot} potential constraint{'s' if n_pot != 1 else ''} flagged: "
              + "; ".join(f["issue"][0].lower() + f["issue"][1:] for f in real_flags[:4]) + ".")
    else:
        p2 = "No material constraint identified from the requirements entered."
    actions = [f["action"] for f in real_flags[:3]]
    if occ2:
        r2 = area_row(occ2)
        if r2 is not None:
            m2 = pay_at(50, r2, age * (premium_for(occ2) or 1.0))
            actions.append(f"Confirm whether the role needs {occ.lower()} specifically or would accept "
                           f"{occ2.lower()} (median about {md_money(m2)}), a different pay market.")
    if pos in POSITIONS[:2] and not real_flags:
        actions.append("Ask how much flexibility exists above the posted figure before the search starts.")
    if not actions:
        actions.append("Pay looks workable; confirm the must-haves and the interview timeline.")
    return p1, p2, actions


p1, p2, actions = build_interpretation()
evid = ["percentiles **calculated** from BLS's published 10th–90th percentiles",
        f"aged to today at {growth:.1f}% a year (**modeled**)" if age > 1 else "BLS figures **as published**"]
if prem is not None:
    evid.append("industry adjustment (**modeled**)")
if level_band:
    evid.append("seniority range (**rule of thumb**)")
evidence_txt = ("Evidence: " + " · ".join(evid) + ". This describes the market; it does not predict how long the "
                "search will take or who will accept.")


def employer_data() -> dict | None:
    if competitors is None:
        return None
    c_emp, c_dist = competitors

    def comp_slice(area):
        e = c_emp[(c_emp["AREA"] == area) & (c_emp["OCCUPATION"] == occ)]
        if hide_staff:
            e = e[~e["STAFFING"].astype(bool)]
        dd = c_dist[(c_dist["AREA"] == area) & (c_dist["OCCUPATION"] == occ)
                    & (c_dist["SCOPE"] == ("direct" if hide_staff else "all"))]
        return e, dd

    e_rows, d_rows = comp_slice("99" if metro == "United States" else str(row["AREA"]))
    scope, fallback = ("nationally" if metro == "United States" else "locally"), None
    if metro != "United States" and e_rows["FILINGS"].sum() < 5:
        n_local = int(e_rows["FILINGS"].sum())
        fallback = (("No" if n_local == 0 else f"Only {n_local}") + " filings for this role here, too few to quote. "
                    "Showing national filings instead.")
        e_rows, d_rows = comp_slice("99")
        scope = "nationally"
    if not len(e_rows):
        return {"rows": e_rows, "view": None, "fallback": fallback}
    view_ = competitor_view(e_rows, d_rows.iloc[0] if len(d_rows) else None, ref_pay)
    return {"rows": e_rows, "view": view_, "scope": scope, "period": e_rows["PERIOD"].iat[0], "fallback": fallback}


comp = employer_data()
visa_context = citizenship == "Required" or export_control == "Applies"
comp_for_note, employer_line = None, None
if comp and comp["view"] and comp["view"]["filings"] >= 5 and not visa_context:
    comp_for_note = {**comp["view"], "scope": comp["scope"], "period": comp["period"], "top": ref_pay}
    v_ = comp["view"]
    employer_line = (f"{v_['employers']:,} employers filed {v_['filings']:,} LCA wage filings for this role "
                     f"{comp['scope']} ({comp['period']}), including " + ", ".join(v_["names"]) + ".")
    if v_["share_above"] is not None:
        employer_line += f" Estimated {v_['share_above']:.0f}% above {money(ref_pay)} (interpolated, not an exact count)."
    employer_line += " These are wage filings for visa workers, not open jobs or hires."
    if v_["filings"] < 20:
        employer_line += " Small sample: treat these as examples of specific employers' offers, not a market rate."


def briefing_sourcing() -> dict | None:
    if metro == "United States":
        return None
    if work in ("On-site", "Hybrid") and relocation == "Not offered":
        note_ = (f"The role is {work.lower()} and relocation is not offered, so sourcing is local: about "
                 f"{emp:,.0f} people hold this role in {where}.")
        if home_geo().get("LAT") is not None:
            near_ = sourcing_table(100, max_miles=60)
            if len(near_) > 1:
                note_ += (f" Within about 60 miles, {len(near_)} metros hold about {int(near_['Workers'].sum()):,} "
                          "between them.")
        return {"note": note_, "rows": []}
    if work == "Remote":
        note = "The role is remote. Markets ranked by pay position and depth of talent."
    elif relocation == "Offered":
        note = "Relocation is offered. Markets ranked by pay position and depth of talent."
    else:
        note = ("Relocation and remote policy not specified; these markets apply if either is possible. Ranked by "
                "pay position and depth of talent.")
    src = sourcing_table(500, exclude_home=True)
    if src.empty:
        return {"note": note, "rows": []}
    top = public_cols(src[src["Priority"].isin(["Primary", "Needs a strong pitch"])].head(6))
    rows = [[r[0], r[1], f"{r[2]:,}", r[4], money(r[5])] for r in top.itertuples(index=False)]
    return {"note": note, "rows": rows, "table": top}


def summary_note() -> str:
    second = None
    if occ2 and area_row(occ2) is not None:
        r2, f2_ = area_row(occ2), age * (premium_for(occ2) or 1.0)
        second = {"role": occ2, "cov": band_coverage(band_lo, band_hi, r2, f2_), "median": pay_at(50, r2, f2_)}
    ind_label = "" if prem is None else f" at {industry.split(' (')[0].lower()} employers"
    return comp_note(
        published_median=float(row["A_MEDIAN"]), title=role_label if title != NO_TITLE else "", role=occ,
        place=where, pay_txt=f"{money(band_lo)}–{money(band_hi)}" if is_band else money(offer),
        is_band=is_band, cov=cov, median=median, ind_label=ind_label, second=second,
        to_median=(median - ref_pay) if ref_pay < median else None, difficulty=difficulty, year=year,
        link=share_link, competitors=comp_for_note, flags=flags,
        expected=(expected, exp_cov[1]) if expected else None)


def kpi_items() -> list[tuple[str, str, str]]:
    items = [("Proposed pay", krange(band_lo, band_hi) if is_band else k(offer),
              "Annual base salary band" if is_band else "Annual base salary")]
    if expected or is_band:
        items.append(("Expected pay" if expected else "Band midpoint", k(expected or ref_pay),
                      exp_cov[1].replace("at the ", "") if expected else "Illustrative only"))
    items.extend([
        ("Modeled median" if factor != 1 else "BLS median", k(median), f"Published: {k(row['A_MEDIAN'])}"),
        ("Pay percentile", f"{tight(cov['lo_label'])}–{tight(cov['hi_label'])}" if is_band
         else tight(cov["hi_label"]), "Estimated range" if is_band else "Estimated position"),
        ("People employed", f"{emp:,.0f}" if pd.notna(emp) else "n/a",
         "Nationally" if metro == "United States" else "In this metro")])
    return items


def report_context(detailed: bool = False, contact: str = "") -> dict:
    pts = [("Median" if p == 50 else ordinal(p), row[c] * factor) for c, p in PCT_COLS.items() if pd.notna(row[c])]
    lr = (pay_at(level_band[0], row, factor), pay_at(level_band[1], row, factor)) if level_band else None
    srcb = briefing_sourcing()
    sub = f"{where} · BLS occupation: {occ.lower()}" + (f" · {level.split(' (')[0]} level" if level_band else "")
    ctx = dict(
        title=role_label, subtitle=sub, kpis=kpi_items()[:4],
        points=pts, band_lo=band_lo, band_hi=band_hi, is_band=is_band, expected=expected, level_range=lr,
        findings=[p1] + ([p2] if req_entered else []),
        flags=[(f["level"], f["issue"], f["action"]) for f in real_flags],
        no_flags_text=("No material constraint identified from the requirements entered." if req_entered else
                       "Requisition details were not assessed for this report."),
        actions=actions, sourcing=srcb, employers=employer_line,
        sources=[f"BLS Occupational Employment and Wage Statistics (OEWS), May {year}: pay percentiles, employment, "
                 "location quotients.",
                 "BLS OEWS national industry-specific estimates (industry adjustment, where used).",
                 f"U.S. Department of Labor, OFLC LCA disclosure data ({comp['period'] if comp and comp.get('period') else 'latest'}): "
                 "employer wage filings."],
        qualifications=[
            f"Market figures are aged from May {year} to today using {aging_desc} (modeled); BLS published "
            f"median: {money(row['A_MEDIAN'])}.",
            *(([f"ECI source: {eci['source']}. The annual rate is extrapolated, not an engineering-specific index."])
              if aging_mode == "BLS ECI proxy" else []),
            *(([f"Employment type: {employment_type}. The benchmark is employee wages, not contractor bill rates."])
              if employment_type != NOT_SPECIFIED else []),
            "BLS pay includes base wages and incentive pay; it excludes overtime, nonproduction bonuses, equity "
            "and benefits, and covers all experience levels.",
            "Seniority ranges and requisition flags are rules of thumb. Nothing here predicts time to fill or "
            "offer acceptance."],
        link=APP_URL + "?" + urlencode({**qp, "view": "briefing"}), contact=contact.strip(), report_date=today_pt(), detailed=detailed)
    if detailed:
        ctx["percentiles"] = [[lbl, money(row[c]), money(row[c] * factor)] for c, lbl in
                              zip(PCT_COLS, ("10th", "25th", "Median", "75th", "90th")) if pd.notna(row[c])]
        comp_rows = []
        for role in [occ] + ([occ2] if occ2 else []):
            r_ = area_row(role)
            if r_ is not None:
                f_ = age * (premium_for(role) or 1.0)
                b_ = band_coverage(band_lo, band_hi, r_, f_)
                comp_rows.append([role, f"{r_['TOT_EMP']:,.0f}" if pd.notna(r_["TOT_EMP"]) else "n/a",
                                  money(r_["A_MEDIAN"]), money(pay_at(50, r_, f_)),
                                  f"{b_['lo_label']}-{b_['hi_label']}" if is_band else b_["hi_label"]])
        ctx["occupations"] = comp_rows
        ctx["flag_detail"] = [(f["level"], f["issue"], f["evidence"], f["assumption"]) for f in flags]
        chosen = [sc for sc in st.session_state.get("scenarios", [])
                  if sc["name"] in st.session_state.get("report_scen", [])]
        if chosen:
            keys_ = ["Compensation", "Expected hiring salary", "Work arrangement", "Relocation", "Percentile",
                     "Market positioning"]
            ctx["scenarios"] = {"headers": ["Scenario", "Pay", "Expected", "Work", "Relocation", "Percentile",
                                            "Positioning"],
                                "rows": [[sc["name"]] + [sc["row"].get(x, "") for x in keys_] for sc in chosen]}
        if prem is not None:
            ctx["industry_note"] = (f"Industry adjustment (modeled): {industry} {industry_note(prem)} for "
                                    f"{occ.lower()} nationally; local figures scaled by {prem:.2f}. Unadjusted local "
                                    f"median today: {money(row['A_MEDIAN'] * age)}.")
        ctx["methods"] = [
            "Percentiles between BLS's published 10th-90th are interpolated on a log scale; values outside are reported "
            "as below the 10th or above the 90th.",
            f"Market positioning cutoffs (heuristic): {', '.join(ordinal(c) for c in cuts)} percentile.",
            "Seniority bands: entry 10th-25th, intermediate 25th-50th, senior 50th-75th, lead 75th-90th (rule of thumb).",
            "Sourcing priority combines where the pay ranks in each metro with workforce size and BLS location quotient; "
            "employed workers are not the same as available candidates."]
    return ctx


def pdf_bytes(detailed: bool = False, contact: str = "") -> bytes | None:
    return report.build_pdf(report_context(detailed, contact)) if HAS_PDF else None


def current_config() -> dict:
    """Everything needed to reproduce this assessment, plus what it found, for a saved-search file."""
    period_ = comp["period"] if comp and comp.get("period") else None
    return {
        "app": "Engineering Market Intelligence", "version": "1.0", "saved_at": datetime.now().isoformat(timespec="minutes"),
        "settings": dict(qp),
        "requisition": {key_: st.session_state.get(key_, v_) for key_, v_ in REQ_KEYS.items()},
        "assumptions": {"wage_growth_pct_per_year": growth, "aging_method": aging_mode,
                        "eci_period": eci["period"] if aging_mode == "BLS ECI proxy" else None,
                        "positioning_cutoffs": list(cuts),
                        "hide_staffing_firms": hide_staff},
        "data_vintage": {"oews": f"May {year}", "lca": period_},
        "findings": {"assessed_figure": round(ref_pay), "assessed_label": ref_label,
                     "percentile": None if p_ref is None else round(p_ref, 1), "percentile_text": ph_ref,
                     "positioning": pos, "market_median_today": round(median), "bls_published_median": float(row["A_MEDIAN"]),
                     "constraints": [f"{f['level']}: {f['issue']}" for f in real_flags]},
    }


# Preserve a full snapshot separately before exploring a variation.
with sb.expander("Save or duplicate current search"):
    cfg_now = current_config()
    st.download_button("Save full search file", json.dumps(cfg_now, indent=2, default=str),
                       file_name="engineering_search.json", mime="application/json",
                       help="Contains private requisition details. Keep it private.")
    if st.button("Duplicate this search", help="Save an independent session copy, then edit the current setup."):
        copies = st.session_state.setdefault("saved_searches", [])
        copies.insert(0, cfg_now)
        del copies[12:]
        st.rerun()


def export_buttons(key: str):
    e1, e2 = st.columns([1, 2])
    rtype = e1.radio("Report", ["Executive", "Detailed"], horizontal=True, key=f"rtype_{key}",
                     help="Executive: the concise assessment (length depends on findings). Detailed adds percentiles, occupation comparison, "
                          "requisition detail, sourcing, selected scenarios and methods.")
    contact = e2.text_input("Consultant contact for the report (optional)", key=f"contact_{key}",
                            placeholder="Name · email · phone", help="Printed on the report only; not saved or shared.")
    b1, b2, b3 = st.columns(3)
    pdf = pdf_bytes(detailed=rtype == "Detailed", contact=contact)
    fname = "market_assessment_" + "".join(ch if ch.isalnum() else "_" for ch in f"{role_label}_{where}")[:60].strip("_")
    if pdf:
        b1.download_button("Download PDF report", pdf, file_name=fname + ".pdf", mime="application/pdf",
                           key=f"pdf_{key}", type="primary")
    else:
        b1.caption("PDF export needs the fpdf2 package (pip install fpdf2).")
    metrics = pd.DataFrame([{"Metric": a, "Value": b, "Note": c} for a, b, c in kpi_items()]
                           + [{"Metric": "Market positioning", "Value": pos, "Note": "rule of thumb with tolerance"},
                              {"Metric": "BLS published median", "Value": money(row["A_MEDIAN"]), "Note": f"May {year}"}])
    b2.download_button("Download key metrics (CSV)", metrics.to_csv(index=False).encode(),
                       file_name=fname + ".csv", mime="text/csv", key=f"csv_{key}")
    from html_report import build_html
    b3.download_button("Download printable HTML", build_html(report_context(rtype == "Detailed", contact)),
                       file_name=fname + ".html", mime="text/html", key=f"html_{key}",
                       help="Open the downloaded file in a browser and print or save as PDF.")
    client_link = APP_URL + "?" + urlencode({**qp, "view": "briefing"})
    st.caption("Client briefing link (pay setup only; excludes requisition details):")
    st.code(client_link, language=None)
    st.caption("Reports may include entered requisition assumptions and contact details. Review before sharing.")


def competitor_choices(scope_national: bool) -> pd.DataFrame | None:
    """Employers with visa wage filings for this occupation, in this metro or nationwide (staffing firms per filter)."""
    if competitors is None:
        return None
    c_emp = competitors[0]
    area_ = "99" if scope_national or metro == "United States" else str(row["AREA"])
    e = c_emp[(c_emp["AREA"] == area_) & (c_emp["OCCUPATION"] == occ)]
    if hide_staff:
        e = e[~e["STAFFING"].astype(bool)]
    return e.sort_values(["FILINGS", "WAGE_MEDIAN"], ascending=False)


def field_of(occupation: str) -> str:
    """'Aerospace engineers' -> 'aerospace engineering' for plain-language sentences."""
    o = occupation.lower()
    return o[:-len("engineers")] + "engineering" if o.endswith(" engineers") else o


def client_brief(prepared_for: str = "", contact: str = "", chosen: pd.DataFrame | None = None,
                 national: bool = False) -> dict:
    """Everything the client-facing report needs, in plain language."""
    opts = pay_options(row, factor, band_lo, band_hi, stretch=stretch, rec=rec, cuts=cuts)
    cur = opts[0]
    occ_l = occ.lower()
    pay_txt = f"{money(band_lo)}-{money(band_hi)}" if is_band else money(offer)
    loc = "Remote, U.S." if metro == "United States" and work == "Remote" else where
    # bottom line
    bl = [(f"The proposed range of {pay_txt} {cov['span']} for {occ_l} {place}" if is_band
           else f"The offer of {pay_txt} lands {cov['hi_phrase']} for {occ_l} {place}")
          + f", where the median is about {money(round(median, -3))} today."]
    ceiling_pct = 100 if "above" in cur["phrase"] else (cur["pct"] or 0)
    if not level_band or ceiling_pct < level_band[0]:
        bl.append(f"That ceiling {cur['reach'][0].lower() + cur['reach'][1:].replace('; ', ', ')}.")
    if level_band:
        lvl = level.split(" (")[0].lower()
        art = "an" if lvl[0] in "aeiou" else "a"
        lv_lo, lv_hi = (money(round(pay_at(x, row, factor), -3)) for x in level_band)
        if ceiling_pct < level_band[0]:
            bl.append(f"Because the role is scoped at {lvl} level, expect most qualified candidates to look for at "
                      f"least about {lv_lo}.")
        elif ceiling_pct < level_band[1]:
            bl.append(f"For {art} {lvl}-level role, typical pay runs about {lv_lo}-{lv_hi}, so the ceiling reaches the "
                      "lower part of that range.")
        else:
            bl.append(f"For {art} {lvl}-level role, typical pay runs about {lv_lo}-{lv_hi}, and the range covers it.")
    if occ2 and area_row(occ2) is not None:
        m2 = pay_at(50, area_row(occ2), age * (premium_for(occ2) or 1.0))
        if m2 > band_hi * 1.05:
            bl.append(f"Candidates from {field_of(occ2)} roles earn a median of about {money(round(m2, -3))}, so that "
                      "background will be hard to attract at this range.")
        elif m2 < median * 0.95:
            bl.append(f"Candidates from {field_of(occ2)} roles earn a median of about {money(round(m2, -3))}, so the "
                      "range is more competitive for that background.")
    for o in opts[1:]:
        if o["option"] in ("Approved exception", "Recommended range"):
            bl.append(f"The {o['option'].lower()} up to {money(o['hi'])} would reach {o['phrase'].replace('at the ', 'the ')}.")
    if bonus_lo:
        bt = f"{bonus_lo:g}%" if bonus_lo == bonus_hi else f"{bonus_lo:g}-{bonus_hi:g}%"
        bl.append(f"The {bt} target bonus lifts target total cash to about {money(round(band_lo * (1 + bonus_lo / 100), -3))}"
                  + ("" if not is_band and bonus_lo == bonus_hi else f"-{money(round(band_hi * (1 + bonus_hi / 100), -3))}")
                  + ", value that base-pay comparisons do not capture.")
    # competitors
    comp_block = None
    if chosen is not None and len(chosen):
        period_ = chosen["PERIOD"].iat[0]
        scope_ = "nationwide" if national or metro == "United States" else f"in {where}"
        comp_block = {"note": (f"Wage commitments these employers filed {scope_} for {occ_l} ({period_}, U.S. Department "
                               "of Labor visa filings). Titles and levels vary, so read them as reference points for what "
                               "competitors pay engineers in this field, not as offers for this exact role."),
                      "rows": [[e.EMPLOYER, f"{int(e.FILINGS)}", money(e.WAGE_MEDIAN), e.TOP_TITLE]
                               for e in chosen.itertuples()]}
    # supply
    if metro == "United States":
        top3 = (areas[areas["AREA_TITLE"] != "United States"].sort_values("TOT_EMP", ascending=False)["AREA_TITLE"]
                .head(3).map(short).tolist())
        supply = (f"About {emp:,.0f} people work as {occ_l} nationwide. The largest groups are in "
                  f"{', '.join(top3[:-1])} and {top3[-1]}." + (" As a remote role, you can recruit from all of them."
                                                                if work == "Remote" else ""))
    else:
        lq = row.get("LOC_QUOTIENT")
        conc = ("" if pd.isna(lq) else
                f", {lq:.1f} times the national concentration" if lq >= 1.2 else
                f", a lower concentration than the national average ({lq:.1f} times)" if lq <= 0.8 else
                ", close to the national average concentration")
        supply = f"About {emp:,.0f} people work as {occ_l} in the {where} area{conc}."
        if home_geo().get("LAT") is not None:
            near_ = sourcing_table(100, max_miles=60)
            if len(near_) > 1:
                supply += (f" Within about 60 miles there are roughly {int(near_['Workers'].sum()):,} across "
                           f"{len(near_)} metro areas.")
    supply += " Most of these people are employed; the pool a search can actually reach is the share open to a move."
    selling = []
    if bonus_lo:
        selling.append(f"Target bonus of {bonus_lo:g}{'' if bonus_lo == bonus_hi else '-' + format(bonus_hi, 'g')}% "
                       "of base on top of salary.")
    selling += sell_list
    decisions = []
    target_pct = level_band[1] if level_band else 50
    nxt = next((o for o in opts[1:]), None) if ceiling_pct < target_pct else None
    if nxt:
        decisions.append(f"Approve the pay ceiling: keep {money(band_hi)} ({cur['phrase'].replace('at the ', '')}) "
                         f"or move toward {money(nxt['hi'])} ({nxt['phrase'].replace('at the ', '')}).")
    decisions += decision_list
    if not decision_list:
        if work in ("On-site", "Hybrid") and relocation == NOT_SPECIFIED:
            decisions.append("Confirm whether relocation support is available; it widens the search beyond commuting distance.")
        if must_haves >= 3:
            decisions.append("Rank the must-have requirements so candidates who meet the most important ones are not screened out.")
    about = (f"Pay data: U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics (May {year}), "
             f"{occ_l} in {where}" + (f", adjusted for {industry.split(' (')[0].lower()} employers" if prem else "")
             + f". Figures are aged to today using {aging_desc}; the published figures are listed under market pay detail."
             + (f" On the published figures alone, the range would read {pos_noage.lower()} rather than {pos.lower()}."
                if pos_noage != pos else "")
             + " BLS pay covers base wages and some incentive pay across all experience levels; it excludes annual "
               "performance bonuses, equity and benefits. Employer figures are U.S. Department of Labor visa wage "
               "filings (LCA): wage commitments, not job postings or hires. Experience-level ranges are rules of thumb. "
               "This analysis describes the market; it does not predict how long a search will take.")
    near_emp = f"{emp:,.0f}" if pd.notna(emp) else "n/a"
    return {
        "title": role_label,
        "subtitle": " | ".join([loc, f"Benchmark: {occ_l}"] + ([f"Prepared for {prepared_for}"] if prepared_for else [])
                               + [f"{today_pt():%B %d, %Y}"]),
        "bottom_line": " ".join(bl),
        "kpis": [("Proposed base", krange(band_lo, band_hi) if is_band else k(offer), "Annual salary"),
                 ("Market median today", k(median), f"BLS published {k(row['A_MEDIAN'])}"),
                 ("Your ceiling reaches", tight(cov["hi_label"]), "Percentile of local pay" if metro != "United States"
                  else "Percentile of U.S. pay"),
                 ("People in this role", near_emp, "Nationwide" if metro == "United States" else f"In the {where} area")],
        "chart": {"points": [("Median" if p_ == 50 else ordinal(p_), row[c] * factor) for c, p_ in PCT_COLS.items()
                             if pd.notna(row[c])],
                  "band_lo": band_lo, "band_hi": band_hi, "is_band": is_band, "expected": expected,
                  "level_range": (pay_at(level_band[0], row, factor), pay_at(level_band[1], row, factor)) if level_band else None},
        "options": [[o["option"], f"{money(o['lo'])}-{money(o['hi'])}" if o["lo"] != o["hi"] else money(o["hi"]),
                     o["phrase"].replace("at the ", "") , o["reach"]] for o in opts],
        "competitors": comp_block, "supply": supply, "selling": selling, "tradeoffs": trade_list,
        "decisions": decisions,
        "percentiles": [[lbl, money(round(row[c] * factor, -2)), money(row[c])] for c, lbl in
                        zip(PCT_COLS, ("10th", "25th", "Median", "75th", "90th")) if pd.notna(row[c])],
        "about": about, "contact": contact,
        "summary": [role_label, loc, f"{k(band_lo)}-{k(band_hi)}" if is_band else k(offer), k(median),
                    cov["hi_label"].replace("at the ", "")],
        "key": f"{role_label}|{where}",
    }


def client_report_ui():
    st.markdown("##### Client report")
    st.caption("A decision brief for the hiring manager and HR: bottom line, pay options, competitors, talent supply, "
               "selling points and decisions needed. Add details under 'Client report details' in the sidebar. "
               "Nothing here is saved or shared.")
    c1, c2 = st.columns(2)
    client = c1.text_input("Prepared for (client name, optional)", key="pack_client")
    contact_ = c2.text_input("Contact line (optional)", key="pack_contact", placeholder="Name · email · phone")
    chosen, national = None, False
    if competitors is not None:
        local_n = 0 if metro == "United States" else int(competitor_choices(False)["FILINGS"].sum())
        national = st.radio("Competing employers from", ["This metro", "Nationwide"], horizontal=True,
                            index=0 if metro != "United States" and local_n >= 5 else 1, key="pack_scope",
                            disabled=metro == "United States") == "Nationwide"
        pool = competitor_choices(national)
        names = pool["EMPLOYER"].tolist()
        st.session_state.setdefault("pack_emp_scope", None)
        if st.session_state.get("pack_emp_scope") != (occ, metro, national):
            st.session_state["pack_emp"] = names[:5]
            st.session_state["pack_emp_scope"] = (occ, metro, national)
        picked = st.multiselect("Employers to show (type to search; pick the ones the client competes with)", names,
                                key="pack_emp", max_selections=8)
        chosen = pool[pool["EMPLOYER"].isin(picked)]
    brief = client_brief(client.strip(), contact_.strip(), chosen, national)
    b1, b2 = st.columns(2)
    if HAS_PDF:
        safe = "".join(ch if ch.isalnum() else "_" for ch in f"{client or 'client'}_{role_label}")[:60].strip("_")
        b1.download_button("Download client report for this role (PDF)", report.build_client_brief(brief),
                           file_name=f"{safe}_market_assessment.pdf", mime="application/pdf", type="primary",
                           key="brief_pdf")
    pack = st.session_state.setdefault("client_pack", [])
    if b2.button("Add this role to a combined client report", key="pack_add"):
        pack[:] = [e for e in pack if e["key"] != brief["key"]] + [brief]
        st.success(f"Added {role_label}. {len(pack)} role{'s' if len(pack) != 1 else ''} in the combined report.")
    if pack:
        st.markdown("**Combined report**")
        for i, e in enumerate(pack):
            r1, r2 = st.columns([5, 1])
            r1.markdown(f"{i + 1}. **{e['summary'][0]}** · {e['summary'][1]} · {e['summary'][2]}")
            if r2.button("Remove", key=f"pack_rm_{i}"):
                pack.pop(i)
                st.rerun()
        if HAS_PDF:
            safe = "".join(ch if ch.isalnum() else "_" for ch in (client.strip() or "client"))[:40].strip("_")
            st.download_button(f"Download combined client report ({len(pack)} roles, PDF)",
                               report.build_client_report(pack, prepared_for=client.strip(), contact=contact_.strip(),
                                                          report_date=today_pt()),
                               file_name=f"{safe}_compensation_assessment.pdf", mime="application/pdf",
                               type="primary", key="pack_pdf")
        if st.button("Clear the combined report", key="pack_clear"):
            pack.clear()
            st.rerun()


def render_briefing():
    st.caption("MARKET ASSESSMENT · prepared from public labor market data")
    st.markdown(f"## {role_label}")
    st.markdown(" · ".join([where, f"BLS occupation: {occ.lower()}"] +
                           ([level.split(" (")[0] + " level"] if level_band else []) +
                           [f"{today_pt():%B %d, %Y}"]) + "  \n" + badge(pos))
    st.caption(f"Benchmark: BLS May {year} · {aging_desc}" + (" · industry adjustment (modeled)" if prem else ""))
    cols = st.columns(len(kpi_items()))
    for c, (a, b, n) in zip(cols, kpi_items()):
        with c, card():
            st.metric(a, b)
            st.caption(n)
    with card():
        st.markdown("##### What the market data shows")
        st.markdown(p1)
        if occ2 and area_row(occ2) is not None:
            r2 = area_row(occ2)
            b2 = band_coverage(band_lo, band_hi, r2, age * (premium_for(occ2) or 1.0))
            st.markdown(f"Measured against {occ2.lower()}, the same pay {b2['span'] if is_band else 'lands ' + b2['hi_phrase']}.")
    show(st.altair_chart, chart(row, factor))
    with card():
        st.markdown("##### Principal search constraints")
        if real_flags:
            for f in real_flags:
                st.markdown(f"{badge(f['level'])} **{f['issue']}.** {f['why']}")
        else:
            st.markdown("No material constraint identified from the requirements entered." if req_entered else
                        "Requisition details have not been assessed yet.")
    with card():
        st.markdown("##### Recommended actions")
        st.markdown("\n".join(f"- {a}" for a in actions))
    srcb = briefing_sourcing()
    if srcb:
        with card():
            st.markdown("##### Where to source")
            st.caption(srcb["note"])
            if srcb["rows"]:
                t = srcb["table"].drop(columns=["Concentration"])
                show(st.dataframe, t, hide_index=True, column_config={
                    "Local median": st.column_config.NumberColumn(format="$%d"),
                    "Workers": st.column_config.NumberColumn("People in role", format="%d")})
    if employer_line:
        with card():
            st.markdown("##### Employer wage filings")
            st.markdown(employer_line)
    export_buttons("brief")
    st.caption(f"Sources: BLS Occupational Employment and Wage Statistics (May {year}); U.S. Department of Labor "
               "LCA wage filings. Market figures are aged to today (modeled) and cover all experience levels; BLS "
               "pay excludes overtime, nonproduction bonuses, equity and benefits. Seniority ranges and constraint "
               "flags are rules of thumb. Nothing here predicts time to fill or offer acceptance.")


# ---------------------------------------------------------------------------
# Header
# ---------------------------------------------------------------------------
if view == "Client briefing":
    render_briefing()
    st.stop()

st.caption("ENGINEERING MARKET INTELLIGENCE · compensation, talent markets and hiring strategy")
st.markdown(f"## {role_label}")
sub = [where]
if title != NO_TITLE:
    sub.append(f"BLS occupation: {occ.lower()}" + (f" (compared with {occ2.lower()})" if occ2 else ""))
if level_band:
    sub.append(level.split(" (")[0] + " level")
if industry != ALL_IND:
    sub.append(industry.split(" (")[0])
st.markdown(" · ".join(sub) + "  \n" + badge(pos))

loaded_cfg = st.session_state.pop("_loaded_from", None) or st.session_state.get("_loaded_view")
if loaded_cfg:
    st.session_state["_loaded_view"] = loaded_cfg
    f_ = loaded_cfg.get("findings", {})
    with st.expander(f"Opened a saved search from {loaded_cfg.get('saved_at', 'an earlier date')}: original findings "
                     "vs. recalculated now", expanded=True):
        dv = loaded_cfg.get("data_vintage", {})
        st.markdown(f"**When saved** (BLS OEWS {dv.get('oews', '?')}, filings {dv.get('lca') or 'n/a'}): "
                    f"{f_.get('assessed_label', 'assessed figure')} of {money(f_.get('assessed_figure', 0))} was "
                    f"{f_.get('percentile_text', '?')}, positioning **{str(f_.get('positioning', '?')).lower()}**, "
                    f"market median {money(f_.get('market_median_today', 0))}.")
        st.markdown(f"**Recalculated now** (BLS OEWS May {year}): {ref_label.lower()} of {md_money(ref_pay)} is "
                    f"{ph_ref}, positioning **{pos.lower()}**, market median {md_money(median)}.")
        st.caption("The saved findings are kept as a record; the page shows the recalculation with the data loaded "
                   "today. Differences come from newer data or changed assumptions.")
        if st.button("Close this comparison"):
            st.session_state.pop("_loaded_view", None)
            st.rerun()

tabs = st.tabs(["Overview", "Requisition", "Talent markets", "Employers", "Scenarios", "Tools", "Methodology"])

# ===========================================================================
# Overview
# ===========================================================================
with tabs[0]:
    st.caption(f"Benchmark: BLS May {year} · {aging_desc}" + (" · industry adjustment (modeled)" if prem else ""))
    items = kpi_items()
    for col, (label, value, note) in zip(st.columns(len(items)), items):
        with col, card():
            st.metric(label, value)
            st.caption(note)
    with card():
        st.markdown("##### Compensation takeaway")
        st.markdown(p1)
    st.caption("For client-ready PDF and CSV reports, open the export section below.")
    show(st.altair_chart, chart(row, factor))
    legend = ["Navy ticks: BLS percentiles (aged to today)" if age > 1 else "Navy ticks: BLS percentiles",
              "blue: proposed pay"]
    if expected:
        legend.append("amber: expected hiring salary")
    if level_band:
        legend.append("teal shading: assumed range for the seniority level (rule of thumb)")
    st.caption("; ".join(legend) + ".")

    # ---- Consultant interpretation ----
    with card():
        st.markdown("##### Consultant interpretation")
        st.markdown("**Requirements.** " + p2 + ("" if req_entered else
                    " Add them under Requisition details in the sidebar to check what may constrain the search."))
        st.markdown("**To discuss with the client.**\n" + "\n".join(f"- {t}" for t in actions))
        st.caption(evidence_txt)

    if level_band:
        lp, hp = pay_at(level_band[0], row, factor), pay_at(level_band[1], row, factor)
        rng = f"{md_money(lp)}–{md_money(hp)} ({ordinal(level_band[0])}–{ordinal(level_band[1])} percentile)"
        v = level_verdict(p_ref, ph_ref, level_band)
        msg = {"below": "below", "within": "within", "above": "above"}.get(v, "outside")
        st.info(f"**Seniority check (rule of thumb):** {ref_label.lower()} is {msg} the assumed range for this "
                f"level: {rng}.")

    if industry != ALL_IND:
        if prem is None:
            st.caption(f"BLS has no national pay figure for {occ.lower()} in this industry, so no industry "
                       "adjustment is applied.")
        else:
            st.info(f"**Industry adjustment (modeled):** nationally, {industry.split(' (')[0].lower()} "
                    f"{industry_note(prem)} for {occ.lower()}. Local figures are scaled by {prem:.2f}. Before the "
                    f"adjustment, the local median is {md_money(row['A_MEDIAN'] * age)}.")

    if occ2:
        st.markdown(f"##### {occ} vs {occ2.lower()} {place}")
        recs = []
        for role in (occ, occ2):
            r, p = area_row(role), premium_for(role)
            if r is None:
                recs.append({"Occupation": role, "Median today": "no BLS data here", "Position": "–",
                             "Published median": "–", "Workers": "–"})
                continue
            f = age * (p or 1.0)
            b = band_coverage(band_lo, band_hi, r, f)
            recs.append({"Occupation": role, "Median today": money(pay_at(50, r, f)),
                         "Published median": money(r["A_MEDIAN"]),
                         "Position": f"{b['lo_label']} – {b['hi_label']}" if is_band else b["hi_label"],
                         "Workers": f"{r['TOT_EMP']:,.0f}" if pd.notna(r["TOT_EMP"]) else "n/a"})
        show(st.dataframe, pd.DataFrame(recs), hide_index=True)

    if pd.notna(emp) and emp < SMALL_SAMPLE:
        st.caption(f"Only about {emp:,.0f} people work in this role here, so BLS's pay estimates are less precise.")

# ===========================================================================
# Employers (computed before the summary so the summary can cite it)
# ===========================================================================
with tabs[3]:
    st.markdown(f"#### Recent employer wage filings: {occ.lower()}, {where}")
    st.caption("U.S. Department of Labor LCA disclosure data (H-1B/H-1B1/E-3). Certified, full-time filings only. Each records the wage an employer "
               "committed to pay a visa worker. **These are filings, not open jobs, accepted offers or completed "
               "hires.**")
    if comp is None:
        st.info("Employer filing data is not loaded.")
    else:
        if comp["fallback"]:
            st.caption(comp["fallback"])
        e_rows, view_e = comp["rows"], comp["view"]
        if view_e is not None:
            scope, period, view = comp["scope"], comp["period"], view_e
            recs = None
            if filing_records is not None:
                recs = filing_records[(filing_records["OCCUPATION"] == occ) & (filing_records["PERIOD"] == period)]
                if scope == "locally":
                    recs = recs[recs["AREA"] == str(row["AREA"])]
                if hide_staff:
                    recs = recs[~recs["STAFFING"].astype(bool)]
                # Never use an incomplete or mismatched record snapshot.
                if len(recs) != view["filings"]:
                    recs = None
            f1, f2 = st.columns([2, 1])
            title_q = f1.text_input("Filter by job title" if recs is not None else "Filter by typical job title", "",
                                    help="Matches individual filings." if recs is not None else
                                    "Matches each employer's most common title, not individual filings.")
            min_f = f2.number_input("Minimum filings per employer", 1, 50, 1, 1)
            if recs is not None:
                levels_ = sorted(recs["PW_WAGE_LEVEL"].fillna("Not reported").astype(str).unique())
                chosen_levels = st.multiselect("DOL prevailing wage level (not seniority)", levels_)
                dates_ = pd.to_datetime(recs["RECEIVED_DATE"], errors="coerce").dropna()
                chosen_dates = None
                if not dates_.empty and st.checkbox("Filter by filing received date"):
                    chosen_dates = st.date_input("Date range", (dates_.min().date(), dates_.max().date()),
                                                 min_value=dates_.min().date(), max_value=dates_.max().date())
                filtered = filter_records(recs, title_q, chosen_levels, chosen_dates, min_f)
                tbl = aggregate_records(filtered)
                st.markdown(f"**{len(tbl):,} matching employers** · **{len(filtered):,} matching certified filings**")
                share_ = exact_share(filtered, ref_pay)
                if share_ is not None:
                    st.caption(f"{share_:.1f}% of matching filing wage amounts exceed {money(ref_pay)} (exact record count).")
                if 0 < len(filtered) < 20:
                    st.warning("Small matching sample; use as individual examples, not a market rate.")
                st.caption("Status: certified only. DOL wage level is an administrative prevailing-wage classification, not an experience measurement.")
            else:
                tbl = e_rows.sort_values("FILINGS", ascending=False)
                if title_q.strip():
                    tbl = tbl[tbl["TOP_TITLE"].str.contains(title_q.strip(), case=False, na=False, regex=False)]
                tbl = tbl[tbl["FILINGS"] >= min_f]
                st.markdown(f"**{len(tbl):,} matching employers** · {int(tbl['FILINGS'].sum()):,} total filings "
                            "across those employers (all titles).")
                if title_q.strip() or min_f > 1:
                    st.caption("Exact matching-filing counts and wage distributions are unavailable in these employer summaries.")
                st.caption("Received-date and wage-level filters require the regenerated record-level file. Status: certified only.")
            with st.expander("Broader occupation benchmark (before table filters)", expanded=not (title_q.strip() or min_f > 1)):
                st.markdown(f"{view['employers']:,} employers · {view['filings']:,} filings {scope} ({period}).")
                if view["share_above"] is not None:
                    st.markdown(f"Estimated share above {md_money(ref_pay)}: **{view['share_above']:.0f}%** "
                                "(interpolated from published filing-distribution percentiles, not an exact count).")
            lead_share = e_rows.sort_values("FILINGS", ascending=False)["FILINGS"].iat[0] / view["filings"]
            warn = []
            if view["filings"] < 20:
                warn.append(f"only {view['filings']} filings: treat these as examples of what specific employers "
                            "offered, not a market rate")
            if view["employers"] > 1 and lead_share > 0.25:
                warn.append(f"{e_rows.sort_values('FILINGS', ascending=False)['EMPLOYER'].iat[0]} accounts for "
                            f"{lead_share:.0%} of filings, so one employer shapes these figures")
            if visa_context:
                warn.append("this role has citizenship or export-control requirements, so visa filings are context "
                            "rather than direct competitors, and they are left out of the client summary")
            if warn:
                st.warning("Broader occupation sample: " + "; ".join(w[0].upper() + w[1:] for w in warn) + ".")
            out = pd.DataFrame({
                "Employer": tbl["EMPLOYER"], "Filings": tbl["FILINGS"].astype(int),
                "Median filed wage": tbl["WAGE_MEDIAN"].round(-2), "Lowest": tbl["WAGE_MIN"].round(-2),
                "Highest": tbl["WAGE_MAX"].round(-2), "Typical title": tbl["TOP_TITLE"]})
            if not hide_staff:
                out["Type"] = ["Staffing / IT services" if f else "Direct employer" for f in tbl["STAFFING"].astype(bool)]
            money_cols = {c: st.column_config.NumberColumn(c, format="$%d") for c in ("Median filed wage", "Lowest", "Highest")}
            show(st.dataframe, out.head(25), hide_index=True, column_config=money_cols)
            st.download_button("Download this table (CSV)", out.to_csv(index=False).encode(),
                                file_name=f"wage_filings_{occ.split()[0].lower()}_{where.split(',')[0].replace(' ', '_')}.csv",
                                mime="text/csv")
            st.caption(f"Employer rows are summaries of each employer's filings; record-level detail is in the "
                       f"[DOL disclosure files]({DOL_URL}). Only visa-sponsoring employers appear, so defense and "
                       "ITAR-restricted employers are under-represented, and seniority varies within each employer's "
                       "filings. Not adjusted for industry or to today. " +
                       ("Counts and wage ranges use the matching individual records. " if recs is not None else
                        "Counts and wage ranges cover all titles at each matching employer. ") +
                       "The broader benchmark is independent of the table filters.")
        else:
            st.caption("No filings for this role here.")

# ===========================================================================
# Overview: copy-ready summary (after employers so it can cite them)
# ===========================================================================
with tabs[0]:
    with st.expander("Client summary, PDF report and data", expanded=True):
        note = summary_note()
        try:
            st.code(note, language=None, wrap_lines=True)
        except TypeError:
            st.code(note, language=None)
        st.caption("Use the copy icon at the top right of the box. The link reopens this view without the "
                   "requisition details.")
        export_buttons("ws")
        client_report_ui()

# ===========================================================================
# Requisition
# ===========================================================================
with tabs[1]:
    st.markdown("#### Requisition assessment")
    if not req_entered:
        st.info("Enter the job's requirements under **Requisition details** in the sidebar. Each one you specify "
                "is checked against the pay data and the local talent pool.")
    else:
        if not flags:
            st.success("No material concern identified from the requirements entered.")
        for f in flags:
            with card():
                st.markdown(f"{badge(f['level'])} **{f['issue']}**")
                st.markdown(f"- **Why it matters:** {f['why']}\n- **Evidence:** {f['evidence']}\n"
                            f"- **Assumption:** {f['assumption']}\n- **Adjustment to consider:** {f['action']}")
        if preferred:
            st.caption(f"{preferred} preferred skill{'s' if preferred != 1 else ''} entered; preferred items are not "
                       "treated as constraints.")
        st.caption("Rule-based flags (**rule of thumb**, not a score). Pay thresholds use tolerance: the 22nd and "
                   "45th percentile rather than exactly the 25th and 50th, so small differences near a cutoff "
                   "don't change the result. Eligibility for citizenship, clearance or export-control requirements "
                   "is decided by the employer, not this tool.")
    if difficulty:
        st.markdown("#### Market conditions (indicative)")
        st.markdown(f"Indicative difficulty: {badge({'Hard': SIGNIFICANT, 'Moderate': POTENTIAL}.get(difficulty['label'], 'Near market median'))} "
                    f"**{difficulty['label']}** (score {difficulty['score']} of 7)")
        st.markdown("\n".join(f"- {t}" for _, t, _ in difficulty["reasons"]))
        st.caption("A rule of thumb from three public signals: talent pool size (0–2), where the pay lands (0–3), and "
                   "the metro's engineering market pressure tier from Week 02 (0–2). It cannot see niche "
                   "requirements, which usually make a search harder.")

# ===========================================================================
# Talent markets
# ===========================================================================
with tabs[2]:
    st.markdown("#### Talent markets")
    t1, t2 = st.columns([2, 1])
    smode = t1.radio("Sourcing mode", ["Local hiring", "National relocation", "Remote hiring"], horizontal=True)
    min_w = t2.number_input("Minimum workers in the role per metro", 100, 20_000, 500, 100)
    money_cfg = {"Local median": st.column_config.NumberColumn(format="$%d"),
                 "Local median in hiring-metro prices": st.column_config.NumberColumn(format="$%d"),
                 "Concentration": st.column_config.NumberColumn(format="%.1f×"),
                 "Price level": st.column_config.NumberColumn(format="%.1f"),
                 "Workers": st.column_config.NumberColumn(format="%d")}
    if smode == "Local hiring":
        if metro == "United States":
            st.info("Pick a hiring metro in the sidebar to see the local market.")
        else:
            lq = row.get("LOC_QUOTIENT")
            cols = st.columns(4)
            with cols[0], card():
                st.metric("People in this role", f"{emp:,.0f}" if pd.notna(emp) else "n/a")
            with cols[1], card():
                st.metric("Concentration", f"{lq:.1f}×" if pd.notna(lq) else "n/a")
                st.caption("vs. the national share of jobs")
            with cols[2], card():
                st.metric(f"{ref_label.split(' ', 1)[1].capitalize()} percentile", rank_txt(p_ref, ph_ref))
            with cols[3], card():
                st.metric("Market pressure tier", tier or "not rated")
                st.caption("Week 02 index")
            if home_geo().get("LAT") is not None:
                radius = st.slider("Commuting radius (miles, between metro center points)", 20, 150, 60, 10)
                near = sourcing_table(100, max_miles=radius)
                if len(near) > 1:
                    tot = int(near["Workers"].sum())
                    st.markdown(f"**{len(near)} metros** within {radius} miles, with about **{tot:,}** people in this "
                                f"role between them (metros with 100+ in the role).")
                    show(st.dataframe, public_cols(near).sort_values("Distance (mi)"), hide_index=True,
                         column_config=money_cfg)
                else:
                    st.caption(f"No other metro with 100+ people in this role lies within {radius} miles.")
                st.caption("Distances run between Census metro interior points, so they are approximate. Metros are "
                           "large, and actual commutes depend on where the job and the candidate are.")
            st.caption("Employed workers are not the same as available or interested candidates.")
    else:
        if smode == "National relocation" and relocation == "Not offered":
            st.warning("Relocation assistance is **not offered**, so these markets are only practical if the client "
                       "changes that policy or candidates move at their own cost.")
        if smode == "Remote hiring" and work in ("On-site", "Hybrid"):
            st.warning(f"The role is **{work.lower()}**, so remote sourcing only applies if the client allows it.")
        if smode == "National relocation" and metro == "United States":
            st.info("Choose a hiring metro for a relocation assessment. Until then, this is national market exploration "
                    "only; distance and hiring-metro purchasing power are not available.")
        st.caption(("Candidates would relocate to the selected hiring metro. " if smode == "National relocation" and metro != "United States" else
                    "National market exploration; no destination assumed. " if smode == "National relocation" else
                    "Candidates stay where they live. ") + f"Pay is ranked against each metro's own market for "
                   f"{occ.lower()}, using {ref_label.lower()} ({md_money(ref_pay)})"
                   + (" with the same industry adjustment." if prem else "."))
        src = sourcing_table(min_w, exclude_home=True)
        if src.empty:
            st.caption("No metros meet the minimum size.")
        else:
            counts = src["Priority"].value_counts()
            st.markdown(" · ".join(f"**{counts.get(x, 0)}** {x.lower()}" for x in
                                   ("Primary", "Needs a strong pitch", "Secondary", "Low priority")))
            mp = us_map(src)
            if mp is not None:
                show(st.altair_chart, mp)
                st.caption("Circle size: people in the role. Color and tooltip: sourcing priority. Diamond: hiring "
                           "location. The table below has the same information.")
            sort_opts = ["Priority", "Workers", "Concentration", "Pay percentile there"] + (
                ["Distance (mi)"] if "Distance (mi)" in src and src["Distance (mi)"].notna().any() else [])
            sort_by = st.radio("Sort table by", sort_opts, horizontal=True)
            view_t = public_cols(src)
            if sort_by == "Pay percentile there":
                key_ = src["Pay percentile there"].str.extract(r"(\d+)", expand=False).astype(float)
                key_[src["Pay percentile there"].str.startswith("<")] = 0
                key_[src["Pay percentile there"].str.startswith(">")] = 100
                view_t = view_t.assign(_k=key_).sort_values("_k", ascending=False).drop(columns="_k")
            elif sort_by in ("Workers", "Concentration"):
                view_t = view_t.sort_values(sort_by, ascending=False)
            elif sort_by == "Distance (mi)":
                view_t = view_t.sort_values(sort_by)
            st.markdown("##### Compare up to three metros")
            selected = st.multiselect("Select metros", view_t["Metro"].unique().tolist(),
                                      max_selections=3, key="metro_compare")
            if selected:
                comparison = view_t[view_t["Metro"].isin(selected)]
                show(st.dataframe, comparison, hide_index=True, column_config=money_cfg)
                st.caption("The same assessed pay is compared in every metro. Workforce counts are not available candidates.")
            show(st.dataframe, view_t, hide_index=True, column_config=money_cfg)
            st.download_button("Download this table (CSV)", view_t.to_csv(index=False).encode(),
                               file_name=f"talent_markets_{occ.split()[0].lower()}.csv", mime="text/csv")
            notes = [f"**Primary:** pay ranks at the {ordinal(cuts[1])} percentile or higher there (the near-market "
                     "range) and the metro has deep talent (5,000+ in the role, or 500+ and at least 1.2× the national "
                     "concentration). **Needs a strong pitch:** deep talent, but the pay ranks below that. "
                     "**Secondary:** competitive pay, thinner talent. Size and concentration are shown separately: a "
                     "high location quotient alone does not mean a large pool. Workers are employed, not necessarily "
                     "looking (**rule of thumb**)."]
            if "Price level" in view_t:
                notes.append(f"**Price level:** BEA Regional Price Parity ({RPP_YEAR}), all items, U.S. = 100. "
                             "**Local median in hiring-metro prices:** what each metro's typical pay for the role buys, "
                             "restated at the hiring metro's price level. BEA parities are metro-wide averages and "
                             "include housing, so an individual's costs can differ.")
            st.caption(" ".join(notes))

# ===========================================================================
# Scenarios
# ===========================================================================
with tabs[4]:
    st.markdown("#### Scenario comparison")
    st.caption("Save the current setup as the baseline, change the sidebar (pay, expected salary, location, work "
               "arrangement, relocation, experience, requirements), and save alternatives. The baseline never changes "
               "unless you replace it. Scenarios last until you close the page; save a search file to keep them.")
    scen = st.session_state.setdefault("scenarios", [])
    src_all = sourcing_table(500, exclude_home=True)

    def snapshot(name_: str) -> dict:
        return {"name": name_, "config": current_config(),
                "row": {"Occupation": occ, "Location": where,
                        "Compensation": krange(band_lo, band_hi) if is_band else k(offer),
                        "Expected hiring salary": k(expected) if expected else "Not set",
                        "Employment type": employment_type, "Work arrangement": work, "Relocation": relocation,
                        "Experience required": f"{years_req}+ years" if years_req else NOT_SPECIFIED,
                        "Must-have skills": str(must_haves) if must_haves else "–",
                        "Assessed figure": f"{k(ref_pay)}" + (" (midpoint)" if ref_illustrative else ""),
                        "Percentile": rank_txt(p_ref, ph_ref), "Market positioning": pos,
                        "To reach the median": k(median - ref_pay) if ref_pay < median else "Already there"},
                "num": {"pay": ref_pay, "pct": p_ref, "sig": sum(f["level"] == SIGNIFICANT for f in flags),
                        "pot": sum(f["level"] == POTENTIAL for f in flags),
                        "primary": int((src_all["Priority"] == "Primary").sum()) if not src_all.empty else 0}}

    a1, a2 = st.columns([2, 1])
    default_name = "Baseline" if not scen else f"Alternative {chr(64 + len(scen))}"
    name = a1.text_input("Name for the current setup", default_name)
    if a2.button("Save as baseline" if not scen else "Save as alternative", type="primary",
                 disabled=len(scen) >= 4):
        candidate = name.strip() or default_name
        if candidate in [sc["name"] for sc in scen]:
            st.warning("Use a unique scenario name.")
        else:
            scen.append(snapshot(candidate))
            st.rerun()
    if len(scen) >= 4:
        st.caption("Four scenarios saved (a baseline and three alternatives). Delete one to add another.")

    if scen:
        base = scen[0]["num"]
        cols_ = {}
        for i, sc in enumerate(scen):
            r_ = dict(sc["row"])
            n_ = sc["num"]
            if i:
                dpay = n_["pay"] - base["pay"]
                r_["Change vs baseline: assessed pay"] = f"{'+' if dpay >= 0 else '-'}{k(abs(dpay))}"
                r_["Change vs baseline: percentile"] = ("n/a" if n_["pct"] is None or base["pct"] is None else
                                                       f"{n_['pct'] - base['pct']:+.0f} points")
                r_["Change vs baseline: constraints"] = (f"{n_['sig'] - base['sig']:+d} significant, "
                                                         f"{n_['pot'] - base['pot']:+d} potential")
                r_["Change vs baseline: primary markets"] = f"{n_['primary'] - base['primary']:+d}"
            r_["Significant constraints"] = n_["sig"]
            r_["Potential constraints"] = n_["pot"]
            r_["Primary sourcing markets"] = n_["primary"]
            label_ = sc["name"] if i or sc["name"].lower().startswith("baseline") else f"Baseline: {sc['name']}"
            cols_[label_] = r_
        table = pd.DataFrame(cols_).fillna("–").astype(str)
        show(st.dataframe, table)
        st.caption("Shows market positioning, flagged constraints and sourcing options only. It does not predict how a "
                   "search will go or how many candidates will accept.")

        names = [sc["name"] for sc in scen]
        b1, b2 = st.columns([2, 3])
        target_ = b1.selectbox("Scenario", names, key="scen_pick")
        idx = names.index(target_)
        c1_, c2_, c3_, c4_ = b2.columns(4)
        c1_.button("Load into setup", on_click=apply_config, args=(scen[idx]["config"],),
                   help="Puts this scenario's settings back in the sidebar.")
        if c2_.button("Duplicate", disabled=len(scen) >= 4):
            dup = json.loads(json.dumps(scen[idx], default=str))
            base_name = f"{scen[idx]['name']} (copy)"
            dup["name"] = base_name
            i = 2
            while dup["name"] in names:
                dup["name"] = f"{base_name} {i}"
                i += 1
            scen.append(dup)
            st.rerun()
        if c3_.button("Delete"):
            scen.pop(idx)
            st.rerun()
        if c4_.button("Make baseline", disabled=idx == 0):
            scen.insert(0, scen.pop(idx))
            st.rerun()
        r1_, r2_ = st.columns([2, 1])
        new_name = r1_.text_input("Rename the selected scenario", scen[idx]["name"], key=f"rename_{idx}")
        if r2_.button("Rename") and new_name.strip():
            if new_name.strip() in [sc["name"] for i, sc in enumerate(scen) if i != idx]:
                st.warning("Use a unique scenario name.")
            else:
                scen[idx]["name"] = new_name.strip()
                st.rerun()
        if st.button("Update selected scenario from current setup", disabled=idx == 0,
                     help="Edit the search setup, then replace this alternative with the recalculated results. Baseline is protected."):
            scen[idx] = snapshot(scen[idx]["name"])
            st.rerun()
        st.session_state["report_scen"] = st.multiselect(
            "Include in the detailed PDF report", names, default=[n for n in st.session_state.get("report_scen", names)
                                                                   if n in names])
        st.download_button("Download scenarios (CSV)", table.to_csv().encode(), file_name="scenarios.csv",
                           mime="text/csv")
    else:
        st.info("No scenarios saved yet. Save the current setup as the baseline to start.")

    st.markdown("#### Compensation sensitivity")
    st.caption(f"How {ref_label.lower()} ({md_money(ref_pay)}) would position with more budget. Numbers change; "
               "this does not estimate any change in acceptance or time to fill.")
    sens = []
    for inc in (0, 5_000, 10_000, 15_000, 20_000):
        p_, ph_ = percentile_of(ref_pay + inc, row, factor)
        sens.append({"Increase": "Current" if inc == 0 else f"+{k(inc)}", "Pay": money(ref_pay + inc),
                     "Percentile": rank_txt(p_, ph_), "Market positioning": positioning(p_, ph_, cuts),
                     "Gap to median": money(max(median - ref_pay - inc, 0)) if ref_pay + inc < median else "At or above"})
    show(st.dataframe, pd.DataFrame(sens), hide_index=True)

# ===========================================================================
# Tools
# ===========================================================================
with tabs[5]:
    st.markdown("#### Consultant tools")
    with card():
        st.markdown("**What will it take to move a candidate?**")
        a1, a2 = st.columns(2)
        current = a1.number_input("Candidate's compensation expectation or current pay, where lawful to ask ($)",
                                  20_000, 600_000, int(round(median / 1_000) * 1_000), 1_000,
                                  help="Several states, including California, bar asking candidates about pay "
                                       "history. Use the candidate's stated expectation where that applies.")
        raise_pct = a2.slider("Increase needed to move (%)", 0, 30, 10)
        target = switching_target(current, raise_pct)
        _, ph_t = percentile_of(target, row, factor)
        gap = target - band_hi
        vs = (f"{md_money(gap)} above the top of the band" if is_band else f"{md_money(gap)} above the offer") \
            if gap > 0 else ("within the band" if is_band and target >= band_lo else
                             "below the band" if is_band else "covered by the offer")
        st.markdown(f"Target offer **{md_money(target)}** (+{md_money(target - current)}): {ph_t} for "
                    f"{occ.lower()} {place}, and {vs}.")
        st.caption("Illustrative: the increase is your assumption, not a measured switching premium.")
    with card():
        st.markdown("**Offer package comparison**")
        st.caption("Compare the full offer with what the candidate expects. Values you enter here stay on this screen.")
        o1, o2 = st.columns(2)
        with o1:
            st.markdown("*Proposed offer*")
            ob = st.number_input("Base salary ($)", 20_000, 600_000, int(round(ref_pay / 1_000) * 1_000), 1_000, key="o_base")
            obp = st.number_input("Target annual bonus (% of base)", 0.0, 100.0, 0.0, 1.0, key="o_bonus")
            osg = st.number_input("Signing bonus ($)", 0, 200_000, 0, 1_000, key="o_sign")
            orl = st.number_input("Relocation assistance ($)", 0, 200_000, 0, 1_000, key="o_reloc")
        with o2:
            st.markdown("*Candidate's expectation*")
            cb = st.number_input("Expected base salary ($)", 20_000, 600_000, int(round(median / 1_000) * 1_000), 1_000,
                                 key="c_base")
            cbp = st.number_input("Expected annual bonus (% of base)", 0.0, 100.0, 0.0, 1.0, key="c_bonus")
        op, cp = offer_package(ob, obp, osg, orl), offer_package(cb, cbp)
        d_rec = op["recurring"] - cp["recurring"]
        st.markdown(f"Offer: **{md_money(op['recurring'])}** a year in base plus target bonus, "
                    f"**{md_money(op['first_year'])}** in first-year cash with one-time items. Candidate expects "
                    f"**{md_money(cp['recurring'])}** a year. Recurring difference: "
                    f"**{'+' if d_rec >= 0 else '-'}{md_money(abs(d_rec))}**.")
        st.caption("Target bonuses are not guaranteed, and one-time items (signing, relocation) do not recur. Benefits, "
                   "equity and retirement contributions are not included. Estimates only.")
    with card():
        st.markdown("**Contract rate and annual salary**")
        q1, q2, q3 = st.columns(3)
        rate = q1.number_input("Hourly rate ($)", 10.0, 500.0, float(round(hourly_equivalent(band_hi))), 1.0)
        hours = q2.number_input("Hours per week", 10, 80, 40, 1)
        weeks = q3.number_input("Paid weeks per year", 30, 52, 52, 1)
        annual = annualize(rate, hours, weeks)
        _, ph_a = percentile_of(annual, row, factor)
        st.markdown(f"**{md_money(rate)}/hour** is **{md_money(annual)} a year** at straight time: {ph_a} for "
                    f"{occ.lower()} {place}. {ref_label} works out to **{md_money(hourly_equivalent(ref_pay))}/hour** "
                    "at 40 hours × 52 weeks.")
        st.caption("Straight time only: no overtime, bonuses or paid time off. Arrangements differ: a W-2 contractor "
                   "employed by an agency may receive benefits, while an independent (1099) contractor covers their own "
                   "benefits and gaps between assignments, so their rates usually run higher.")
        with st.expander("Internal only: bill rate and margin (never shown in client views or reports)"):
            i1, i2, i3 = st.columns(3)
            bill = i1.number_input("Bill rate ($/hour)", 10.0, 1_000.0, float(round(rate * 1.45)), 1.0, key="bill")
            burden = i2.number_input("Employer burden (% of pay)", 0.0, 60.0, 20.0, 1.0, key="burden",
                                     help="Payroll taxes, insurance and any benefits for a W-2 contractor.")
            cm = contract_margin(bill, rate, burden)
            i3.metric("Gross margin per hour", money(cm["margin"]))
            st.caption(f"Loaded cost {md_money(cm['cost'])}/hour · margin {cm['margin_pct']:.1f}% of bill rate · markup "
                       f"{cm['markup_pct']:.0f}% over pay rate. Not saved, shared or exported.")
    with card():
        st.markdown("**Relocation comparison**")
        all_metros = [m_ for m_ in metros if m_ != "United States"]
        r1, r2, r3 = st.columns(3)
        origin = r1.selectbox("Candidate's current metro", all_metros,
                              index=all_metros.index(metro) if metro in all_metros else 0)
        dest = r2.selectbox("Destination metro", all_metros,
                            index=all_metros.index(metro) if metro in all_metros else 0, key="dest_metro")
        pay_in = r3.number_input("Pay in the current metro ($)", 20_000, 600_000, int(round(ref_pay / 1_000) * 1_000),
                                 1_000)
        ro, rd = area_row(occ, origin), area_row(occ, dest)
        if ro is None or rd is None:
            st.caption("BLS has no pay data for this occupation in one of these metros.")
        else:
            eq, how = relocation_equivalent(pay_in, ro, rd, factor, factor)
            st.markdown(f"{md_money(pay_in)} for {occ.lower()} in {short(origin)} is equivalent to about "
                        f"**{md_money(eq)}** in {short(dest)} ({how} of each metro's pay for this role).")
            go, gd = GEO_BY_AREA.get(str(ro["AREA"]), {}), GEO_BY_AREA.get(str(rd["AREA"]), {})
            if pd.notna(go.get("RPP", float("nan"))) and pd.notna(gd.get("RPP", float("nan"))):
                pe = price_equivalent(pay_in, float(go["RPP"]), float(gd["RPP"]))
                st.markdown(f"For the same **buying power**, {short(dest)} would take about **{md_money(pe)}** (BEA price "
                            f"levels {go['RPP']:.1f} vs {gd['RPP']:.1f}, U.S. = 100, {RPP_YEAR}).")
            st.caption("The first figure compares position in each metro's pay distribution for the occupation. The "
                       "buying-power figure uses BEA Regional Price Parities (metro-wide, all items, including "
                       "housing); an individual's costs can differ.")

with tabs[5]:
    with card():
        st.markdown("**Boolean search builder**")
        st.caption("Built from common titles for the BLS occupation(s) and the must-have and preferred skills in the "
                   "sidebar. Edit freely; broad strings find more people, narrow strings fewer but closer matches.")
        syn = list(dict.fromkeys(TITLE_SYNONYMS.get(occ, []) + (TITLE_SYNONYMS.get(occ2, [])[:2] if occ2 else [])))
        bt = st.text_area("Job titles (one per line)", "\n".join(syn), height=120, key="bool_titles")
        bi = st.text_input("Industry terms (comma separated, optional)",
                           ", ".join(industry.split(" (")[0].lower().split(" & ")[:2]) if industry != ALL_IND else "",
                           key="bool_ind")
        bs = boolean_strings([x for x in bt.splitlines()], must_list, pref_list,
                             [x.strip() for x in bi.split(",") if x.strip()])
        st.markdown("Broad")
        st.code(bs["broad"] or "(add titles)", language=None)
        st.markdown("Narrow")
        st.code(bs["narrow"] or "(add titles)", language=None)
        if not must_list:
            st.caption("Add must-have skills under Requisition details to make the strings more specific.")

# ===========================================================================
# Methodology
# ===========================================================================
with tabs[6]:
    st.markdown("#### Data sources and vintages")
    period_txt = competitors[0]["PERIOD"].iat[0] if competitors is not None else "not loaded"
    show(st.dataframe, pd.DataFrame([
        {"Source": "BLS Occupational Employment and Wage Statistics (OEWS)", "Used for":
         "Pay percentiles, employment, location quotients by metro", "Vintage": f"May {year}", "Evidence type": "Published"},
        {"Source": "BLS OEWS national industry-specific estimates", "Used for": "Industry pay adjustment",
         "Vintage": f"May {year}", "Evidence type": "Published, applied locally as a model"},
        {"Source": "BLS Employment Cost Index (wages and salaries)", "Used for": "Optional national wage-aging proxy",
         "Vintage": eci["period"] if eci else "not loaded", "Evidence type": "Published rate applied as a model"},
        {"Source": "DOL OFLC LCA (H-1B/H-1B1/E-3) disclosure data", "Used for": "Employer wage filings",
         "Vintage": period_txt, "Evidence type": "Public filings (not vacancies or hires)"},
        {"Source": "U.S. Census Bureau 2023 Gazetteer (CBSA)", "Used for": "Map locations and distances",
         "Vintage": "2023 metro definitions" if geo is not None else "not loaded", "Evidence type": "Published"},
        {"Source": "BEA Regional Price Parities by MSA", "Used for": "Price levels and buying-power comparisons",
         "Vintage": str(RPP_YEAR) if RPP_YEAR else "not loaded", "Evidence type": "Published; applied as a model"},
        {"Source": "Week 02 engineering market pressure index", "Used for": "Market conditions",
         "Vintage": "BLS OEWS + Indeed Hiring Lab postings", "Evidence type": "Calculated index"},
    ]), hide_index=True)
    st.markdown("#### Evidence labels")
    st.markdown("- **Published:** figures as BLS or DOL released them.\n"
                "- **Calculated:** derived directly from published figures (for example, interpolated percentiles).\n"
                "- **Modeled:** depends on an assumption you can change (aging to today, industry adjustment).\n"
                "- **Rule of thumb:** a heuristic, not measured data (seniority bands, requisition flags, "
                "indicative difficulty, sourcing priority).")
    st.markdown("#### How it is calculated")
    st.markdown(f"""
- **Percentiles:** BLS publishes annual pay at the 10th, 25th, 50th, 75th and 90th percentiles for each occupation and
  metro. Pay between them is placed by interpolation on a log scale. Pay below the 10th or above the 90th is reported as
  such, because BLS publishes nothing beyond them; missing or suppressed BLS figures are shown as n/a, never as zero.
- **What BLS counts as pay:** base wages plus incentive pay such as production bonuses and commissions. It excludes
  overtime, nonproduction bonuses (such as year-end or signing bonuses), equity and employer-paid benefits. The BLS
  distribution covers everyone employed in the role, which is not the same as the offers recruiters see.
- **Aging:** figures are scaled from May {year} to today using {aging_desc}. The manual default is 3.5%;
  the optional ECI method uses the most recent bundled 12-month wage-growth observation as a constant annual proxy.
  This extrapolates the rate, not the observed cumulative change, and does not measure engineering-specific wages.
  The published BLS figure is always shown alongside.
- **Industry adjustment:** BLS publishes pay by industry (4-digit NAICS) nationally only. The local distribution is
  scaled by the industry's national median for the role divided by the all-industry median, which assumes the
  industry gap is similar everywhere.
- **Seniority benchmark (rule of thumb):** BLS does not publish pay by experience. Entry 10th–25th, intermediate
  25th–50th, senior 50th–75th, lead 75th–90th percentile.
- **Market positioning (interpretive heuristic, adjustable in Advanced settings):** substantial compensation concern
  below the {ordinal(cuts[0])} percentile, potential constraint from the {ordinal(cuts[0])} to the {ordinal(cuts[1])}, near
  market from the {ordinal(cuts[1])} to the {ordinal(cuts[2])}, above market to the {ordinal(cuts[3])}, strong relative
  positioning beyond. The wide near-market range keeps small differences around the median from changing the label.
- **Which figure is assessed:** the expected hiring salary when given; otherwise the band midpoint, labeled
  illustrative; otherwise the single offer. The band minimum and maximum are always shown.
- **Job-title shortcuts:** BLS classifies jobs by duties, not titles; check the duties if a role is unusual.
- **Privacy:** requisition details stay on screen and are not written into shared links.
- **Not advice:** a market check from public data, not a compensation study, and not a prediction of time to fill or
  acceptance.

Sources: [BLS OEWS]({BLS_URL}) · [DOL OFLC disclosure data]({DOL_URL}) · Code, data and tests:
[{REPO.split('github.com/')[1]}]({REPO}/tree/main/tools/offer-checker)
""")
    if ind is not None:
        st.markdown(f"#### Which industries pay {occ.lower()} the most (national, published)")
        iv = ind[ind["OCCUPATION"] == occ].sort_values("PREMIUM", ascending=False)
        if iv.empty:
            st.caption("No industry figures for this role.")
        else:
            show(st.dataframe, pd.DataFrame({
                "Industry": iv["INDUSTRY"], "vs all industries": [f"{(p - 1) * 100:+.0f}%" for p in iv["PREMIUM"]],
                "Published median": [money(m_) for m_ in iv["A_MEDIAN"]],
                "Workers": [f"{e:,.0f}" for e in iv["TOT_EMP"]]}), hide_index=True)

st.caption(f"Shareable link (no requisition details): {share_link}")
