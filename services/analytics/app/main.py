import codecs
import hmac
from datetime import datetime
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse, StreamingResponse

from .config import get_service_key, is_service_key_configured
from .export_processor import ExportSchemaError, StreamingExportProcessor
from .processor import iter_csv_report, summarize_task_stream
from .schemas import (
    AnalyticsRequest,
    AnalyticsSummaryResponse,
    ExportFormat,
    ExportProcessingReport,
)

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


MAX_STREAM_LINE_CHARS = 1_048_576


@app.post(
    "/api/v1/analytics/process-export",
    response_model=ExportProcessingReport,
    dependencies=[Depends(verify_service_key)],
)
async def process_task_export_upload(
    request: Request,
    organization_id: str = Query(
        default="default-org",
        alias="organizationId",
        min_length=1,
        max_length=128,
    ),
    export_format: ExportFormat = Query(default="csv", alias="format"),
    as_of: datetime | None = Query(default=None, alias="asOf"),
) -> ExportProcessingReport:
    """Stream-process a CSV or NDJSON export body without loading the payload into memory."""
    processor = StreamingExportProcessor(
        organization_id=organization_id,
        export_format=export_format,
        as_of=as_of,
    )
    decoder = codecs.getincrementaldecoder("utf-8")("strict")
    pending = ""

    try:
        async for chunk in request.stream():
            if not chunk:
                continue
            pending += decoder.decode(chunk, final=False)
            while "\n" in pending:
                line, pending = pending.split("\n", 1)
                processor.feed_line(line + "\n")
            if len(pending) > MAX_STREAM_LINE_CHARS:
                raise HTTPException(
                    status_code=413,
                    detail="Single export line exceeds maximum allowed length",
                )

        pending += decoder.decode(b"", final=True)
        if pending:
            processor.feed_line(pending)

        return processor.finalize()
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Export stream must be valid UTF-8: {exc.reason}",
        ) from exc
    except ExportSchemaError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc
