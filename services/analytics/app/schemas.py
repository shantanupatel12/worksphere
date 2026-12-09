from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field

TaskStatus = Literal["todo", "in_progress", "in_review", "done"]
TaskPriority = Literal["low", "medium", "high", "urgent"]
HealthStatus = Literal["healthy", "at_risk", "critical"]
ExportFormat = Literal["csv", "ndjson"]


class TaskAnalyticsItem(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=200)
    status: TaskStatus
    priority: TaskPriority = "medium"
    assignedTo: Optional[str] = Field(default=None, max_length=128)
    dueDate: Optional[datetime] = None
    createdAt: Optional[datetime] = None
    completedAt: Optional[datetime] = None


class AnalyticsRequest(BaseModel):
    organizationId: str = Field(min_length=1, max_length=128)
    asOf: Optional[datetime] = None
    tasks: list[TaskAnalyticsItem] = Field(default_factory=list, max_length=10000)


class AssigneeWorkload(BaseModel):
    assignee: str
    total: int
    open: int
    done: int
    overdue: int


class AnalyticsSummaryResponse(BaseModel):
    organizationId: str
    totalTasks: int
    byStatus: dict[str, int]
    byPriority: dict[str, int]
    overdueCount: int
    completionRate: float
    avgCycleTimeHours: Optional[float]
    healthStatus: HealthStatus
    workloadByAssignee: list[AssigneeWorkload]


class RowValidationError(BaseModel):
    lineNumber: int
    reason: str
    recordId: Optional[str] = None


class ExportValidationStats(BaseModel):
    format: ExportFormat
    totalRows: int
    validRows: int
    rejectedRows: int
    errorsTruncated: bool = False
    errorSamples: list[RowValidationError] = Field(default_factory=list)


class OverdueWorkMetrics(BaseModel):
    overdueCount: int
    overdueRate: float
    openOverdueRate: float
    overdueByPriority: dict[str, int]
    unassignedCount: int
    unassignedOverdueCount: int


class AssigneeProductivityMetric(BaseModel):
    assignee: str
    total: int
    open: int
    done: int
    overdue: int
    completionRate: float
    overdueRate: float


class ExportProcessingReport(BaseModel):
    summary: AnalyticsSummaryResponse
    openTasks: int
    completedTasks: int
    cycleTimeSamples: int
    validation: ExportValidationStats
    overdueWork: OverdueWorkMetrics
    assigneeProductivity: list[AssigneeProductivityMetric]
