"""
End-to-end regression tests: run the Streamlit app headlessly for real-world setups and edge cases.
Run from the repo root:  pytest tools/offer-checker   (needs streamlit; skipped otherwise)
"""

import io
import zipfile
from pathlib import Path

import pandas as pd
import pytest

st_testing = pytest.importorskip("streamlit.testing.v1")
APP = str(Path(__file__).parent / "app.py")
HERE = Path(__file__).parent
NUSPACE = {"title": "Design / responsible engineer (aerospace & defense)",
           "metro": "Los Angeles-Long Beach-Anaheim, CA", "mode": "band", "salary": "105000",
           "salary_max": "140000", "level": "Intermediate (3–5 years)"}


def run(params=None, setup=None):
    at = st_testing.AppTest.from_file(APP, default_timeout=120)
    for k, v in (params or {}).items():
        at.query_params[k] = v
    at.run()
    if setup:
        setup(at)
        at.run()
    assert not at.exception, [e.value for e in at.exception]
    return at


def select(at, label, value):
    next(s for s in at.selectbox if s.label == label).select(value)


def text(at):
    return "\n".join(m.value for m in at.markdown) + "\n".join(c.value for c in at.caption)


def test_nuspace_regression_case():
    at = run(NUSPACE)
    occ = next(s for s in at.selectbox if s.label == "BLS occupation").value
    assert occ == "Aerospace engineers"
    cmp_ = next(s for s in at.selectbox if s.label == "Compare with a second occupation").value
    assert cmp_ == "Mechanical engineers"
    t = text(at)
    assert "band midpoint" in t and "illustrative" in t          # no expected salary: midpoint, labeled
    assert "Mechanical engineers" in t or "mechanical engineers" in t


def test_nuspace_values_match_published_bls():
    d = pd.read_csv(HERE / "oews_engineering_pay.csv", dtype={"AREA": str})
    r = d[(d["AREA_TITLE"] == "Los Angeles-Long Beach-Anaheim, CA") & (d["OCCUPATION"] == "Aerospace engineers")]
    assert r["AREA"].iat[0] == "31080"      # Los Angeles-Long Beach-Anaheim CBSA (includes Long Beach)
    raw = HERE.parent.parent / "data" / "raw" / "oesm25ma.zip"
    if not raw.exists():
        pytest.skip("raw BLS file not downloaded")
    with zipfile.ZipFile(raw) as z:
        name = next(n for n in z.namelist() if "MSA_M" in n)
        b = pd.read_excel(io.BytesIO(z.read(name)), dtype=str)
    b.columns = [c.upper() for c in b.columns]
    br = b[(b["AREA"] == "31080") & (b["OCC_CODE"] == "17-2011")].iloc[0]
    for c in ("TOT_EMP", "A_MEDIAN", "A_PCT10", "A_PCT90"):
        assert float(r[c].iat[0]) == float(br[c].replace(",", ""))


def test_expected_salary_used_and_validated():
    at = run({**NUSPACE, "exp": "160000"})
    assert any("outside the band" in w.value for w in at.sidebar.warning)
    assert "expected hiring salary of \\$160,000" in text(at)


def test_near_median_not_flagged_as_constraint():
    d = pd.read_csv(HERE / "oews_engineering_pay.csv", dtype={"AREA": str})
    med = d[(d["AREA_TITLE"] == "United States") & (d["OCCUPATION"] == "Mechanical engineers")]["A_MEDIAN"].iat[0]

    def req(at):
        select(at, "Work arrangement", "Hybrid")
    at = run({"role": "Mechanical engineers", "salary": str(int(med * 1.03)), "growth": "0"}, req)
    assert "Near market" in text(at) and "Significant constraint" not in text(at)


def test_broad_band_with_low_expected_target():
    at = run({"role": "Civil engineers", "metro": "Phoenix-Mesa-Chandler, AZ", "mode": "band", "salary": "100000",
              "salary_max": "150000", "exp": "105000"})
    assert "expected hiring salary of \\$105,000" in text(at)


def test_onsite_without_relocation_keeps_sourcing_local():
    def req(at):
        select(at, "Work arrangement", "On-site")
        select(at, "Relocation assistance", "Not offered")
    at = run({"role": "Civil engineers", "metro": "Albuquerque, NM", "salary": "95000", "view": "briefing"}, req)
    assert "sourcing is local" in text(at)


def test_remote_role_and_sourcing_modes():
    def req(at):
        select(at, "Work arrangement", "Remote")
    at = run({"role": "Electrical engineers", "metro": "Denver-Aurora-Centennial, CO", "salary": "120000"}, req)
    for mode in ("National relocation", "Remote hiring"):
        next(r for r in at.radio if r.label == "Sourcing mode").set_value(mode)
        at.run()
        assert not at.exception
        assert any("Priority" in df.value.columns for df in at.dataframe)


def test_small_specialized_occupation_and_dominant_filer_warnings():
    at = run({"role": "Aerospace engineers", "metro": "Los Angeles-Long Beach-Anaheim, CA", "salary": "140000"})
    w = " ".join(x.value for x in at.warning)
    assert "Only" in w and "accounts for" in w
    run({"role": "Civil engineering technologists & technicians", "salary": "60000"})


