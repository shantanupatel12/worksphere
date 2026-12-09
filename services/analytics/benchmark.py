import json
import tempfile
import time
import tracemalloc
from datetime import datetime, timezone
from pathlib import Path

from app.export_processor import process_task_export_file
from app.processor import summarize_task_stream
from app.schemas import TaskAnalyticsItem


def iter_synthetic_tasks(count: int):
    statuses = ("todo", "in_progress", "in_review", "done")
    priorities = ("low", "medium", "high", "urgent")
    for idx in range(count):
        yield TaskAnalyticsItem(
            id=f"bench-{idx}",
            title=f"Benchmark task {idx}",
            status=statuses[idx % 4],
            priority=priorities[idx % 4],
            assignedTo=f"user-{idx % 10}",
            dueDate=datetime(2026, 12, 1, tzinfo=timezone.utc),
        )


def _generate_synthetic_csv(path: Path, count: int) -> None:
    statuses = ("todo", "in_progress", "in_review", "done")
    priorities = ("low", "medium", "high", "urgent")
    with path.open("w", encoding="utf-8", newline="") as f:
        f.write("id,title,status,priority,assignedTo,dueDate,createdAt,completedAt\n")
        for idx in range(count):
            status = statuses[idx % 4]
            priority = priorities[idx % 4]
            assignee = "" if idx % 10 == 0 else f"user-{idx % 10}"
            completed = "2026-12-02T10:00:00Z" if status == "done" else ""
            f.write(
                f"bench-{idx},Benchmark task {idx},{status},{priority},{assignee},"
                f"2026-12-01T12:00:00Z,2026-12-01T00:00:00Z,{completed}\n"
            )


def _generate_synthetic_ndjson(path: Path, count: int) -> None:
    statuses = ("todo", "in_progress", "in_review", "done")
    priorities = ("low", "medium", "high", "urgent")
    with path.open("w", encoding="utf-8", newline="\n") as f:
        for idx in range(count):
            status = statuses[idx % 4]
            priority = priorities[idx % 4]
            assignee = None if idx % 10 == 0 else f"user-{idx % 10}"
            completed = "2026-12-02T10:00:00Z" if status == "done" else None
            row = {
                "id": f"bench-{idx}",
                "title": f"Benchmark task {idx}",
                "status": status,
                "priority": priority,
                "assignedTo": assignee,
                "dueDate": "2026-12-01T12:00:00Z",
                "createdAt": "2026-12-01T00:00:00Z",
                "completedAt": completed,
            }
            f.write(json.dumps(row, separators=(",", ":")) + "\n")


def main() -> None:
    base_dir = Path(__file__).parent

    # 1. Existing Assessment 06 sample + 25k in-memory generator check
    sample_path = base_dir / "sample_input.json"
    sample_data = json.loads(sample_path.read_text(encoding="utf-8"))
    sample_items = [TaskAnalyticsItem(**item) for item in sample_data["tasks"]]
    sample_out = summarize_task_stream(
        sample_data["organizationId"],
        sample_items,
        as_of=datetime.fromisoformat(sample_data["asOf"].replace("Z", "+00:00")),
    )
    print("Sample output:", sample_out.model_dump_json(indent=2))

    total = 25_000
    tracemalloc.start()
    start = time.perf_counter()
    result = summarize_task_stream(
        "benchmark-org",
        iter_synthetic_tasks(total),
        as_of=datetime(2026, 12, 5, tzinfo=timezone.utc),
    )
    elapsed_ms = (time.perf_counter() - start) * 1000
    _, gen_peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    print(
        f"[In-memory generator] records={result.totalTasks} elapsed={elapsed_ms:.2f}ms "
        f"peak_memory_kib={gen_peak_bytes / 1024:.2f} overdue={result.overdueCount}"
    )

    # 2. Assessment 05 large file streaming benchmarks (CSV + NDJSON -> CSV/NDJSON/JSON reports)
    export_records = 50_000
    as_of = datetime(2026, 12, 5, tzinfo=timezone.utc)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        csv_in = tmp_path / "synthetic_50k.csv"
        ndjson_in = tmp_path / "synthetic_50k.ndjson"
        _generate_synthetic_csv(csv_in, export_records)
        _generate_synthetic_ndjson(ndjson_in, export_records)

        tracemalloc.start()
        csv_start = time.perf_counter()
        csv_report = process_task_export_file(
            csv_in,
            organization_id="benchmark-csv-org",
            as_of=as_of,
            csv_report_path=tmp_path / "report_from_csv.csv",
            ndjson_report_path=tmp_path / "report_from_csv.ndjson",
            summary_report_path=tmp_path / "summary_from_csv.json",
        )
        csv_elapsed_ms = (time.perf_counter() - csv_start) * 1000
        _, csv_peak_bytes = tracemalloc.get_traced_memory()
        tracemalloc.stop()

        print(
            f"[CSV file stream -> CSV+NDJSON+JSON reports] records={csv_report.validation.validRows} "
            f"input_mib={csv_in.stat().st_size / (1024 * 1024):.2f} "
            f"elapsed={csv_elapsed_ms:.2f}ms peak_memory_kib={csv_peak_bytes / 1024:.2f}"
        )

        tracemalloc.start()
        ndjson_start = time.perf_counter()
        ndjson_report = process_task_export_file(
            ndjson_in,
            organization_id="benchmark-ndjson-org",
            as_of=as_of,
            csv_report_path=tmp_path / "report_from_ndjson.csv",
            ndjson_report_path=tmp_path / "report_from_ndjson.ndjson",
            summary_report_path=tmp_path / "summary_from_ndjson.json",
        )
        ndjson_elapsed_ms = (time.perf_counter() - ndjson_start) * 1000
        _, ndjson_peak_bytes = tracemalloc.get_traced_memory()
        tracemalloc.stop()

        print(
            f"[NDJSON file stream -> CSV+NDJSON+JSON reports] records={ndjson_report.validation.validRows} "
            f"input_mib={ndjson_in.stat().st_size / (1024 * 1024):.2f} "
            f"elapsed={ndjson_elapsed_ms:.2f}ms peak_memory_kib={ndjson_peak_bytes / 1024:.2f}"
        )


if __name__ == "__main__":
    main()
