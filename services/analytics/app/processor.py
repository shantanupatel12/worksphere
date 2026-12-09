import csv
import io
from datetime import datetime, timezone
from typing import Iterable, Iterator

from .schemas import (
    AnalyticsSummaryResponse,
    AssigneeWorkload,
    HealthStatus,
    TaskAnalyticsItem,
)


def _normalize_dt(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class StreamingSummaryAccumulator:
    """Single-pass, bounded-memory accumulator for task delivery and workload metrics."""

    def __init__(self, organization_id: str, as_of: datetime | None = None) -> None:
        self.organization_id = organization_id
        self.reference_time = _normalize_dt(as_of or datetime.now(timezone.utc))
        self.by_status: dict[str, int] = {"todo": 0, "in_progress": 0, "in_review": 0, "done": 0}
        self.by_priority: dict[str, int] = {"low": 0, "medium": 0, "high": 0, "urgent": 0}
        self.workload: dict[str, dict[str, int]] = {}
        self.total = 0
        self.overdue_count = 0
        self.cycle_hours_total = 0.0
        self.cycle_samples = 0

    def add(self, task: TaskAnalyticsItem) -> tuple[bool, bool, bool]:
        """Process one task and return (is_done, is_overdue, has_valid_cycle_sample)."""
        self.total += 1
        self.by_status[task.status] = self.by_status.get(task.status, 0) + 1
        self.by_priority[task.priority] = self.by_priority.get(task.priority, 0) + 1

        is_done = task.status == "done"
        is_overdue = (
            not is_done
            and task.dueDate is not None
            and _normalize_dt(task.dueDate) < self.reference_time
        )
        if is_overdue:
            self.overdue_count += 1

        assignee_key = task.assignedTo or "unassigned"
        bucket = self.workload.setdefault(
            assignee_key, {"total": 0, "open": 0, "done": 0, "overdue": 0}
        )
        bucket["total"] += 1
        if is_done:
            bucket["done"] += 1
        else:
            bucket["open"] += 1
        if is_overdue:
            bucket["overdue"] += 1

        has_cycle_sample = False
        if is_done and task.createdAt is not None and task.completedAt is not None:
            delta = _normalize_dt(task.completedAt) - _normalize_dt(task.createdAt)
            hours = delta.total_seconds() / 3600.0
            if hours >= 0:
                self.cycle_hours_total += hours
                self.cycle_samples += 1
                has_cycle_sample = True

        return is_done, is_overdue, has_cycle_sample

    def finalize(self) -> AnalyticsSummaryResponse:
        done_count = self.by_status["done"]
        completion_rate = (
            round((done_count / self.total) * 100.0, 2) if self.total > 0 else 0.0
        )
        avg_cycle = (
            round(self.cycle_hours_total / self.cycle_samples, 2)
            if self.cycle_samples > 0
            else None
        )

        overdue_ratio = (self.overdue_count / self.total) if self.total > 0 else 0.0
        if overdue_ratio > 0.35:
            health_status: HealthStatus = "critical"
        elif overdue_ratio > 0.15:
            health_status = "at_risk"
        else:
            health_status = "healthy"

        workload_list = [
            AssigneeWorkload(
                assignee=assignee,
                total=counts["total"],
                open=counts["open"],
                done=counts["done"],
                overdue=counts["overdue"],
            )
            for assignee, counts in sorted(self.workload.items(), key=lambda item: item[0])
        ]

        return AnalyticsSummaryResponse(
            organizationId=self.organization_id,
            totalTasks=self.total,
            byStatus=self.by_status,
            byPriority=self.by_priority,
            overdueCount=self.overdue_count,
            completionRate=completion_rate,
            avgCycleTimeHours=avg_cycle,
            healthStatus=health_status,
            workloadByAssignee=workload_list,
        )


def summarize_task_stream(
    organization_id: str,
    tasks: Iterable[TaskAnalyticsItem],
    as_of: datetime | None = None,
) -> AnalyticsSummaryResponse:
    """Aggregate task delivery and workload metrics in a single streaming pass."""
    accumulator = StreamingSummaryAccumulator(organization_id=organization_id, as_of=as_of)
    for task in tasks:
        accumulator.add(task)
    return accumulator.finalize()


def iter_csv_report(
    tasks: Iterable[TaskAnalyticsItem],
    as_of: datetime | None = None,
) -> Iterator[str]:
    """Stream CSV rows incrementally without buffering the full report in memory."""
    reference_time = _normalize_dt(as_of or datetime.now(timezone.utc))
    buf = io.StringIO()
    writer = csv.writer(buf)

    writer.writerow(["id", "title", "status", "priority", "assignedTo", "overdue"])
    yield buf.getvalue()
    buf.seek(0)
    buf.truncate(0)

    for task in tasks:
        overdue = (
            task.status != "done"
            and task.dueDate is not None
            and _normalize_dt(task.dueDate) < reference_time
        )
        writer.writerow(
            [
                task.id,
                task.title,
                task.status,
                task.priority,
                task.assignedTo or "",
                "true" if overdue else "false",
            ]
        )
        yield buf.getvalue()
        buf.seek(0)
        buf.truncate(0)
