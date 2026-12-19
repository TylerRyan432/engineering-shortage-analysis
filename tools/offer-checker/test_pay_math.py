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
