"""Tests for the percentile math.  Run from the repo root:  pytest tools/offer-checker"""

import math

import pandas as pd
import pytest

from pay_math import level_verdict, md_money, ordinal, pay_at, percentile_of, short

ROW = pd.Series({"A_PCT10": 60_000, "A_PCT25": 75_000, "A_MEDIAN": 95_000,
                 "A_PCT75": 120_000, "A_PCT90": 150_000})


@pytest.mark.parametrize("pay,expected", [(60_000, 10), (75_000, 25), (95_000, 50), (120_000, 75), (150_000, 90)])
def test_published_points_map_exactly(pay, expected):
    pct, _ = percentile_of(pay, ROW)
    assert pct == pytest.approx(expected)


def test_monotonic_between_points():
    pcts = [percentile_of(w, ROW)[0] for w in range(60_000, 150_001, 5_000)]
    assert all(a < b for a, b in zip(pcts, pcts[1:]))


def test_log_interpolation_midpoint():
    # Geometric mean of the 25th and 50th percentile pay sits exactly halfway (37.5th) in log space.
    pct, _ = percentile_of(math.sqrt(75_000 * 95_000), ROW)
    assert pct == pytest.approx(37.5)


def test_outside_published_range_is_not_invented():
    assert percentile_of(50_000, ROW) == (None, "below the 10th percentile")
    assert percentile_of(200_000, ROW) == (None, "above the 90th percentile")


def test_pay_at_inverts_percentile_of():
    for p in (12, 33, 50, 61, 88):
        assert percentile_of(pay_at(p, ROW), ROW)[0] == pytest.approx(p)


def test_aging_factor_scales_pay():
    assert pay_at(50, ROW, factor=1.05) == pytest.approx(95_000 * 1.05)
    assert percentile_of(95_000 * 1.05, ROW, factor=1.05)[0] == pytest.approx(50)


def test_missing_top_percentile_is_handled():
    top_coded = ROW.copy()
    top_coded["A_PCT90"] = float("nan")          # BLS top-codes very high pay as '#'
    assert percentile_of(130_000, top_coded) == (None, "above the 75th percentile")


def test_level_verdict():
    assert level_verdict(20, "", (25, 50)) == "below"
    assert level_verdict(40, "", (25, 50)) == "within"
    assert level_verdict(60, "", (25, 50)) == "above"
    assert level_verdict(None, "below the 10th percentile", (10, 25)) == "below"
    assert level_verdict(40, "", None) is None


def test_formatting():
    assert [ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21, 22, 48)] == \
        ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "48th"]
    assert short("San Diego-Chula Vista-Carlsbad, CA") == "San Diego, CA"
    assert short("Philadelphia-Camden-Wilmington, PA-NJ-DE-MD") == "Philadelphia, PA"
    assert md_money(106_485) == "\\$106,485"


# ---------- pay bands, titles, industry ----------
from pay_math import TITLE_ROLES, band_coverage, industry_note  # noqa: E402


def test_band_coverage_inside_range():
    b = band_coverage(75_000, 120_000, ROW)
    assert b["lo_pct"] == pytest.approx(25) and b["hi_pct"] == pytest.approx(75)
    assert b["lo_label"] == "25th" and b["hi_label"] == "75th" and b["reach_txt"] == "about 75%"


def test_band_coverage_swapped_and_outside():
    b = band_coverage(200_000, 50_000, ROW)          # order doesn't matter
    assert b["lo_label"] == "below 10th" and b["hi_label"] == "above 90th" and b["reach_txt"] == "over 90%"
    assert band_coverage(40_000, 55_000, ROW)["reach_txt"] == "under 10%"


def test_titles_map_to_known_occupations():
    known = {"Aerospace engineers", "Mechanical engineers", "Mechanical drafters", "Engineers, all other",
             "Industrial engineers", "Electrical engineers", "Electronics engineers", "Civil engineers",
             "Civil engineering technologists & technicians", "Environmental engineers",
             "Architectural & civil drafters", "Architectural & engineering managers"}
    for a, b in TITLE_ROLES.values():
        assert a in known and (b is None or b in known)


def test_industry_note():
    assert industry_note(1.12) == "pays 12% more than the all-industry median"
    assert industry_note(0.92) == "pays 8% less than the all-industry median"
    assert industry_note(1.01) == "pays about the same as the all-industry median"


