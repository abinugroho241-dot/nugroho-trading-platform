import hashlib

import pandas as pd

from fqsrs.diagnostics import audit_ohlc_frame, environment_report, sha256_file


def test_environment_report_has_required_fields():
    report = environment_report()
    assert report["project"] == "FQ-SRS"
    assert report["execution_test"] is True
    assert {"numpy", "pandas", "scipy"} <= set(report["libraries"])


def test_sha256_file(tmp_path):
    target = tmp_path / "sample.txt"
    target.write_text("FQ-SRS", encoding="utf-8")
    assert sha256_file(target) == hashlib.sha256(b"FQ-SRS").hexdigest()


def test_ohlc_audit_reports_duplicates_and_bad_candle():
    frame = pd.DataFrame({
        "timestamp": ["2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z"],
        "open": [10, 12],
        "high": [11, 11],
        "low": [9, 13],
        "close": [10.5, 12.5],
    })
    report = audit_ohlc_frame(frame)
    assert report["valid_schema"] is True
    assert report["duplicate_timestamps"] == 2
    assert report["invalid_ohlc_rows"] == 1


def test_ohlc_audit_detects_missing_columns():
    report = audit_ohlc_frame(pd.DataFrame({"timestamp": []}))
    assert report["valid_schema"] is False
    assert "open" in report["missing_columns"]
