import json
import time
from datetime import datetime, timezone
from pathlib import Path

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


def main() -> None:
    sample_path = Path(__file__).parent / "sample_input.json"
    sample_data = json.loads(sample_path.read_text(encoding="utf-8"))
    sample_items = [TaskAnalyticsItem(**item) for item in sample_data["tasks"]]
    sample_out = summarize_task_stream(
        sample_data["organizationId"],
        sample_items,
        as_of=datetime.fromisoformat(sample_data["asOf"].replace("Z", "+00:00")),
    )
    print("Sample output:", sample_out.model_dump_json(indent=2))

    total = 25_000
    start = time.perf_counter()
    result = summarize_task_stream(
        "benchmark-org",
        iter_synthetic_tasks(total),
        as_of=datetime(2026, 12, 5, tzinfo=timezone.utc),
    )
    elapsed_ms = (time.perf_counter() - start) * 1000
    print(f"Streamed {result.totalTasks} tasks in {elapsed_ms:.2f} ms (overdue={result.overdueCount})")


if __name__ == "__main__":
    main()
