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


def summarize_task_stream(
    organization_id: str,
    tasks: Iterable[TaskAnalyticsItem],
    as_of: datetime | None = None,
) -> AnalyticsSummaryResponse:
    """Aggregate task delivery and workload metrics in a single streaming pass."""
    reference_time = _normalize_dt(as_of or datetime.now(timezone.utc))

    by_status = {"todo": 0, "in_progress": 0, "in_review": 0, "done": 0}
    by_priority = {"low": 0, "medium": 0, "high": 0, "urgent": 0}
    workload: dict[str, dict[str, int]] = {}

    total = 0
    overdue_count = 0
    cycle_hours_total = 0.0
    cycle_samples = 0

    for task in tasks:
        total += 1
        by_status[task.status] = by_status.get(task.status, 0) + 1
        by_priority[task.priority] = by_priority.get(task.priority, 0) + 1

        is_done = task.status == "done"
        is_overdue = (
            not is_done
            and task.dueDate is not None
            and _normalize_dt(task.dueDate) < reference_time
        )
        if is_overdue:
            overdue_count += 1

        assignee_key = task.assignedTo or "unassigned"
        bucket = workload.setdefault(
            assignee_key, {"total": 0, "open": 0, "done": 0, "overdue": 0}
        )
        bucket["total"] += 1
        if is_done:
            bucket["done"] += 1
        else:
            bucket["open"] += 1
        if is_overdue:
            bucket["overdue"] += 1

        if is_done and task.createdAt is not None and task.completedAt is not None:
            delta = _normalize_dt(task.completedAt) - _normalize_dt(task.createdAt)
            hours = delta.total_seconds() / 3600.0
            if hours >= 0:
                cycle_hours_total += hours
                cycle_samples += 1

    done_count = by_status["done"]
    completion_rate = round((done_count / total) * 100.0, 2) if total > 0 else 0.0
    avg_cycle = (
        round(cycle_hours_total / cycle_samples, 2) if cycle_samples > 0 else None
    )

    overdue_ratio = (overdue_count / total) if total > 0 else 0.0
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
        for assignee, counts in sorted(workload.items(), key=lambda item: item[0])
    ]

    return AnalyticsSummaryResponse(
        organizationId=organization_id,
        totalTasks=total,
        byStatus=by_status,
        byPriority=by_priority,
        overdueCount=overdue_count,
        completionRate=completion_rate,
        avgCycleTimeHours=avg_cycle,
        healthStatus=health_status,
        workloadByAssignee=workload_list,
    )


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
