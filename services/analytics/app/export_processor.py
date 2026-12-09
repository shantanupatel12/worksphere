from __future__ import annotations

import csv
import io
import json
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Iterator, TextIO

from pydantic import ValidationError

from .processor import StreamingSummaryAccumulator, _normalize_dt
from .schemas import (
    AssigneeProductivityMetric,
    ExportFormat,
    ExportProcessingReport,
    ExportValidationStats,
    OverdueWorkMetrics,
    RowValidationError,
    TaskAnalyticsItem,
)

REQUIRED_CSV_COLUMNS = frozenset({"id", "title", "status"})
OPTIONAL_TASK_STR_FIELDS = ("assignedTo", "dueDate", "createdAt", "completedAt")


class ExportSchemaError(ValueError):
    """Raised when an export stream or file header cannot satisfy the required schema."""


@dataclass
class _ValidationTracker:
    export_format: ExportFormat
    max_error_samples: int = 50
    total_rows: int = 0
    valid_rows: int = 0
    rejected_rows: int = 0
    error_samples: list[RowValidationError] = field(default_factory=list)

    def record_error(
        self,
        *,
        line_number: int,
        reason: str,
        record_id: str | None = None,
    ) -> None:
        self.rejected_rows += 1
        if len(self.error_samples) < self.max_error_samples:
            self.error_samples.append(
                RowValidationError(
                    lineNumber=line_number,
                    reason=reason,
                    recordId=record_id,
                )
            )

    def to_model(self) -> ExportValidationStats:
        return ExportValidationStats(
            format=self.export_format,
            totalRows=self.total_rows,
            validRows=self.valid_rows,
            rejectedRows=self.rejected_rows,
            errorsTruncated=self.rejected_rows > len(self.error_samples),
            errorSamples=self.error_samples,
        )


def _clean_required_str(value: Any) -> Any:
    if isinstance(value, str):
        return value.strip()
    return value


def _clean_optional_value(value: Any) -> Any:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped if stripped else None
    return value


def parse_task_row(raw_row: dict[str, Any]) -> TaskAnalyticsItem:
    """Validate and normalize a single task export mapping into a TaskAnalyticsItem."""
    normalized: dict[str, Any] = dict(raw_row)

    for key in ("id", "title", "status"):
        if key in normalized:
            normalized[key] = _clean_required_str(normalized[key])

    if "priority" in normalized:
        cleaned_priority = _clean_optional_value(normalized["priority"])
        if cleaned_priority is None:
            normalized.pop("priority")
        else:
            normalized["priority"] = cleaned_priority

    for key in OPTIONAL_TASK_STR_FIELDS:
        if key in normalized:
            normalized[key] = _clean_optional_value(normalized[key])

    item = TaskAnalyticsItem.model_validate(normalized)
    if not item.id or not item.title:
        raise ValueError("id and title must be non-empty")
    return item


def _extract_record_id(raw_row: dict[str, Any]) -> str | None:
    raw_id = raw_row.get("id")
    if isinstance(raw_id, str) and raw_id.strip():
        return raw_id.strip()[:128]
    return None


def _strip_bom_on_first_line(lines: Iterable[str]) -> Iterator[str]:
    for idx, line in enumerate(lines, start=1):
        yield line.lstrip("\ufeff") if idx == 1 else line


def _iter_validated_csv_lines(
    lines: Iterable[str],
    tracker: _ValidationTracker,
) -> Iterator[TaskAnalyticsItem]:
    header: list[str] | None = None
    reader = csv.reader(_strip_bom_on_first_line(lines))

    for row in reader:
        if not row or (len(row) == 1 and not row[0].strip()):
            continue

        row_line = reader.line_num
        if header is None:
            header = [col.strip() for col in row]
            missing = sorted(REQUIRED_CSV_COLUMNS - set(header))
            if missing:
                raise ExportSchemaError(
                    f"CSV header is missing required columns: {', '.join(missing)}"
                )
            continue

        tracker.total_rows += 1
        if len(row) != len(header):
            tracker.record_error(
                line_number=row_line,
                reason=f"Expected {len(header)} CSV columns, found {len(row)}",
            )
            continue

        mapping = dict(zip(header, row))
        try:
            item = parse_task_row(mapping)
        except (ValidationError, ValueError) as exc:
            tracker.record_error(
                line_number=row_line,
                reason=str(exc).splitlines()[0][:240],
                record_id=_extract_record_id(mapping),
            )
            continue

        tracker.valid_rows += 1
        yield item