def test_band_span_wording():
    assert band_coverage(50_000, 120_000, ROW)["span"] == "runs from below the 10th to the 75th percentile"
    assert band_coverage(75_000, 95_000, ROW)["span"] == "runs from the 25th to the 50th percentile"
    assert band_coverage(40_000, 55_000, ROW)["span"] == "sits entirely below the 10th percentile"


# ---------- search difficulty and comp note ----------
from pay_math import comp_note, search_difficulty  # noqa: E402


def test_difficulty_extremes():
    hard = search_difficulty(600, None, "below the 10th percentile", "High")
    assert hard["score"] == 7 and hard["label"] == "Hard"
    easy = search_difficulty(20_000, 70, "at the 70th percentile", "Low")
    assert easy["score"] == 0 and easy["label"] == "Easier"


def test_difficulty_middle_and_missing():
    d = search_difficulty(3_000, 35, "at the 35th percentile", None)
    assert d["score"] == 3 and d["label"] == "Moderate"
    big_pool_low_pay = search_difficulty(20_000, 20, "at the 20th percentile", "Low")
    assert big_pool_low_pay["label"] == "Moderate"   # low pay alone still makes a search harder
    assert "not rated" in d["reasons"][2][1]


def test_comp_note_contents():
    cov = band_coverage(75_000, 120_000, ROW)
    note = comp_note(title="Test engineer", role="Mechanical engineers", place="Phoenix, AZ",
                     pay_txt="$75,000–$120,000", is_band=True, cov=cov, median=95_000,
                     to_median=None, difficulty=search_difficulty(3_000, 75, "", "Above average"),
                     year=2025, link="https://example.com/x")
    assert "Market check: Test engineer, Phoenix, AZ" in note
    assert "runs from the 25th to the 75th percentile for mechanical engineers locally" in note
    assert "Indicative search difficulty (rule of thumb): Moderate (mid-sized talent pool of about 3,000; above average engineering market pressure)" in note
    assert note.endswith("Full check: https://example.com/x") and "\\$" not in note


# ---------- competitor pay ----------
from pay_math import competitor_view  # noqa: E402


def test_competitor_view_and_note():
    emp = pd.DataFrame({"EMPLOYER": ["A Co", "B Co", "C Co", "D Co"], "FILINGS": [5, 40, 12, 3],
                        "WAGE_MEDIAN": [100_000, 130_000, 120_000, 90_000]})
    v = competitor_view(emp, ROW, 95_000)
    assert v["names"][0] == "B Co ($130,000 median)" and v["filings"] == 60 and v["employers"] == 4
    assert v["share_above"] == pytest.approx(50)
    v.update({"scope": "locally", "period": "FY2026", "top": 95_000})
    note = comp_note(title="", role="Mechanical engineers", place="Austin, TX", pay_txt="$95,000",
                     is_band=False, cov=band_coverage(95_000, 95_000, ROW), median=95_000, competitors=v)
    assert "include B Co ($130,000 median), C Co ($120,000 median), A Co ($100,000 median); " \
           "about 50% of filings commit more than $95,000." in note


# ---------- calculators, requisition check, sourcing ----------
from pay_math import annualize, hourly_equivalent, requisition_flags, sourcing_strategy, switching_target  # noqa: E402


def test_calculators():
    assert switching_target(125_000, 10) == pytest.approx(137_500)
    assert annualize(60, 40, 52) == 124_800 and annualize(60, 40, 48) == 115_200
    assert hourly_equivalent(124_800) == pytest.approx(60)


def base_req(**kw):
    args = dict(pay_pct=60, pay_phrase="at the 60th percentile", pay_label="Pay", pool=5_000, years=3,
                work="Hybrid", relocation="Offered", citizenship="Not required", export_control="Does not apply",
                clearance="None", license_req="Not required", must_haves=1)
    args.update(kw)
    return requisition_flags(**args)


def test_requisition_clean_case_has_no_flags():
    assert base_req() == []


def test_requisition_tolerance_near_median():
    assert base_req(pay_pct=48, pay_phrase="at the 48th percentile") == []          # near median: no flag
    assert base_req(pay_pct=35, pay_phrase="")[0]["level"] == "Potential constraint"
    assert base_req(pay_pct=41, pay_phrase="") == []                                  # inside near-market range
    assert base_req(pay_pct=15, pay_phrase="")[0]["level"] == "Significant constraint"


