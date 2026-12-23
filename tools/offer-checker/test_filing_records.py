import pandas as pd
import pytest

from filing_records import aggregate_records, exact_share, filter_records


def test_exact_record_filter_and_aggregation():
    rows = pd.DataFrame({
        "EMP_KEY": ["A", "A", "B", "A"], "EMPLOYER_NAME": ["A Inc", "A Inc", "B Inc", "A Inc"],
        "JOB_TITLE": ["Structural Engineer", "Engineer", "Structural Engineer", "Structural Engineer"],
        "PW_WAGE_LEVEL": ["II", "I", "II", "II"], "RECEIVED_DATE": ["2026-01-01", "2026-01-01", "2026-02-01", "2026-03-01"],
        "WAGE": [120000, 80000, 90000, 140000], "STAFFING": [False]*4})
    filtered = filter_records(rows, "structural", ["II"], ("2026-01-01", "2026-03-31"), 2)
    assert len(filtered) == 2
    grouped = aggregate_records(filtered)
    assert grouped["WAGE_MEDIAN"].iat[0] == 130000
    assert exact_share(filtered, 130000) == 50
    empty = filter_records(rows, "[")
    assert aggregate_records(empty).empty
    assert exact_share(empty, 100000) is None
