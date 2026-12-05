import hmac
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.responses import JSONResponse, StreamingResponse

from .config import get_service_key, is_service_key_configured
from .processor import iter_csv_report, summarize_task_stream
from .schemas import AnalyticsRequest, AnalyticsSummaryResponse

app = FastAPI(
    title="WorkSphere Analytics Service",
    version="0.1.0",
    description="Bounded Python/FastAPI service for project health, workload, and streaming task exports.",
)


def verify_service_key(x_service_key: str | None = Header(default=None)) -> None:
    expected = get_service_key()
    if expected is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Analytics service key is not configured",
        )
    if not x_service_key or not hmac.compare_digest(x_service_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing service key",
        )


@app.get("/health")
def health():
    return {"status": "ok", "service": "worksphere-analytics"}


@app.get("/ready")
def ready():
    expected = get_service_key()
    if expected is None:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "not_ready",
                "service": "worksphere-analytics",
                "customKeyConfigured": False,
            },
        )
    return {
        "status": "ready",
        "service": "worksphere-analytics",
        "customKeyConfigured": is_service_key_configured(),
    }


@app.post(
    "/api/v1/analytics/summary",
    response_model=AnalyticsSummaryResponse,
    dependencies=[Depends(verify_service_key)],
)
def compute_analytics_summary(payload: AnalyticsRequest) -> AnalyticsSummaryResponse:
    return summarize_task_stream(
        organization_id=payload.organizationId,
        tasks=payload.tasks,
        as_of=payload.asOf,
    )


@app.post(
    "/api/v1/analytics/export.csv",
    dependencies=[Depends(verify_service_key)],
)
def export_tasks_csv(payload: AnalyticsRequest) -> StreamingResponse:
    return StreamingResponse(
        iter_csv_report(tasks=payload.tasks, as_of=payload.asOf),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="tasks-{payload.organizationId}.csv"'
        },
    )
