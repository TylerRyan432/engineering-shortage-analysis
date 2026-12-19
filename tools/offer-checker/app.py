"""
Engineering Offer Competitiveness Checker
=========================================
Where does a salary offer land in the local pay distribution for that engineering role?

Data: BLS Occupational Employment and Wage Statistics (OEWS), annual pay percentiles by metro.
Run locally (from the repo root):   streamlit run tools/offer-checker/app.py
"""

from __future__ import annotations

from datetime import date
from pathlib import Path

import altair as alt
import pandas as pd
import streamlit as st

from pay_math import (LEVEL_BANDS, PCT_COLS, level_verdict, md_money, money, ordinal,
                      pay_at, percentile_of, short)

DATA = Path(__file__).parent / "oews_engineering_pay.csv"
ACCENT, GREY, BAND = "#1f6feb", "#8c959f", "#1f6feb"
SMALL_SAMPLE = 300          # below this many workers, BLS estimates are noisier
REPO = "https://github.com/TylerRyan432/engineering-shortage-analysis"

st.set_page_config(page_title="Engineering Offer Checker", page_icon="📐", layout="centered")


def show(fn, obj, **kw):
    """Full-width display that works on old and new Streamlit versions."""
    try:
        return fn(obj, width="stretch", **kw)
    except TypeError:
        return fn(obj, use_container_width=True, **kw)


@st.cache_data
def load() -> pd.DataFrame:
    return pd.read_csv(DATA, dtype={"AREA": str})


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


# ---------------------------------------------------------------------------
# Inputs
# ---------------------------------------------------------------------------
d = load()
year = int(d["YEAR"].max())

st.title("Engineering Offer Competitiveness Checker")
st.caption(f"Where does a salary land in the local pay range? Based on BLS pay data for May {year}.")

occupations = sorted(d["OCCUPATION"].unique())
occ_default = param("role", "Civil engineers")
occ = st.selectbox("Role", occupations,
                   index=occupations.index(occ_default) if occ_default in occupations else 0)

areas = d[d["OCCUPATION"] == occ]
metros = ["United States"] + sorted(m for m in areas["AREA_TITLE"].unique() if m != "United States")
metro_default = param("metro", "United States")
metro = st.selectbox("Metro area", metros,
                     index=metros.index(metro_default) if metro_default in metros else 0,
                     help="BLS metropolitan statistical areas. 'United States' = national figures.")

col_a, col_b = st.columns([3, 2])
try:
    salary_default = int(float(param("salary", 105_000)))
except ValueError:
    salary_default = 105_000
offer = col_a.number_input("Base salary offered ($ per year)", min_value=20_000, max_value=600_000,
                           value=min(max(salary_default, 20_000), 600_000), step=1_000)
levels = list(LEVEL_BANDS)
level_default = param("level", levels[0])
level = col_b.selectbox("Experience level", levels,
                        index=levels.index(level_default) if level_default in levels else 0,
                        help="Optional. BLS pools all experience levels; this compares the offer with the "
                             "percentile band a competitive offer typically targets at each level.")

with st.expander("Adjust BLS data to today"):
    months = months_since_survey(year)
    growth = st.slider("Assumed annual wage growth since the survey (%)", 0.0, 6.0, 3.5, 0.5,
                       help="BLS pay data are for May of the survey year. This ages them forward to today. "
                            "Set to 0 to use the published figures as-is.")
    factor = (1 + growth / 100) ** (months / 12)
    st.caption(f"{months} months since May {year}: BLS figures scaled by {factor:.3f}.")

try:  # keep the URL in sync so the page can be shared
    st.query_params.update({"role": occ, "metro": metro, "salary": str(int(offer)), "level": level})
except Exception:
    pass

# ---------------------------------------------------------------------------
# Result
# ---------------------------------------------------------------------------
row = areas[areas["AREA_TITLE"] == metro].iloc[0]
pct, phrase = percentile_of(offer, row, factor)
place = "nationally" if metro == "United States" else f"in {short(metro)}"
st.subheader(f"This offer is {phrase} for {occ.lower()} {place}.")

median = pay_at(50, row, factor)
c1, c2, c3 = st.columns(3)
c1.metric("Estimated percentile", ordinal(round(pct)) if pct is not None
          else phrase.replace(" the ", " ").replace(" percentile", "").capitalize())
c2.metric("National median" if metro == "United States" else "Local median", money(median))
c2.caption(f"Offer is {abs(offer / median - 1) * 100:.1f}% {'above' if offer >= median else 'below'} the median")
emp = row["TOT_EMP"]
c3.metric("Employed nationally" if metro == "United States" else "Employed in this metro",
          f"{emp:,.0f}" if pd.notna(emp) else "n/a")

band = LEVEL_BANDS[level]
verdict = level_verdict(pct, phrase, band)
if band:
    lo_pay, hi_pay = pay_at(band[0], row, factor), pay_at(band[1], row, factor)
    rng = f"{md_money(lo_pay)}–{md_money(hi_pay)} ({ordinal(band[0])}–{ordinal(band[1])} percentile)"
    if verdict == "below":
        st.warning(f"**Below the typical range for this level:** {rng}. "
                   f"Raising the offer to {md_money(lo_pay)} (+{md_money(lo_pay - offer)}) reaches the bottom of it.")
    elif verdict == "within":
        st.success(f"**Within the typical range for this level:** {rng}.")
    else:
        st.info(f"**Above the typical range for this level:** {rng}.")
