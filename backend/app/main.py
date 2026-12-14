import asyncio
from collections import defaultdict
import contextlib
from contextlib import asynccontextmanager
from datetime import datetime
import ipaddress
import json
import logging
import math
import threading
import time

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

from app.analyzer import (
    AnalysisProviderError,
    close_http_client,
    extract_candidate_items,
    normalize_request_text,
)
from app.brief import build_deliverables_checklist, build_project_brief
from app.checklist import compute_completeness, detect_missing_decisions
from app.clarify import evaluate_clarification_answer
from app.config import settings
from app.evidence import verify_and_build_findings
from app.pdf_export import generate_brief_pdf, generate_change_request_pdf
from app.questions import generate_questions
from app.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    BriefExportRequest,
    ChangeRequestExportRequest,
    ClarifyEvaluateRequest,
    ClarifyEvaluateResponse,
    ScopeCompareRequest,
    ScopeCompareResponse,
    StageTimings,
)
from app.scope_changes import compare_message_against_scope

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
logger = logging.getLogger("briefready")


class _PayloadTooLargeError(Exception):
    pass


class MaxBodySizeMiddleware:
    """Pure ASGI middleware enforcing raw request byte limits safely with StreamingResponse."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        max_bytes = settings.max_request_body_bytes
        headers = {k.lower(): v for k, v in scope.get("headers", [])}
        raw_content_length = headers.get(b"content-length")

        if raw_content_length is not None:
            try:
                declared_len = int(raw_content_length.decode("ascii"))
                if declared_len < 0:
                    raise ValueError("negative")
            except (UnicodeDecodeError, ValueError):
                res = JSONResponse(
                    status_code=400,
                    content={"detail": "Invalid Content-Length header."},
                )
                await res(scope, receive, send)
                return

            if declared_len > max_bytes:
                res = JSONResponse(
                    status_code=413,
                    content={
                        "detail": (
                            f"Request body exceeds maximum allowed size "
                            f"({max_bytes:,} bytes)."
                        )
                    },
                )
                await res(scope, receive, send)
                return

        total_bytes = 0
        response_started = False

        async def guarded_receive():
            nonlocal total_bytes
            message = await receive()
            if message["type"] == "http.request":
                body_chunk = message.get("body", b"")
                total_bytes += len(body_chunk)
                if total_bytes > max_bytes:
                    raise _PayloadTooLargeError()
            return message

        async def tracked_send(message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, guarded_receive, tracked_send)
        except _PayloadTooLargeError:
            if not response_started:
                res = JSONResponse(
                    status_code=413,
                    content={
                        "detail": (
                            f"Request body exceeds maximum allowed size "
                            f"({max_bytes:,} bytes)."
                        )
                    },
                )
                await res(scope, receive, send)


class SecurityHeadersMiddleware:
    """Attach defensive HTTP security headers without altering CORS or SSE headers."""

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message) -> None:
            if message["type"] == "http.response.start":
                raw_headers: list[tuple[bytes, bytes]] = list(
                    message.get("headers", [])
                )
                existing = {k.lower() for k, _ in raw_headers}
                defaults = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"x-xss-protection", b"0"),
                ]
                for hdr_name, hdr_val in defaults:
                    if hdr_name not in existing:
                        raw_headers.append((hdr_name, hdr_val))
                if b"cache-control" not in existing:
                    raw_headers.append((b"cache-control", b"no-store"))
                message["headers"] = raw_headers
            await send(message)

        await self.app(scope, receive, send_with_headers)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await close_http_client()


app = FastAPI(
    title="BriefReady API",
    description="Stateless, evidence-linked project requirement clarification API.",
    version="0.6.0",
    lifespan=lifespan,
)

# Middleware registration order: outermost runs first on request & last on response.
app.add_middleware(MaxBodySizeMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    safe_errors = [
        {
            "loc": [str(part) for part in err.get("loc", ())],
            "msg": str(err.get("msg", "Invalid value")),
            "type": str(err.get("type", "value_error")),
        }
        for err in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": safe_errors})


@app.exception_handler(Exception)
async def unhandled_exception_handler(
    request: Request, exc: Exception
) -> JSONResponse:
    logger.error(
        "Unhandled exception (%s) on %s %s",
        type(exc).__name__,
        request.method,
        request.url.path,
    )
    return JSONResponse(
        status_code=500,
        content={
            "detail": "An unexpected internal server error occurred. Please try again."
        },
    )


RATE_LIMIT_MAX = 30
RATE_LIMIT_WINDOW_SECONDS = 60.0
_MAX_TRACKED_IPS = 1024
_request_timestamps: dict[str, list[float]] = defaultdict(list)
_rate_limit_lock = threading.Lock()


def _is_trusted_proxy(peer_host: str | None) -> bool:
    if not peer_host:
        return False
    networks = settings.trusted_proxy_networks
    if not networks:
        return False
    try:
        peer_ip = ipaddress.ip_address(peer_host.strip())
    except ValueError:
        return False
    return any(peer_ip.version == net.version and peer_ip in net for net in networks)


def _extract_trusted_forwarded_ip(request: Request) -> str | None:
    raw_headers = request.headers.getlist("x-forwarded-for")
    if not raw_headers:
        return None
    parts = [
        part.strip()
        for header_val in raw_headers
        for part in header_val.split(",")
        if part.strip()
    ]
    if not parts or len(parts) > 50:
        return None

    hops = max(1, settings.trusted_proxy_hops)
    if len(parts) < hops:
        return None

    target_idx = len(parts) - hops
    try:
        for token in parts[target_idx:]:
            ipaddress.ip_address(token)
        return str(ipaddress.ip_address(parts[target_idx]))
    except ValueError:
        return None


def _client_ip(request: Request) -> str:
    """
    Resolve client IP safely for process-local in-memory rate limiting.
    Never trusts X-Forwarded-For unless the direct peer matches `trusted_proxy_ips`.
    """
    peer_host = (
        request.client.host.strip()
        if request.client and request.client.host and request.client.host.strip()
        else None
    )
    if peer_host is None:
        return "unknown"

    if _is_trusted_proxy(peer_host):
        forwarded_ip = _extract_trusted_forwarded_ip(request)
        if forwarded_ip is not None:
            return forwarded_ip

    try:
        return str(ipaddress.ip_address(peer_host))
    except ValueError:
        return peer_host


def _prune_stale_rate_limit_entries(now: float) -> None:
    stale_keys = [
        ip
        for ip, timestamps in _request_timestamps.items()
        if not timestamps or (now - timestamps[-1]) >= RATE_LIMIT_WINDOW_SECONDS
    ]
    for ip in stale_keys:
        del _request_timestamps[ip]

    if len(_request_timestamps) > _MAX_TRACKED_IPS:
        overflow = len(_request_timestamps) - _MAX_TRACKED_IPS
        oldest_ips = sorted(
            _request_timestamps.keys(),
            key=lambda ip: _request_timestamps[ip][-1]
            if _request_timestamps[ip]
            else 0.0,
        )
        for ip in oldest_ips[:overflow]:
            del _request_timestamps[ip]


def _check_rate_limit(client_ip: str) -> None:
    now = time.monotonic()
    with _rate_limit_lock:
        if len(_request_timestamps) > _MAX_TRACKED_IPS:
            _prune_stale_rate_limit_entries(now)

        recent = [
            ts
            for ts in _request_timestamps[client_ip]
            if now - ts < RATE_LIMIT_WINDOW_SECONDS
        ]
        if len(recent) >= RATE_LIMIT_MAX:
            _request_timestamps[client_ip] = recent
            retry_after = max(
                1,
                int(math.ceil(RATE_LIMIT_WINDOW_SECONDS - (now - recent[0]))),
            )
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please wait a minute before trying again.",
                headers={"Retry-After": str(retry_after)},
            )
        recent.append(now)
        _request_timestamps[client_ip] = recent


def _validate_and_normalize_input(raw_text: str) -> str:
    if not raw_text or not raw_text.strip():
        raise HTTPException(
            status_code=400,
            detail="Client request cannot be empty. Please paste a project request.",
        )

    if len(raw_text) > settings.max_request_chars:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Request is too long ({len(raw_text)} characters). "
                f"Maximum allowed length is {settings.max_request_chars} characters."
            ),
        )

    normalized_text = normalize_request_text(raw_text)
    if len(normalized_text) < 5:
        raise HTTPException(
            status_code=400,
            detail="Request is too short to analyze. Please paste a few words describing the project.",
        )
    return normalized_text


def _finalize_analysis(
    raw_text: str,
    normalized_text: str,
    extraction,
    prep_ms: int,
    total_start: float,
) -> AnalyzeResponse:
    """
    Verify quotes and compute offsets strictly against `raw_text` (`original_request`),
    so frontend highlights map 1-to-1 to the unmodified client text.
    """
    rules_start = time.perf_counter()
    confirmed, unclear, vague_terms, evidence_stats, verification_warnings = (
        verify_and_build_findings(raw_text, extraction.items)
    )
    missing = detect_missing_decisions(raw_text, confirmed, unclear)
    questions = generate_questions(unclear, missing)
    completeness = compute_completeness(confirmed, unclear, missing, questions)
    brief_fields = build_project_brief(confirmed, unclear, missing, questions)
    deliverables = build_deliverables_checklist(confirmed, missing)
    rules_and_brief_ms = int((time.perf_counter() - rules_start) * 1000)

    total_backend_ms = int((time.perf_counter() - total_start) * 1000)
    timings = StageTimings(
        prep_ms=prep_ms,
        model_api_ms=extraction.model_api_ms,
        parse_validate_ms=extraction.parse_validate_ms,
        rules_and_brief_ms=rules_and_brief_ms,
        total_backend_ms=total_backend_ms,
        model_used=extraction.model_used,
        attempts=extraction.attempts,
    )

    logger.info(
        "Timing breakdown: total=%dms (prep=%dms, model_api=%dms, parse=%dms, rules_brief=%dms, model=%s, attempts=%d)",
        total_backend_ms,
        prep_ms,
        extraction.model_api_ms,
        extraction.parse_validate_ms,
        rules_and_brief_ms,
        extraction.model_used,
        extraction.attempts,
    )

    return AnalyzeResponse(
        original_request=raw_text,
        normalized_request=normalized_text,
        is_demo=extraction.is_demo,
        mode_label=extraction.mode_label,
        warnings=extraction.warnings + verification_warnings,
        confirmed=confirmed,
        unclear=unclear,
        missing=missing,
        vague_terms=vague_terms,
        questions=questions,
        brief_fields=brief_fields,
        deliverables=deliverables,
        completeness=completeness,
        evidence_stats=evidence_stats,
        timings=timings,
    )


@app.get("/")
def root_info() -> dict[str, object]:
    """Friendly root status response for deployment checks without exposing secrets."""
    return {
        "service": "briefready-backend",
        "status": "ok",
        "health": "/health",
        "docs": "/docs",
    }


@app.get("/health")
def health_check() -> dict[str, object]:
    """Verify that the backend server is running without exposing any secrets."""
    return {
        "status": "ok",
        "service": "briefready-backend",
        "llm_configured": settings.has_api_key,
        "max_request_chars": settings.max_request_chars,
    }


@app.post("/analyze", response_model=AnalyzeResponse)
async def analyze_client_request(
    payload: AnalyzeRequest,
    request: Request,
) -> AnalyzeResponse:
    """Standard JSON endpoint returning verified findings, questions, brief, and stage timings."""
    _check_rate_limit(_client_ip(request))

    total_start = time.perf_counter()
    normalized_text = _validate_and_normalize_input(payload.request)
    prep_ms = int((time.perf_counter() - total_start) * 1000)

    try:
        extraction = await extract_candidate_items(
            normalized_text=normalized_text,
            demo_mode=payload.demo_mode,
            is_disconnected=request.is_disconnected,
        )
    except asyncio.CancelledError as exc:
        raise HTTPException(status_code=499, detail="Request cancelled by client.") from exc
    except AnalysisProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

    return _finalize_analysis(
        raw_text=payload.request,
        normalized_text=normalized_text,
        extraction=extraction,
        prep_ms=prep_ms,
        total_start=total_start,
    )


@app.post("/analyze/stream")
async def analyze_client_request_stream(
    payload: AnalyzeRequest,
    request: Request,
):
    """
    Stream real-time stage progress events (SSE) while keeping final results strictly verified.
    Cancels background worker immediately if the client disconnects or cancels.
    """
    _check_rate_limit(_client_ip(request))

    total_start = time.perf_counter()
    normalized_text = _validate_and_normalize_input(payload.request)
    prep_ms = int((time.perf_counter() - total_start) * 1000)

    queue: asyncio.Queue[str | None] = asyncio.Queue()

    def sse_line(event_payload: dict[str, object]) -> str:
        return f"data: {json.dumps(event_payload)}\n\n"

    async def on_status(stage: str, message: str) -> None:
        await queue.put(sse_line({"type": "progress", "stage": stage, "message": message}))

    async def worker() -> None:
        try:
            await on_status("preparing", "Preparing and normalizing client request...")
            extraction = await extract_candidate_items(
                normalized_text=normalized_text,
                demo_mode=payload.demo_mode,
                on_status=on_status,
                is_disconnected=request.is_disconnected,
            )
            await on_status(
                "verifying",
                "Verifying exact quotes, flagging vague words, and building brief...",
            )
            result = _finalize_analysis(
                raw_text=payload.request,
                normalized_text=normalized_text,
                extraction=extraction,
                prep_ms=prep_ms,
                total_start=total_start,
            )
            await queue.put(
                sse_line({"type": "complete", "result": result.model_dump(mode="json")})
            )
        except asyncio.CancelledError:
            logger.info("SSE worker cancelled after client disconnect.")
            raise
        except AnalysisProviderError as exc:
            await queue.put(
                sse_line(
                    {
                        "type": "error",
                        "status": exc.status_code,
                        "detail": exc.message,
                    }
                )
            )
        except Exception as exc:
            logger.error("Unexpected SSE worker error (%s)", type(exc).__name__)
            await queue.put(
                sse_line(
                    {
                        "type": "error",
                        "status": 500,
                        "detail": "Unexpected server error while analyzing the request.",
                    }
                )
            )
        finally:
            await queue.put(None)

    worker_task = asyncio.create_task(worker())

    async def event_generator():
        try:
            while True:
                if await request.is_disconnected():
                    logger.info("SSE client disconnected; stopping stream.")
                    break
                try:
                    chunk = await asyncio.wait_for(queue.get(), timeout=0.5)
                except asyncio.TimeoutError:
                    continue
                if chunk is None:
                    break
                yield chunk
        finally:
            if not worker_task.done():
                worker_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await worker_task

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Content-Encoding": "none",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/clarify/evaluate", response_model=ClarifyEvaluateResponse)
def evaluate_clarification(
    payload: ClarifyEvaluateRequest,
    request: Request,
) -> ClarifyEvaluateResponse:
    """
    Evaluate a clarification answer for undecided phrasing, vague wording,
    incomplete multi-part responses, and contradictions against confirmed scope.
    """
    _check_rate_limit(_client_ip(request))

    if not payload.question.strip():
        raise HTTPException(status_code=400, detail="Question text cannot be empty.")

    return evaluate_clarification_answer(payload)


@app.post("/scope/compare", response_model=ScopeCompareResponse)
def compare_scope_changes(
    payload: ScopeCompareRequest,
    request: Request,
) -> ScopeCompareResponse:
    """
    Compare a new client follow-up message against established baseline scope items.
    Returns evidence-grounded additions, changes, conflicts, explicit removals,
    and items needing human review without modifying existing scope.
    """
    _check_rate_limit(_client_ip(request))

    if not payload.baseline_items:
        raise HTTPException(
            status_code=400,
            detail="No confirmed baseline scope is available to compare against. Confirm at least one requirement or decision first.",
        )

    _validate_and_normalize_input(payload.new_message)
    return compare_message_against_scope(payload.baseline_items, payload.new_message)


@app.post("/export/pdf")
def export_brief_pdf(
    payload: BriefExportRequest,
    request: Request,
) -> Response:
    """Generate and return a structured PDF project brief after server-side evidence revalidation."""
    _check_rate_limit(_client_ip(request))

    if len(payload.original_request) > settings.max_request_chars:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Original request exceeds maximum allowed export length "
                f"({settings.max_request_chars} characters)."
            ),
        )

    if not payload.brief_fields:
        raise HTTPException(
            status_code=400,
            detail="Brief fields cannot be empty when exporting PDF.",
        )

    try:
        pdf_bytes = generate_brief_pdf(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.error("Brief PDF export failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=500,
            detail="Could not generate the PDF brief due to a formatting error.",
        ) from exc

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="briefready-project-brief.pdf"'
        },
    )


@app.post("/export/change-request/pdf")
def export_change_request_pdf(
    payload: ChangeRequestExportRequest,
    request: Request,
) -> Response:
    """
    Generate and return a Scope Change Request PDF after strict exact-offset evidence
    validation, deterministic calculation verification, and manual approval checks.
    """
    _check_rate_limit(_client_ip(request))

    if not payload.accepted_changes:
        raise HTTPException(
            status_code=400,
            detail="At least one accepted scope change is required to export a Change Request PDF.",
        )

    if payload.approval_status == "approved":
        date_str = (payload.approval_date or "").strip()
        if not date_str:
            raise HTTPException(
                status_code=422,
                detail="Approved change requests require a manual approval_date (YYYY-MM-DD).",
            )
        try:
            datetime.strptime(date_str, "%Y-%m-%d")
        except ValueError as exc:
            raise HTTPException(
                status_code=422,
                detail="approval_date must be a valid calendar date in YYYY-MM-DD format.",
            ) from exc

    try:
        pdf_bytes = generate_change_request_pdf(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.error("Change Request PDF export failed (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=500,
            detail="Could not generate the Change Request PDF due to a formatting error.",
        ) from exc

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="briefready-change-request.pdf"'
        },
    )