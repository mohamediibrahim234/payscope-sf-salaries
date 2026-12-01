"""FastAPI app: 3D web UI at /, JSON API under /api, docs at /docs."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.schemas import HealthResponse, JobSummary, SalaryRequest, SalaryResponse

logging.basicConfig(level=config.LOG_LEVEL, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("payscope")


@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info("Loading model...")
    from app.model import SalaryModel  # heavy import (sklearn) happens here, once

    app.state.model = SalaryModel(config.MODEL_PATH, config.METADATA_PATH, config.JOBS_PATH)
    log.info("Model ready (%d job titles).", len(app.state.model.jobs))
    yield
    app.state.model = None


app = FastAPI(
    title="PayScope - San Francisco Salary API",
    description="Estimates total yearly pay for a San Francisco city job title (2011-2014 public "
                "payroll, ~148k records) and shows the real pay range for that job.",
    version="1.0.0",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                   allow_methods=["GET", "POST"], allow_headers=["*"])


def _model(request: Request):
    model = getattr(request.app.state, "model", None)
    if model is None:
        raise HTTPException(status_code=503, detail="Model is not loaded yet")
    return model


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(config.STATIC_DIR / "index.html")


@app.get("/health", response_model=HealthResponse)
def health(request: Request):
    model = getattr(request.app.state, "model", None)
    return HealthResponse(
        app=config.APP_NAME,
        status="ok" if model else "loading",
        model_loaded=model is not None,
        model=model.metadata.get("model") if model else None,
        test_r2=model.metadata["test_metrics"]["r2"] if model else None,
    )


@app.get("/api/meta")
def meta(request: Request):
    """Model info, metrics vs baselines, city-wide stats and best-paid jobs."""
    return _model(request).metadata


@app.get("/api/jobs", response_model=list[JobSummary])
def jobs(request: Request, q: str = Query("", max_length=120), limit: int = Query(12, ge=1, le=50)):
    """Search job titles (substring + fuzzy). Empty query = most common jobs."""
    return _model(request).search(q, limit)


@app.post("/api/predict", response_model=SalaryResponse)
async def predict(body: SalaryRequest, request: Request):
    from app.model import UnknownJobError

    model = _model(request)
    try:
        return await run_in_threadpool(model.predict, body.job_title, body.year)
    except UnknownJobError as exc:
        return JSONResponse(status_code=404, content={
            "detail": f"Unknown job title: {exc.title!r}", "suggestions": exc.suggestions})
    except Exception as exc:
        log.exception("Prediction failed")
        raise HTTPException(status_code=500, detail="Prediction failed") from exc


app.mount("/static", StaticFiles(directory=config.STATIC_DIR), name="static")
