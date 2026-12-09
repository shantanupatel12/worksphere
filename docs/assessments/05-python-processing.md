# Assessment 05: Python Processing

**Status:** Complete

## What Was Asked
Build a reusable Python package that processes large task-activity CSV/JSON exports, calculates documented productivity and overdue-work metrics, and produces CSV/JSON reports without loading the entire dataset into memory, accompanied by sample input/output files and a reproducible benchmark.

## What I Built
* **Reusable Streaming Package (FastAPI-independent):** [app/__init__.py](../../services/analytics/app/__init__.py), [export_processor.py](../../services/analytics/app/export_processor.py), [processor.py](../../services/analytics/app/processor.py), and [schemas.py](../../services/analytics/app/schemas.py):
  * **`StreamingSummaryAccumulator` & `summarize_task_stream`:** Single-pass O(assignees) aggregator reused by both Assessment 05 and Assessment 06.
  * **`StreamingExportProcessor`, `process_task_export_stream`, `process_task_export_file`, `iter_validated_tasks_from_lines`:** Bounded-memory CSV and **NDJSON** (line-delimited JSON) parsers with `TaskAnalyticsItem` validation (`parse_task_row`), UTF-8 BOM handling, multiline quoted CSV support, missing required column detection (`ExportSchemaError`), invalid-row rejection counts (`rejectedRows`), and bounded `errorSamples` (`<= 50` entries).
  * **Streaming Report Generators:** `iter_csv_report` and `iter_ndjson_report` stream per-task outputs line-by-line, while `process_task_export_file` writes streaming CSV, NDJSON, and `ExportProcessingReport` JSON summaries without holding the dataset in RAM.
* **Why Streaming JSON Uses NDJSON:** Standard top-level JSON arrays (`[...]`) require whole-document parsing with Python stdlib `json.loads`. Line-delimited **NDJSON** (`.ndjson` / `.jsonl`) allows strict line-by-line validation and `O(1)` memory streaming without extra C dependencies.
* **FastAPI Streaming Endpoint (preserving Assessment 06 contracts):** `POST /api/v1/analytics/process-export` in [main.py](../../services/analytics/app/main.py) reuses `verify_service_key` (`X-Service-Key`) and streams `request.stream()` chunks incrementally through `codecs.getincrementaldecoder("utf-8")` into `StreamingExportProcessor`.
* **Samples & Benchmark:** [samples/](../../services/analytics/samples/) (`sample_export.csv`, `sample_export.ndjson`, `sample_report.json`, `sample_report.csv`, `sample_report.ndjson`) and [benchmark.py](../../services/analytics/benchmark.py) measuring record count, elapsed ms, and `tracemalloc` peak memory.

## Documented Metric Formulas
Only metrics supported by stored `TaskAnalyticsItem` fields (`status`, `priority`, `assignedTo`, `dueDate`, `createdAt`, `completedAt`) are calculated (no invented velocity or productivity scores):
* `completionRate` = `round((done / totalValidTasks) * 100, 2)` (`0.0` when `totalValidTasks == 0`)
* `overdueCount` = count of valid tasks where `status != "done"` and `dueDate < asOf`
* `overdueRate` = `round((overdueCount / totalValidTasks) * 100, 2)`
* `openOverdueRate` = `round((overdueCount / openTasks) * 100, 2)` (`openTasks = totalValidTasks - completedTasks`)
* `avgCycleTimeHours` = `round(sum(completedAt - createdAt) / cycleTimeSamples, 2)` across valid `done` tasks with `completedAt >= createdAt`; remains `null` when `cycleTimeSamples == 0`
* `assigneeProductivity` = per-assignee `total`, `open`, `done`, `overdue`, `completionRate`, `overdueRate` (`"unassigned"` when `assignedTo` is missing/null)
* `healthStatus` = `"critical"` if `overdueCount / totalValidTasks > 0.35`, `"at_risk"` if `> 0.15`, else `"healthy"`

## How to Verify
* Run all Python tests:
  `.\services\analytics\.venv\Scripts\python.exe -m pytest -c services\analytics\pyproject.toml services\analytics\tests -v`
* Run reproducible benchmark (`tracemalloc` peak memory + timing):
  `$env:PYTHONPATH="services\analytics"; .\services\analytics\.venv\Scripts\python.exe services\analytics\benchmark.py`

## Test & Benchmark Evidence
* **`pytest`: `13 / 13` passed** (`7` existing tests in [test_analytics.py](../../services/analytics/tests/test_analytics.py) + `6` export-processing tests in [test_export_processor.py](../../services/analytics/tests/test_export_processor.py) covering valid CSV/NDJSON parity, empty files/headers, missing `completedAt`, malformed CSV/NDJSON rejection, missing required CSV columns, `20,000`-row `tracemalloc` bounded memory `< 10 MiB`, and FastAPI chunked `/process-export` auth & streaming).
* **Benchmark (`benchmark.py`, synthetic data):**
  * 25,000 in-memory generator items: `346.43 ms`, `14.93 KiB` peak traced memory
  * 50,000 CSV rows (`4.80 MiB`) -> CSV + NDJSON + JSON reports: `5235.29 ms`, `716.81 KiB` peak traced memory
  * 50,000 NDJSON rows (`9.65 MiB`) -> CSV + NDJSON + JSON reports: `5064.54 ms`, `568.61 KiB` peak traced memory

## Honest Scope & Known Limitations
* **NDJSON vs top-level JSON arrays:** Streaming JSON input/output requires NDJSON (one object per line); multi-megabyte `[...]` JSON arrays are intentionally not loaded into RAM.
* **PostgreSQL boundary & schema scope:** Package operates on CSV/NDJSON task export streams/files rather than querying PostgreSQL directly (database ownership remains in Express) or parsing `activity_logs` audit-event exports.
