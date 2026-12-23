"""Tests for the PDF report.  Run from the repo root:  pytest tools/offer-checker"""

from report import build_pdf, clean

CTX = dict(
    title="Design / responsible engineer (aerospace & defense)",
    subtitle="Los Angeles, CA · BLS occupation: aerospace engineers",
    kpis=[("Proposed compensation", "$105–140k", "Pay band"), ("Expected hiring salary", "$125k", "17th percentile"),
          ("Market median", "$172k", "BLS published $163k (May 2025)"), ("Employed in role", "5,200", "In metro")],
    points=[("10th", 114_000), ("25th", 138_000), ("Median", 172_000), ("75th", 193_000), ("90th", 240_000)],
    band_lo=105_000, band_hi=140_000, is_band=True, expected=125_000, level_range=(172_000, 193_000),
    findings=["The band runs from below the 10th to the 27th percentile × test – “quotes”."],
    flags=[("Significant constraint", "Pay sits in the bottom quarter", "Raise the ceiling.")],
    actions=["Confirm flexibility above the band."],
    sourcing={"note": "Relocation offered.", "rows": [["Huntsville, AL", "Primary", "4,880", "51st", "$138,400"]]},
    employers="4 employers filed 8 H-1B wage filings.",
    sources=["BLS OEWS, May 2025"], qualifications=["Not a prediction of time to fill."],
    link="https://engineering-offer-checker.streamlit.app/?role=x",
)


def test_pdf_builds_and_is_a_pdf():
    pdf = build_pdf(CTX)
    assert pdf[:5] == b"%PDF-" and len(pdf) > 2_000


def test_pdf_handles_single_salary_and_no_optional_sections():
    ctx = dict(CTX, is_band=False, band_lo=125_000, band_hi=125_000, expected=None, level_range=None,
               flags=[], sourcing=None, employers=None)
    assert build_pdf(ctx)[:5] == b"%PDF-"


def test_clean_maps_unicode_and_markdown():
    assert clean("**\\$105–140k** × “a”") == '$105-140k x "a"'


def test_printable_report_is_self_contained_and_escapes_input():
    from html_report import build_html
    html = build_html(dict(CTX, contact="<script>alert(1)</script>", detailed=True)).decode()
    assert html.startswith("<!doctype html>")
    assert "@media print" in html
    assert "&lt;script&gt;" in html
    assert "<script>" not in html
    assert "$172,000" in html
    assert "Recommended actions" in html


def test_client_report_combines_roles():
    from report import build_client_report
    roles = [{"ctx": CTX, "summary": ["Role A", "Los Angeles, CA", "$105k-$140k", "$172k", "<10th-27th",
                                      "Substantial compensation concern"], "headline": "Role A: concern."},
             {"ctx": dict(CTX, title="Role B", flags=[]), "summary": ["Role B", "Remote, U.S.", "$80k-$110k", "$108k",
                                                                      "22nd-52nd", "Potential compensation constraint"]}]
    pdf = build_client_report(roles, prepared_for="Example Co", contact="Name", include_links=True)
    assert pdf[:5] == b"%PDF-" and len(pdf) > 3_000
    assert build_client_report(roles[:1])[:5] == b"%PDF-"