def _iter_validated_ndjson_lines(
    lines: Iterable[str],
    tracker: _ValidationTracker,
) -> Iterator[TaskAnalyticsItem]:
    for line_index, raw_line in enumerate(_strip_bom_on_first_line(lines), start=1):
        stripped = raw_line.strip()
        if not stripped:
            continue

        tracker.total_rows += 1
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError as exc:
            tracker.record_error(
                line_number=line_index,
                reason=f"Malformed JSON line: {exc.msg}",
            )
            continue

        if not isinstance(parsed, dict):
            tracker.record_error(
                line_number=line_index,
                reason="Expected JSON object per line",
            )
            continue

        try:
            item = parse_task_row(parsed)
        except (ValidationError, ValueError) as exc:
            tracker.record_error(
                line_number=line_index,
                reason=str(exc).splitlines()[0][:240],
                record_id=_extract_record_id(parsed),
            )
            continue

        tracker.valid_rows += 1
        yield item


def iter_validated_tasks_from_lines(
    lines: Iterable[str],
    export_format: ExportFormat = "csv",
) -> Iterator[TaskAnalyticsItem]:
    """Stream validated TaskAnalyticsItem objects from CSV or NDJSON lines, skipping malformed rows."""
    tracker = _ValidationTracker(export_format=export_format)
    if export_format == "csv":
        yield from _iter_validated_csv_lines(lines, tracker)
    else:
        yield from _iter_validated_ndjson_lines(lines, tracker)


def _format_ndjson_task_line(task: TaskAnalyticsItem, reference_time: datetime) -> str:
    overdue = (
        task.status != "done"
        and task.dueDate is not None
        and _normalize_dt(task.dueDate) < reference_time
    )
    record = {
        "id": task.id,
        "title": task.title,
        "status": task.status,
        "priority": task.priority,
        "assignedTo": task.assignedTo,
        "dueDate": task.dueDate.isoformat() if task.dueDate else None,
        "createdAt": task.createdAt.isoformat() if task.createdAt else None,
        "completedAt": task.completedAt.isoformat() if task.completedAt else None,
        "overdue": overdue,
    }
    return json.dumps(record, separators=(",", ":")) + "\n"


def iter_ndjson_report(
    tasks: Iterable[TaskAnalyticsItem],
    as_of: datetime | None = None,
) -> Iterator[str]:
    """Stream enriched per-task records as NDJSON (one JSON object per line) in O(1) memory."""
    reference_time = _normalize_dt(as_of or datetime.now(timezone.utc))
    for task in tasks:
        yield _format_ndjson_task_line(task, reference_time)