elif pct is not None and pct < 50:
    st.info(f"To reach the median: **{md_money(median)}** (+{md_money(median - offer)}). "
            f"75th percentile: **{md_money(pay_at(75, row, factor))}**.")
elif pct is not None and pct < 75:
    st.info(f"Above the median. The 75th percentile is **{md_money(pay_at(75, row, factor))}**.")

if pd.notna(emp) and emp < SMALL_SAMPLE:
    st.caption(f"⚠️ Only about {emp:,.0f} people work in this role here, so BLS's pay estimates are less precise.")

# ---------- Pay range chart ----------
pts = pd.DataFrame([{"Percentile": "Median" if p == 50 else f"{ordinal(p)}", "Pay": row[c] * factor}
                    for c, p in PCT_COLS.items() if pd.notna(row[c])])
lo, hi = min(pts["Pay"].min(), offer) * 0.92, max(pts["Pay"].max(), offer) * 1.05
x = alt.X("Pay:Q", title="Annual pay ($)", scale=alt.Scale(domain=[lo, hi], zero=False, nice=False),
          axis=alt.Axis(format="$,.0f", tickCount=6))
layers = []
if band:
    band_df = pd.DataFrame({"Pay": [lo_pay], "Pay2": [hi_pay]})
    layers.append(alt.Chart(band_df).mark_rule(color=BAND, opacity=0.18, strokeWidth=26).encode(x=x, x2="Pay2:Q"))
line = pd.DataFrame({"Pay": [pts["Pay"].min()], "Pay2": [pts["Pay"].max()]})
layers.append(alt.Chart(line).mark_rule(color=GREY, strokeWidth=6, opacity=0.35).encode(x=x, x2="Pay2:Q"))
layers.append(alt.Chart(pts).mark_tick(color=GREY, thickness=2, size=26)
              .encode(x=x, tooltip=["Percentile", alt.Tooltip("Pay:Q", format="$,.0f")]))
layers.append(alt.Chart(pts).mark_text(dy=-24, color=GREY, fontSize=11).encode(x=x, text="Percentile"))
offer_df = pd.DataFrame({"Pay": [offer], "label": [f"Offer {money(offer)}"]})
layers.append(alt.Chart(offer_df).mark_point(color=ACCENT, size=260, filled=True, shape="diamond").encode(x=x))
layers.append(alt.Chart(offer_df).mark_text(dy=24, color=ACCENT, fontSize=12, fontWeight="bold")
              .encode(x=x, text="label"))
chart = alt.layer(*layers).properties(height=150, padding={"top": 28, "left": 10, "right": 20, "bottom": 5})
show(st.altair_chart, chart)
if band:
    st.caption("Shaded: the typical range for the selected experience level.")

# ---------- Same offer, other markets ----------
st.markdown("#### Same offer, other metros")
st.caption("Where this salary would rank among local pay for the same role (metros with 500+ workers in the role).")
rows = []
for _, r in areas[(areas["AREA_TITLE"] != "United States") & (areas["TOT_EMP"] >= 500)].iterrows():
    p, lab = percentile_of(offer, r, factor)
    key = p if p is not None else (-1 if lab.startswith("below") else 101)
    rows.append({"Metro": short(r["AREA_TITLE"]),
                 "Offer ranks": ordinal(round(p)) if p is not None else lab.replace(" the ", " ").replace(" percentile", ""),
                 "Local median": money(r["A_MEDIAN"] * factor), "_k": key})
if rows:
    comp = pd.DataFrame(rows).sort_values("_k", ascending=False).drop(columns="_k")
    left, right = st.columns(2)
    left.markdown("**Most competitive**")
    show(left.dataframe, comp.head(8), hide_index=True)
    right.markdown("**Least competitive**")
    show(right.dataframe, comp.tail(8).iloc[::-1], hide_index=True)
else:
    st.caption("No metros with 500+ workers in this role.")

st.caption("🔗 The page address updates with your inputs, so you can copy it to share this exact check.")

# ---------- Method ----------
with st.expander("How this is calculated"):
    st.markdown(f"""
- **Data:** BLS Occupational Employment and Wage Statistics (OEWS), May {year}. BLS publishes annual pay at the
  10th, 25th, 50th, 75th and 90th percentiles for each occupation and metro.
- **Percentile estimate:** interpolated between those five points on a log scale. Offers below the 10th or above
  the 90th percentile are reported as such, because BLS publishes nothing beyond them.
- **Experience levels:** OEWS pools all experience levels. The level bands (entry 10th–25th, intermediate
  25th–50th, senior 50th–75th, lead 75th–90th) are a rule of thumb, not BLS data.
- **Aging:** figures are scaled to today at the growth rate you choose (default 3.5% a year).
- **Base pay only:** OEWS covers wages and salaries, excluding bonuses, benefits and equity.
- **Not advice:** a quick market check, not a compensation study. Licensure (PE), clearances, specialty
  and industry can move pay well outside these ranges.

Code, data and tests: [{REPO.split('github.com/')[1]}]({REPO}/tree/main/tools/offer-checker)
""")