def test_requisition_flags_order_and_fields():
    f = base_req(pay_pct=15, pay_phrase="at the 15th percentile", years=10, work="On-site",
                 relocation="Not offered", pool=600, clearance="Active clearance required", must_haves=6,
                 citizenship="Required", export_control="Applies")
    order = {"Significant constraint": 0, "Potential constraint": 1, "Insufficient information": 2}
    levels = [x["level"] for x in f]
    assert levels == sorted(levels, key=order.get)
    issues = " | ".join(x["issue"] for x in f)
    for bit in ("below the 25th percentile", "10+ years", "small local talent pool", "active security clearance",
                "6 must-have", "citizenship", "Export controls"):
        assert bit in issues
    assert all(set(x) == {"level", "issue", "why", "evidence", "assumption", "action"} for x in f)


def test_requisition_unspecified_is_its_own_flag():
    f = base_req(work="Not specified", relocation="Not specified")
    assert f[-1]["level"] == "Insufficient information" and "work arrangement" in f[-1]["issue"]


def test_civil_license_cites_pe_evidence():
    f = base_req(license_req="Required", occupation="Civil engineers")
    assert "10,900" in f[0]["evidence"]


def test_positioning_tolerance_and_custom_cuts():
    from pay_math import positioning
    assert positioning(48, "") == positioning(52, "") == positioning(41, "") == "Near market"
    assert positioning(None, "below the 10th percentile") == "Substantial compensation concern"
    assert positioning(30, "") == "Potential compensation constraint" and positioning(70, "") == "Above market"
    assert positioning(85, "") == "Strong relative positioning"
    assert positioning(30, "", cuts=(20, 30, 60, 80)) == "Near market"   # configurable


def test_custom_cuts_change_requisition_flags():
    assert base_req(pay_pct=35, pay_phrase="", cuts=(20, 30, 60, 80)) == []


def test_relocation_equivalent():
    from pay_math import relocation_equivalent
    dest = ROW * 1.2
    v, how = relocation_equivalent(95_000, ROW, dest)
    assert v == pytest.approx(114_000) and "50th" in how


def test_sourcing_strategy():
    assert sourcing_strategy(60, "", 1.5, 800) == "Primary"
    assert sourcing_strategy(60, "", 0.8, 800) == "Secondary"
    assert sourcing_strategy(30, "", 2.0, 3_000) == "Needs a strong pitch"
    assert sourcing_strategy(30, "", 0.5, 600) == "Low priority"
    assert sourcing_strategy(None, "above the 90th percentile", None, 6_000) == "Primary"


# ---------- offer package, contract margin, Boolean ----------
from pay_math import TITLE_SYNONYMS, boolean_strings, contract_margin, offer_package  # noqa: E402


def test_offer_package():
    p = offer_package(120_000, bonus_pct=10, signing=5_000, relocation=10_000)
    assert p["recurring"] == pytest.approx(132_000) and p["first_year"] == pytest.approx(147_000)


def test_contract_margin():
    m = contract_margin(bill_rate=100, pay_rate=65, burden_pct=20)
    assert m["cost"] == pytest.approx(78) and m["margin"] == pytest.approx(22)
    assert m["margin_pct"] == pytest.approx(22) and m["markup_pct"] == pytest.approx(53.846, rel=1e-3)


def test_boolean_strings():
    b = boolean_strings(["design engineer", "aerospace engineer", "design engineer"], ["Creo", "GD&T"],
                        industries=["aerospace", "defense"])
    assert b["broad"] == '("design engineer" OR "aerospace engineer") AND (Creo OR GD&T)'
    assert b["narrow"] == '("design engineer" OR "aerospace engineer") AND Creo AND GD&T AND (aerospace OR defense)'
    assert boolean_strings(["engineer"], [])["narrow"] == "(engineer)"


def test_every_occupation_has_synonyms():
    import pandas as pd_
    occs = set(pd_.read_csv(__import__("pathlib").Path(__file__).parent / "oews_engineering_pay.csv")["OCCUPATION"])
    assert occs <= set(TITLE_SYNONYMS)