class StreamingExportProcessor:
    """Bounded-memory line/record processor usable from both sync streams and async HTTP uploads."""

    def __init__(
        self,
        *,
        organization_id: str,
        export_format: ExportFormat = "csv",
        as_of: datetime | None = None,
        csv_out: TextIO | None = None,
        ndjson_out: TextIO | None = None,
        max_error_samples: int = 50,
    ) -> None:
        self.export_format = export_format
        self.accumulator = StreamingSummaryAccumulator(
            organization_id=organization_id,
            as_of=as_of,
        )
        self.tracker = _ValidationTracker(
            export_format=export_format,
            max_error_samples=max_error_samples,
        )
        self.overdue_by_priority: dict[str, int] = {
            "low": 0,
            "medium": 0,
            "high": 0,
            "urgent": 0,
        }
        self.unassigned_count = 0
        self.unassigned_overdue_count = 0

        self._csv_header: list[str] | None = None
        self._line_number = 0
        self._pending_csv_record = ""

        self._csv_out = csv_out
        self._ndjson_out = ndjson_out
        self._csv_buffer: io.StringIO | None = io.StringIO() if csv_out is not None else None
        self._csv_writer = csv.writer(self._csv_buffer) if self._csv_buffer is not None else None
        if self._csv_out is not None and self._csv_writer is not None and self._csv_buffer is not None:
            self._csv_writer.writerow(["id", "title", "status", "priority", "assignedTo", "overdue"])
            self._csv_out.write(self._csv_buffer.getvalue())
            self._csv_buffer.seek(0)
            self._csv_buffer.truncate(0)

    def _consume_task(self, task: TaskAnalyticsItem) -> None:
        _, is_overdue, _ = self.accumulator.add(task)
        if is_overdue:
            self.overdue_by_priority[task.priority] = (
                self.overdue_by_priority.get(task.priority, 0) + 1
            )
        if task.assignedTo is None:
            self.unassigned_count += 1
            if is_overdue:
                self.unassigned_overdue_count += 1

        if self._csv_out is not None and self._csv_writer is not None and self._csv_buffer is not None:
            self._csv_writer.writerow(
                [
                    task.id,
                    task.title,
                    task.status,
                    task.priority,
                    task.assignedTo or "",
                    "true" if is_overdue else "false",
                ]
            )
            self._csv_out.write(self._csv_buffer.getvalue())
            self._csv_buffer.seek(0)
            self._csv_buffer.truncate(0)

        if self._ndjson_out is not None:
            self._ndjson_out.write(
                _format_ndjson_task_line(task, self.accumulator.reference_time)
            )

    def _process_csv_record(self, text: str, line_number: int) -> None:
        rows = list(csv.reader([text]))
        if not rows:
            return
        row = rows[0]
        if not row or (len(row) == 1 and not row[0].strip()):
            return

        if self._csv_header is None:
            self._csv_header = [col.strip() for col in row]
            missing = sorted(REQUIRED_CSV_COLUMNS - set(self._csv_header))
            if missing:
                raise ExportSchemaError(
                    f"CSV header is missing required columns: {', '.join(missing)}"
                )
            return

        self.tracker.total_rows += 1
        if len(row) != len(self._csv_header):
            self.tracker.record_error(
                line_number=line_number,
                reason=f"Expected {len(self._csv_header)} CSV columns, found {len(row)}",
            )
            return

        mapping = dict(zip(self._csv_header, row))
        try:
            item = parse_task_row(mapping)
        except (ValidationError, ValueError) as exc:
            self.tracker.record_error(
                line_number=line_number,
                reason=str(exc).splitlines()[0][:240],
                record_id=_extract_record_id(mapping),
            )
            return

        self.tracker.valid_rows += 1
        self._consume_task(item)

    @staticmethod
    def _has_balanced_csv_quotes(text: str) -> bool:
        return text.count('"') % 2 == 0

    def feed_line(self, raw_line: str) -> None:
        self._line_number += 1
        clean_line = raw_line.lstrip("\ufeff") if self._line_number == 1 else raw_line

        if self.export_format == "csv":
            if self._pending_csv_record:
                self._pending_csv_record += clean_line
                if self._has_balanced_csv_quotes(self._pending_csv_record):
                    record_text = self._pending_csv_record
                    self._pending_csv_record = ""
                    self._process_csv_record(record_text, self._line_number)
                return

            if not clean_line.strip():
                return

            if not self._has_balanced_csv_quotes(clean_line):
                self._pending_csv_record = clean_line
                return

            self._process_csv_record(clean_line, self._line_number)
            return

        # NDJSON format: one JSON object per non-empty line
        stripped = clean_line.strip()
        if not stripped:
            return

        self.tracker.total_rows += 1
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError as exc:
            self.tracker.record_error(
                line_number=self._line_number,
                reason=f"Malformed JSON line: {exc.msg}",
            )
            return

        if not isinstance(parsed, dict):
            self.tracker.record_error(
                line_number=self._line_number,
                reason="Expected JSON object per line",
            )
            return

        try:
            item = parse_task_row(parsed)
        except (ValidationError, ValueError) as exc:
            self.tracker.record_error(
                line_number=self._line_number,
                reason=str(exc).splitlines()[0][:240],
                record_id=_extract_record_id(parsed),
            )
            return

        self.tracker.valid_rows += 1
        self._consume_task(item)

    def finalize(self) -> ExportProcessingReport:
        if self.export_format == "csv" and self._pending_csv_record:
            # Flush unterminated CSV quote record cleanly as malformed row
            self.tracker.total_rows += 1
            self.tracker.record_error(
                line_number=self._line_number,
                reason="Unterminated quoted CSV record",
            )
            self._pending_csv_record = ""

        summary = self.accumulator.finalize()
        total_tasks = summary.totalTasks
        completed_tasks = summary.byStatus.get("done", 0)
        open_tasks = total_tasks - completed_tasks

        overdue_rate = (
            round((summary.overdueCount / total_tasks) * 100.0, 2) if total_tasks > 0 else 0.0
        )
        open_overdue_rate = (
            round((summary.overdueCount / open_tasks) * 100.0, 2) if open_tasks > 0 else 0.0
        )

        assignee_productivity = [
            AssigneeProductivityMetric(
                assignee=w.assignee,
                total=w.total,
                open=w.open,
                done=w.done,
                overdue=w.overdue,
                completionRate=round((w.done / w.total) * 100.0, 2) if w.total > 0 else 0.0,
                overdueRate=round((w.overdue / w.total) * 100.0, 2) if w.total > 0 else 0.0,
            )
            for w in summary.workloadByAssignee
        ]

        return ExportProcessingReport(
            summary=summary,
            openTasks=open_tasks,
            completedTasks=completed_tasks,
            cycleTimeSamples=self.accumulator.cycle_samples,
            validation=self.tracker.to_model(),
            overdueWork=OverdueWorkMetrics(
                overdueCount=summary.overdueCount,
                overdueRate=overdue_rate,
                openOverdueRate=open_overdue_rate,
                overdueByPriority=self.overdue_by_priority,
                unassignedCount=self.unassigned_count,
                unassignedOverdueCount=self.unassigned_overdue_count,
            ),
            assigneeProductivity=assignee_productivity,
        )


