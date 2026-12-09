import json
import tracemalloc
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import (
    ExportSchemaError,
    iter_ndjson_report,
    iter_validated_tasks_from_lines,
    process_task_export_file,
    process_task_export_stream,
)
from app.config import get_service_key
from app.main import app


SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"


def test_processes_valid_sample_csv_and_ndjson_with_identical_metrics(tmp_path: Path):
    as_of = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc)

    csv_report_out = tmp_path / "out.csv"
    ndjson_report_out = tmp_path / "out.ndjson"
    summary_out = tmp_path / "summary.json"

    csv_report = process_task_export_file(
        SAMPLES_DIR / "sample_export.csv",
        organization_id="org-demo-1",
        as_of=as_of,
        csv_report_path=csv_report_out,
        ndjson_report_path=ndjson_report_out,
        summary_report_path=summary_out,
    )
    ndjson_report = process_task_export_file(
        SAMPLES_DIR / "sample_export.ndjson",
        organization_id="org-demo-1",
        as_of=as_of,
    )

    assert csv_report.summary == ndjson_report.summary
    assert csv_report.overdueWork == ndjson_report.overdueWork
    assert csv_report.assigneeProductivity == ndjson_report.assigneeProductivity
    assert csv_report.openTasks == 3
    assert csv_report.completedTasks == 2
    assert csv_report.cycleTimeSamples == 2
    assert csv_report.summary.completionRate == 40.0
    assert csv_report.summary.avgCycleTimeHours == 18.0
    assert csv_report.summary.healthStatus == "critical"
    assert csv_report.validation.totalRows == 5
    assert csv_report.validation.validRows == 5
    assert csv_report.validation.rejectedRows == 0
    assert csv_report.overdueWork.overdueByPriority == {
        "low": 0,
        "medium": 1,
        "high": 0,
        "urgent": 1,
    }
    assert csv_report.overdueWork.openOverdueRate == 66.67
    assert csv_report.overdueWork.unassignedCount == 1
    assert csv_report.overdueWork.unassignedOverdueCount == 1

    # Generated reports match expected outputs
    assert json.loads(summary_out.read_text(encoding="utf-8")) == json.loads(
        (SAMPLES_DIR / "sample_report.json").read_text(encoding="utf-8")
    )
    assert len(csv_report_out.read_text(encoding="utf-8").strip().splitlines()) == 6
    ndjson_lines = ndjson_report_out.read_text(encoding="utf-8").strip().splitlines()
    assert len(ndjson_lines) == 5
    assert json.loads(ndjson_lines[1])["overdue"] is True


def test_handles_empty_inputs_and_missing_cycle_time_without_fabricating_metrics(tmp_path: Path):
    empty_csv = tmp_path / "empty.csv"
    empty_csv.write_text("", encoding="utf-8")
    empty_csv_res = process_task_export_file(empty_csv, organization_id="org-empty")
    assert empty_csv_res.summary.totalTasks == 0
    assert empty_csv_res.summary.completionRate == 0.0
    assert empty_csv_res.summary.avgCycleTimeHours is None
    assert empty_csv_res.summary.healthStatus == "healthy"
    assert empty_csv_res.validation.totalRows == 0

    header_only_csv = tmp_path / "header_only.csv"
    header_only_csv.write_text("id,title,status,priority\n\n", encoding="utf-8")
    header_only_res = process_task_export_file(header_only_csv, organization_id="org-empty")
    assert header_only_res.summary.totalTasks == 0
    assert header_only_res.validation.totalRows == 0

    empty_ndjson = tmp_path / "empty.ndjson"
    empty_ndjson.write_text("\n   \n", encoding="utf-8")
    empty_ndjson_res = process_task_export_file(empty_ndjson, organization_id="org-empty")
    assert empty_ndjson_res.summary.totalTasks == 0

    # Done task without completedAt must keep avgCycleTimeHours=None (never fabricated)
    no_cycle_report = process_task_export_stream(
        [
            '{"id":"t-1","title":"No completedAt","status":"done","createdAt":"2026-12-01T00:00:00Z"}\n',
        ],
        organization_id="org-no-cycle",
        export_format="ndjson",
    )
    assert no_cycle_report.completedTasks == 1
    assert no_cycle_report.cycleTimeSamples == 0
    assert no_cycle_report.summary.avgCycleTimeHours is None