# ---------- geography ----------
from pay_math import miles_between, price_equivalent  # noqa: E402


def test_miles_between():
    assert miles_between(34.05, -118.24, 34.05, -118.24) == pytest.approx(0)
    assert miles_between(34.05, -118.24, 40.71, -74.01) == pytest.approx(2445, rel=0.01)   # LA to NYC


def test_price_equivalent():
    assert price_equivalent(100_000, 90, 115) == pytest.approx(127_777.78, rel=1e-6)


def test_prepare_geo_parsers(tmp_path):
    """Sample files in the Census Gazetteer and BEA MARPP layouts parse to the expected columns."""
    import zipfile
    import prepare_geo
    gz = tmp_path / "g.zip"
    with zipfile.ZipFile(gz, "w") as z:
        z.writestr("2023_Gaz_cbsa_national.txt",
                   "CSAFP\tCBSAFP\tGEOID\tNAME\tCBSA_TYPE\tALAND\tAWATER\tALAND_SQMI\tAWATER_SQMI\tINTPTLAT\tINTPTLONG      \n"
                   "348\t31080\t31080\tLos Angeles-Long Beach-Anaheim, CA Metro Area\t1\t1\t1\t1\t1\t34.196398\t-118.261862     \n")
    g = prepare_geo.read_gazetteer(gz)
    assert g.iloc[0].to_dict() == {"AREA": "31080", "LAT": 34.196398, "LON": -118.261862}
    rz = tmp_path / "r.zip"
    with zipfile.ZipFile(rz, "w") as z:
        z.writestr("MARPP_MSA_2008_2024.csv",
                   'GeoFIPS,GeoName,Region,TableName,LineCode,IndustryClassification,Description,Unit,2023,2024\n'
                   '" 00000",United States,,MARPP,3,...,RPPs: All items,Percent,100.0,100.0\n'
                   '" 31080","Los Angeles-Long Beach-Anaheim, CA (Metropolitan Statistical Area)",,MARPP,3,...,'
                   'RPPs: All items,Percent,117.1,117.6\n'
                   '" 31080","Los Angeles-Long Beach-Anaheim, CA (Metropolitan Statistical Area)",,MARPP,4,...,'
                   'RPPs: Goods,Percent,104.0,104.2\n')
    r, yr = prepare_geo.read_rpp(rz)
    assert yr == "2024" and r.to_dict("records") == [{"AREA": "31080", "RPP": 117.6}]


def test_competitor_share_does_not_invent_outside_quantiles():
    emp = pd.DataFrame({"EMPLOYER": ["A"], "FILINGS": [5], "WAGE_MEDIAN": [95000]})
    assert competitor_view(emp, ROW, 10_000)["share_above"] is None
    assert competitor_view(emp, ROW, 500_000)["share_above"] is None


def test_pay_options_and_reach():
    from pay_math import pay_options, reach_text
    r = pd.Series({"A_PCT10": 88_000, "A_PCT25": 110_000, "A_MEDIAN": 150_000, "A_PCT75": 168_000, "A_PCT90": 198_000})
    opts = pay_options(r, 1.0, 110_000, 140_000, stretch=None)
    assert [o["option"] for o in opts] == ["Current range", "Ceiling at market median", "Ceiling at 75th percentile"]
    assert opts[1]["hi"] == 150_000 and opts[2]["hi"] == 168_000
    assert "intermediate" in opts[0]["reach"] and "lower half of typical senior" in opts[1]["reach"]
    assert "most typical senior" in reach_text(70) and "lead" in reach_text(75) and "lower half" in reach_text(49.6)
    opts = pay_options(r, 1.0, 110_000, 140_000, stretch=170_000, rec=(130_000, 150_000))
    names = [o["option"] for o in opts]
    assert names[:3] == ["Current range", "Recommended range", "Approved exception"]   # sorted by ceiling
    assert "Ceiling at 75th percentile" not in names            # the exception already sits there
    assert reach_text(None, "above the 90th percentile").startswith("Sits above")
    assert pay_options(r, 1.0, 200_000, 210_000)[1:] == []       # already above median and 75th
    assert len(pay_options(r, 1.0, 110_000, 148_000)) == 2         # median within 2% of the ceiling: not repeated
