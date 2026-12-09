"""Reusable Python task-export processing and analytics package."""

from .export_processor import (
    ExportSchemaError,
    StreamingExportProcessor,
    infer_export_format,
    iter_ndjson_report,
    iter_validated_tasks_from_lines,
    parse_task_row,
    process_task_export_file,
    process_task_export_stream,
)
from .processor import (
    StreamingSummaryAccumulator,
    iter_csv_report,
    summarize_task_stream,
)
from .schemas import (
    AnalyticsRequest,
    AnalyticsSummaryResponse,
    AssigneeProductivityMetric,
    AssigneeWorkload,
    ExportFormat,
    ExportProcessingReport,
    ExportValidationStats,
    OverdueWorkMetrics,
    RowValidationError,
    TaskAnalyticsItem,
)

__all__ = [
    "AnalyticsRequest",
    "AnalyticsSummaryResponse",
    "AssigneeProductivityMetric",
    "AssigneeWorkload",
    "ExportFormat",
    "ExportProcessingReport",
    "ExportSchemaError",
    "ExportValidationStats",
    "OverdueWorkMetrics",
    "RowValidationError",
    "StreamingExportProcessor",
    "StreamingSummaryAccumulator",
    "TaskAnalyticsItem",
    "infer_export_format",
    "iter_csv_report",
    "iter_ndjson_report",
    "iter_validated_tasks_from_lines",
    "parse_task_row",
    "process_task_export_file",
    "process_task_export_stream",
    "summarize_task_stream",
]