def test_extreme_and_swapped_inputs():
    run({"role": "Mechanical engineers", "salary": "600000"})
    at = run({"role": "Mechanical engineers", "mode": "band", "salary": "150000", "salary_max": "90000"})
    assert any("swapped" in w.value for w in at.sidebar.warning)


def test_scenarios_save_compare_and_sensitivity():
    at = run(NUSPACE)
    next(b for b in at.button if b.label == "Save as baseline").click()
    at.run()
    at.query_params["exp"] = "130000"
    next(b for b in at.button if b.label == "Save as alternative").click()
    at.run()
    assert not at.exception and len(at.session_state["scenarios"]) == 2
    assert any("Change vs baseline: percentile" in df.value.index for df in at.dataframe if hasattr(df.value, "index"))
    assert any("Gap to median" in df.value.columns for df in at.dataframe)


def test_briefing_and_share_link_have_no_requisition_details():
    def req(at):
        select(at, "Security clearance", "Active clearance required")
    at = run({**NUSPACE, "view": "briefing"}, req)
    link = next(c.value for c in at.caption if "Shareable link" in c.value) if any(
        "Shareable link" in c.value for c in at.caption) else str(dict(at.query_params))
    assert "clear" not in link.lower()


def test_eci_proxy_and_invalid_growth_link():
    at = run({"role": "Civil engineers", "salary": "105000", "aging": "eci"})
    assert "BLS ECI proxy (September 2026, 3.1%" in text(at)
    assert "aging" in at.query_params
    at = run({"growth": "invalid"})
    assert "manual annual assumption (3.5%)" in text(at)


def test_employer_summary_filter_is_literal_and_explicit():
    at = run({"role": "Civil engineers", "salary": "105000"})
    next(x for x in at.text_input if x.label == "Filter by typical job title").set_value("[")
    at.run()
    assert not at.exception
    assert "0 matching employers" in text(at)
    assert "Exact matching-filing counts" in text(at)


def test_national_relocation_exploration_and_metro_comparison():
    at = run({"role": "Civil engineers"})
    next(r for r in at.radio if r.label == "Sourcing mode").set_value("National relocation")
    at.run()
    assert not at.exception
    assert any("national market exploration" in item.value for item in at.info)
    picker = next(x for x in at.multiselect if x.label == "Select metros")
    selected = picker.options[:3]
    picker.set_value(selected)
    at.run()
    assert not at.exception
    assert any("Metro" in tbl.value.columns and len(tbl.value) == 3 for tbl in at.dataframe)


def test_duplicate_search_and_employment_type():
    at = run({"role": "Civil engineers"})
    select(at, "Employment type", "Contract")
    at.run()
    next(b for b in at.button if b.label == "Duplicate this search").click()
    at.run()
    assert not at.exception
    assert at.session_state["saved_searches"][0]["requisition"]["req_type"] == "Contract"
    select(at, "Employment type", "Direct hire")
    at.run()
    assert at.session_state["saved_searches"][0]["requisition"]["req_type"] == "Contract"


def test_custom_cutoffs_share_and_out_of_range_url():
    at = run({"role": "Civil engineers", "salary": "999999999", "cuts": "20,35,65,85"})
    assert next(n.value for n in at.number_input if n.label == "Base salary offered ($ per year)") == 600000
    assert at.session_state["cut1"] == 20
    assert at.query_params["cuts"] == "20,35,65,85"


def test_client_report_brief_details_stay_private():
    at = st_testing.AppTest.from_file(APP, default_timeout=120)
    for k_, v_ in {"title": "Mechanical design engineer", "metro": "Pittsburgh, PA", "mode": "band",
                   "salary": "100000", "salary_max": "115000", "level": "Senior (6–10 years, often PE)"}.items():
        at.query_params[k_] = v_
    for k_, v_ in {"req_rtitle": "Senior Mechanical Engineer", "req_bon_lo": 10.0, "req_bon_hi": 12.0,
                   "req_stretch": 125000, "req_sell": "7% 401(k) match", "req_tradeoffs": "BSME required",
                   "req_decisions": "Confirm related degrees"}.items():
        at.session_state[k_] = v_
    at.run()
    assert not at.exception
    at.session_state["pack_client"] = "Example Co"
    next(b for b in at.button if b.label == "Add this role to a combined client report").click()
    at.run()
    assert not at.exception
    b = at.session_state["client_pack"][0]
    assert b["title"] == "Senior Mechanical Engineer" and "Prepared for Example Co" in b["subtitle"]
    assert "target total cash" in b["bottom_line"] and "senior-level role" in b["bottom_line"]
    assert any(o[0] == "Approved exception" for o in b["options"])
    assert b["decisions"][0].startswith("Approve the pay ceiling") and "Confirm related degrees" in b["decisions"]
    assert b["selling"][0].startswith("Target bonus") and "7% 401(k) match" in b["selling"]
    link = str(dict(at.query_params))
    assert "Example Co" not in link and "Senior Mechanical" not in link and "401" not in link