def test_rejects_malformed_csv_and_ndjson_rows_without_counting_as_valid():
    csv_lines = [
        "\ufeffid,title,status,priority,assignedTo,dueDate\n",
        "t-1,Valid task,todo,high,u1,2026-12-10T00:00:00Z\n",
        't-2,"Quoted\nmultiline title",done,medium,u1,\n',
        "t-bad-status,Wrong status,archived,medium,u1,\n",
        "t-bad-prio,Wrong priority,todo,critical,u1,\n",
        "   ,Blank id,todo,low,u1,\n",
        "t-bad-cols,Too,many,columns,here,extra,cell\n",
        "t-bad-date,Invalid ISO,todo,low,u1,not-a-date\n",
    ]

    csv_report = process_task_export_stream(
        csv_lines,
        organization_id="org-mixed-csv",
        export_format="csv",
        as_of=datetime(2026, 12, 5, tzinfo=timezone.utc),
    )
    assert csv_report.validation.totalRows == 7
    assert csv_report.validation.validRows == 2
    assert csv_report.validation.rejectedRows == 5
    assert csv_report.summary.totalTasks == 2
    assert len(csv_report.validation.errorSamples) == 5

    ndjson_lines = [
        '{"id":"n-1","title":"Valid JSON line","status":"done"}\n',
        "{not valid json}\n",
        "[1, 2, 3]\n",
        '{"id":"n-missing-title","status":"todo"}\n',
        '{"id":"n-bad-title","title":"   ","status":"todo"}\n',
    ]
    ndjson_report = process_task_export_stream(
        ndjson_lines,
        organization_id="org-mixed-ndjson",
        export_format="ndjson",
    )
    assert ndjson_report.validation.totalRows == 5
    assert ndjson_report.validation.validRows == 1
    assert ndjson_report.validation.rejectedRows == 4
    assert ndjson_report.summary.totalTasks == 1
    assert ndjson_report.summary.byPriority["medium"] == 1


def test_raises_schema_error_when_csv_headers_miss_required_fields():
    with pytest.raises(ExportSchemaError, match="status"):
        process_task_export_stream(
            ["id,title,priority\n", "t-1,Missing status column,high\n"],
            organization_id="org-bad-header",
            export_format="csv",
        )


def test_streams_large_csv_and_ndjson_files_with_bounded_memory(tmp_path: Path):
    total_rows = 20_000
    large_csv = tmp_path / "large.csv"
    large_ndjson = tmp_path / "large.ndjson"
    out_csv = tmp_path / "out_large.csv"
    out_ndjson = tmp_path / "out_large.ndjson"

    with large_csv.open("w", encoding="utf-8", newline="") as f:
        f.write("id,title,status,priority,assignedTo,dueDate\n")
        for i in range(total_rows):
            status = "done" if i % 4 == 0 else "in_progress"
            assignee = "" if i % 5 == 0 else f"user-{i % 8}"
            f.write(f"task-{i},Large Task {i},{status},high,{assignee},2026-12-01T00:00:00Z\n")

    # Also test iter_validated_tasks_from_lines + iter_ndjson_report composition lazily
    with large_csv.open("r", encoding="utf-8") as src, large_ndjson.open(
        "w", encoding="utf-8", newline="\n"
    ) as dst:
        tasks = iter_validated_tasks_from_lines(src, export_format="csv")
        for line in iter_ndjson_report(tasks, as_of=datetime(2026, 12, 5, tzinfo=timezone.utc)):
            dst.write(line)

    tracemalloc.start()
    try:
        report = process_task_export_file(
            large_ndjson,
            organization_id="org-large",
            as_of=datetime(2026, 12, 5, tzinfo=timezone.utc),
            csv_report_path=out_csv,
            ndjson_report_path=out_ndjson,
        )
        _, peak_bytes = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()

    assert report.validation.totalRows == total_rows
    assert report.validation.validRows == total_rows
    assert report.validation.rejectedRows == 0
    assert report.summary.totalTasks == total_rows
    assert report.completedTasks == total_rows // 4
    assert report.overdueWork.overdueCount == total_rows - (total_rows // 4)
    # Peak memory for streaming 20,000 rows should stay small (<< 10 MiB)
    assert peak_bytes < 10 * 1024 * 1024
    assert out_csv.stat().st_size > 0
    assert out_ndjson.stat().st_size > 0


def test_process_export_fastapi_endpoint_streaming_and_auth(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ANALYTICS_SERVICE_KEY", "test-export-key")
    get_service_key.cache_clear()

    with TestClient(app) as client:
        unauth = client.post(
            "/api/v1/analytics/process-export?organizationId=org-1&format=csv",
            content=b"id,title,status\nt-1,Ok,todo\n",
        )
        assert unauth.status_code == 401

        def chunked_ndjson():
            yield b'{"id":"1","title":"Part'
            yield b' one","status":"done","priority":"high"}\n'
            yield b'{"id":"2","title":"Part two","status":"todo","dueDate":"2026-12-01T00:00:00Z"}\n'
            yield b"{invalid-json}\n"

        res = client.post(
            "/api/v1/analytics/process-export?organizationId=org-stream&format=ndjson&asOf=2026-12-05T00:00:00Z",
            headers={"X-Service-Key": "test-export-key"},
            content=chunked_ndjson(),
        )
        assert res.status_code == 200
        body = res.json()
        assert body["summary"]["organizationId"] == "org-stream"
        assert body["validation"]["totalRows"] == 3
        assert body["validation"]["validRows"] == 2
        assert body["validation"]["rejectedRows"] == 1
        assert body["overdueWork"]["overdueCount"] == 1

        bad_header = client.post(
            "/api/v1/analytics/process-export?organizationId=org-1&format=csv",
            headers={"X-Service-Key": "test-export-key"},
            content=b"id,title\nt-1,No status\n",
        )
        assert bad_header.status_code == 422

        bad_utf8 = client.post(
            "/api/v1/analytics/process-export?organizationId=org-1&format=csv",
            headers={"X-Service-Key": "test-export-key"},
            content=b"\xff\xfeinvalid-utf8",
        )
        assert bad_utf8.status_code == 400

    get_service_key.cache_clear()