def process_task_export_stream(
    lines: Iterable[str],
    *,
    organization_id: str,
    export_format: ExportFormat = "csv",
    as_of: datetime | None = None,
    csv_out: TextIO | None = None,
    ndjson_out: TextIO | None = None,
    max_error_samples: int = 50,
) -> ExportProcessingReport:
    """Process a CSV or NDJSON task export stream in one bounded-memory pass."""
    processor = StreamingExportProcessor(
        organization_id=organization_id,
        export_format=export_format,
        as_of=as_of,
        csv_out=csv_out,
        ndjson_out=ndjson_out,
        max_error_samples=max_error_samples,
    )
    for line in lines:
        processor.feed_line(line)
    return processor.finalize()


def infer_export_format(path: Path) -> ExportFormat:
    suffix = path.suffix.lower()
    if suffix in (".ndjson", ".jsonl"):
        return "ndjson"
    if suffix == ".csv":
        return "csv"
    raise ExportSchemaError(
        f"Unsupported export file extension '{suffix}'; expected .csv, .ndjson, or .jsonl"
    )


def process_task_export_file(
    input_path: str | Path,
    *,
    organization_id: str,
    export_format: ExportFormat | None = None,
    as_of: datetime | None = None,
    csv_report_path: str | Path | None = None,
    ndjson_report_path: str | Path | None = None,
    summary_report_path: str | Path | None = None,
    max_error_samples: int = 50,
) -> ExportProcessingReport:
    """Process a CSV or NDJSON file from disk without loading the file into memory."""
    source_path = Path(input_path)
    resolved_format = export_format or infer_export_format(source_path)

    csv_handle: TextIO | None = None
    ndjson_handle: TextIO | None = None
    try:
        if csv_report_path is not None:
            csv_target = Path(csv_report_path)
            csv_target.parent.mkdir(parents=True, exist_ok=True)
            csv_handle = csv_target.open("w", encoding="utf-8", newline="")

        if ndjson_report_path is not None:
            ndjson_target = Path(ndjson_report_path)
            ndjson_target.parent.mkdir(parents=True, exist_ok=True)
            ndjson_handle = ndjson_target.open("w", encoding="utf-8", newline="\n")

        with source_path.open("r", encoding="utf-8-sig", newline="") as src:
            report = process_task_export_stream(
                src,
                organization_id=organization_id,
                export_format=resolved_format,
                as_of=as_of,
                csv_out=csv_handle,
                ndjson_out=ndjson_handle,
                max_error_samples=max_error_samples,
            )
    finally:
        if csv_handle is not None:
            csv_handle.close()
        if ndjson_handle is not None:
            ndjson_handle.close()

    if summary_report_path is not None:
        summary_target = Path(summary_report_path)
        summary_target.parent.mkdir(parents=True, exist_ok=True)
        summary_target.write_text(report.model_dump_json(indent=2) + "\n", encoding="utf-8")

    return report
