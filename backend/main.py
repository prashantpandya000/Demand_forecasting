"""
DemandIQ — FastAPI application entry point.
Mounts all routers, configures CORS, initializes the SQLite database.
"""

from __future__ import annotations

import os
import sys
import logging
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

# ---------------------------------------------------------------------------
# Environment
# ---------------------------------------------------------------------------
load_dotenv()

# Ensure the backend directory is on the Python path so relative imports work
_backend_dir = os.path.dirname(os.path.abspath(__file__))
if _backend_dir not in sys.path:
    sys.path.insert(0, _backend_dir)

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("demandiq")

# ---------------------------------------------------------------------------
# Startup / shutdown lifecycle
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize database tables on startup."""
    logger.info("DemandIQ startup — initialising database …")
    try:
        from database.connection import init_db
        await init_db()
        logger.info("Database initialised successfully.")
    except Exception as exc:
        logger.error(f"Database init failed: {exc}")
    yield
    logger.info("DemandIQ shutdown.")


# ---------------------------------------------------------------------------
# App factory
# ---------------------------------------------------------------------------

app = FastAPI(
    title="DemandIQ",
    description="Production-grade demand forecasting platform API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Type", "X-Session-ID"],
)

# ---------------------------------------------------------------------------
# Router registration
# ---------------------------------------------------------------------------

def _register_routers():
    from api.routes.upload import router as upload_router
    from api.routes.clean import router as clean_router
    from api.routes.features import router as features_router
    from api.routes.train import router as train_router
    from api.routes.forecast import router as forecast_router
    from api.routes.analytics import router as analytics_router

    app.include_router(upload_router)
    app.include_router(clean_router)
    app.include_router(features_router)
    app.include_router(train_router)
    app.include_router(forecast_router)
    app.include_router(analytics_router)
    logger.info("All routers registered.")


_register_routers()

# ---------------------------------------------------------------------------
# Static files — serve sample_data/ so frontend can download the CSV template
# ---------------------------------------------------------------------------

_sample_data_dir = os.path.join(os.path.dirname(_backend_dir), "sample_data")
if os.path.isdir(_sample_data_dir):
    app.mount("/sample_data", StaticFiles(directory=_sample_data_dir), name="sample_data")

# ---------------------------------------------------------------------------
# Health check
# ---------------------------------------------------------------------------

@app.get("/health", tags=["system"])
async def health_check():
    """Basic health endpoint for load-balancer / container probes."""
    return JSONResponse({"status": "ok", "service": "DemandIQ", "version": "1.0.0"})


@app.get("/", tags=["system"])
async def root():
    return JSONResponse({
        "message": "Welcome to DemandIQ API",
        "docs": "/docs",
        "health": "/health",
    })


# ---------------------------------------------------------------------------
# Dev server entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", 8000)),
        reload=os.getenv("RELOAD", "true").lower() == "true",
        log_level="info",
    )
