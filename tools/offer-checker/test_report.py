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


BRIEF = dict(
    title="Senior Mechanical Engineer", subtitle="Pittsburgh, PA | Benchmark: mechanical engineers | December 23, 2026",
    bottom_line="The proposed range of $100,000-$115,000 runs from the 43rd to the 59th percentile – “quotes”.",
    kpis=[("Proposed base", "$100–115k", "Annual salary"), ("Market median today", "$106k", "BLS published $98k"),
          ("Your ceiling reaches", "59th", "Percentile of local pay"), ("People in this role", "3,470", "In the area")],
    chart=dict(points=[("10th", 71_000), ("25th", 86_000), ("Median", 106_000), ("75th", 133_000), ("90th", 154_000)],
               band_lo=100_000, band_hi=115_000, is_band=True, expected=None, level_range=(106_000, 133_000)),
    options=[["Current range", "$100,000-$115,000", "59th percentile", "Reaches the lower half of typical senior pay"],
             ["Ceiling at 75th percentile", "$100,000-$133,000", "75th percentile", "Covers senior pay and reaches lead candidates"]],
    competitors={"note": "Visa wage filings.", "rows": [["Eaton Corporation", "1", "$144,000", "Mechanical Engineering Specialist"]]},
    supply="About 3,470 people work as mechanical engineers in the Pittsburgh, PA area.",
    selling=["Up to 7% 401(k) match"], tradeoffs=["BS in mechanical engineering required"],
    decisions=["Approve the pay ceiling."], percentiles=[["Median", "$105,700", "$98,050"]],
    about="Pay data: BLS OEWS May 2025.", contact="Name",
    summary=["Senior Mechanical Engineer", "Pittsburgh, PA", "$100k-$115k", "$106k", "59th"], key="x")


def test_client_brief_and_combined_report():
    from report import build_client_brief, build_client_report
    assert build_client_brief(BRIEF)[:5] == b"%PDF-"
    sparse = dict(BRIEF, competitors=None, selling=[], tradeoffs=[], decisions=[], percentiles=[],
                  chart=dict(BRIEF["chart"], is_band=False, band_lo=110_000, band_hi=110_000, level_range=None))
    assert build_client_brief(sparse)[:5] == b"%PDF-"
    pdf = build_client_report([BRIEF, dict(sparse, title="Applications Engineer II")], prepared_for="Example Co",
                              contact="Name")
    assert pdf[:5] == b"%PDF-" and len(pdf) > 5_000
