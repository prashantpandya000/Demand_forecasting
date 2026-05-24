"""
Forecast API routes.
GET  /api/forecast/{sku_id}?horizon=3&session_id=xxx
GET  /api/forecast/all?horizon=3&session_id=xxx&aggregate_by=month
POST /api/refresh  → ingest new actuals, retrain, regenerate
"""

from __future__ import annotations

from io import BytesIO
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from ml.forecast import generate_sku_forecast, generate_all_forecasts
from ml.training import TrainingConfig, run_training_sync
from ml.models.statistical_models import SimpleMovingAverage
from api.routes.upload import session_store
from api.routes.clean import _get_canonical_df
from ingestion.parser import parse_file
from ingestion.schema_detector import apply_column_mapping, detect_schema

router = APIRouter(prefix="/api", tags=["forecast"])


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class ForecastRecord(BaseModel):
    date: str
    value: float
    ci_80_lo: float
    ci_80_hi: float
    ci_95_lo: float
    ci_95_hi: float
    baseline: float
    trend: float
    seasonality: float
    event_lift: float


class SKUForecastResponse(BaseModel):
    sku_id: str
    horizon_months: int
    freq: str
    model_used: str
    last_actual_date: str
    forecast: List[ForecastRecord]
    total_forecast: float
    residual_std: float


class AggregatedForecastEntry(BaseModel):
    date: str
    total_value: float
    ci_80_lo: float
    ci_80_hi: float
    sku_count: int


class AllForecastsResponse(BaseModel):
    total_skus: int
    horizon_months: int
    skus: Dict[str, Any]
    aggregated: Optional[List[AggregatedForecastEntry]]


class RefreshResponse(BaseModel):
    session_id: str
    message: str
    new_rows_added: int
    total_rows: int
    retraining_triggered: bool


# ---------------------------------------------------------------------------
# Helper: retrieve or train best models
# ---------------------------------------------------------------------------

def _get_or_build_models(
    session: Dict[str, Any],
    sku_ids: List[str],
    df: pd.DataFrame,
    horizon_months: int,
    date_col: str,
    sku_col: str,
    qty_col: str,
) -> Dict[str, Any]:
    """
    Return {sku_id: fitted_model} dict.
    Uses cached fitted_models from session if available; otherwise falls back to SMA.
    """
    fitted_models: Dict[str, Any] = session.get("fitted_models") or {}

    result = {}
    for sku_id in sku_ids:
        if sku_id in fitted_models:
            result[sku_id] = fitted_models[sku_id]
        else:
            # Fallback: fit a simple SMA on this SKU
            sku_df = df[df[sku_col] == sku_id].copy() if sku_col in df.columns else df.copy()
            sku_df = sku_df.sort_values(date_col) if date_col in sku_df.columns else sku_df
            y = sku_df[qty_col].fillna(0) if qty_col in sku_df.columns else pd.Series([0.0])
            X = sku_df.drop(columns=[qty_col], errors="ignore")
            model = SimpleMovingAverage(window=4)
            try:
                model.fit(X, y)
            except Exception:
                pass
            result[sku_id] = model
    return result


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/forecast/{sku_id}", response_model=SKUForecastResponse)
async def forecast_sku(
    sku_id: str,
    session_id: str = Query(...),
    horizon: int = Query(3, ge=1, le=24),
):
    """Generate forecast for a single SKU."""
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = (
        session.get("featured_df")
        or session.get("cleaned_df")
        or _get_canonical_df(session)
    )
    if df is None:
        raise HTTPException(status_code=400, detail="No data in session.")

    date_col, sku_col, qty_col = "date", "sku_id", "sales_quantity"

    sku_ids_available = (
        df[sku_col].astype(str).unique().tolist() if sku_col in df.columns else []
    )
    if sku_id not in sku_ids_available and str(sku_id) not in sku_ids_available:
        raise HTTPException(status_code=404, detail=f"SKU '{sku_id}' not found in session.")

    model_map = _get_or_build_models(
        session, [sku_id], df, horizon, date_col, sku_col, qty_col
    )
    model = model_map[sku_id]

    result = generate_sku_forecast(
        df=df,
        sku_id=sku_id,
        model=model,
        horizon_months=horizon,
        date_col=date_col,
        sku_col=sku_col,
        qty_col=qty_col,
    )

    if "error" in result:
        raise HTTPException(status_code=422, detail=result["error"])

    return SKUForecastResponse(**result)


@router.get("/forecast/all", response_model=AllForecastsResponse)
async def forecast_all(
    session_id: str = Query(...),
    horizon: int = Query(3, ge=1, le=24),
    aggregate_by: Optional[str] = Query(None, regex="^(month|week)$"),
):
    """Generate forecasts for all SKUs."""
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = (
        session.get("featured_df")
        or session.get("cleaned_df")
        or _get_canonical_df(session)
    )
    if df is None:
        raise HTTPException(status_code=400, detail="No data in session.")

    date_col, sku_col, qty_col = "date", "sku_id", "sales_quantity"

    sku_ids = (
        df[sku_col].astype(str).unique().tolist() if sku_col in df.columns else []
    )
    if not sku_ids:
        raise HTTPException(status_code=400, detail="No SKUs found.")

    model_map = _get_or_build_models(
        session, sku_ids, df, horizon, date_col, sku_col, qty_col
    )

    result = generate_all_forecasts(
        df=df,
        sku_model_map=model_map,
        horizon_months=horizon,
        date_col=date_col,
        sku_col=sku_col,
        qty_col=qty_col,
        aggregate_by=aggregate_by,
    )

    agg_list = None
    if result.get("aggregated"):
        agg_list = [AggregatedForecastEntry(**r) for r in result["aggregated"]]

    return AllForecastsResponse(
        total_skus=result["total_skus"],
        horizon_months=result["horizon_months"],
        skus=result["skus"],
        aggregated=agg_list,
    )


@router.post("/refresh", response_model=RefreshResponse)
async def refresh_forecasts(
    session_id: str = Query(...),
    retrain: bool = Query(True),
    file: UploadFile = File(...),
):
    """
    Ingest new actuals CSV/Excel into an existing session,
    optionally retrain models, and regenerate forecasts.
    """
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        new_df, _ = parse_file(raw, file.filename or "update.csv")
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"File parsing failed: {exc}")

    # Apply same column mapping
    mapping = session.get("column_mapping", {})
    if mapping:
        schema_result = detect_schema(new_df)
        new_df = apply_column_mapping(new_df, schema_result["column_mapping"])

    existing_df: pd.DataFrame = (
        session.get("cleaned_df") or _get_canonical_df(session)
    )
    combined_df = pd.concat([existing_df, new_df], ignore_index=True)
    combined_df = combined_df.drop_duplicates().reset_index(drop=True)

    new_rows = len(combined_df) - len(existing_df)
    session["cleaned_df"] = combined_df
    session["featured_df"] = None  # Invalidate

    if retrain:
        config = TrainingConfig(
            horizon_months=3,
            date_col="date",
            sku_col="sku_id",
            qty_col="sales_quantity",
        )
        try:
            result = run_training_sync(combined_df, config)
            session["training_result"] = result
        except Exception as exc:
            retrain = False

    return RefreshResponse(
        session_id=session_id,
        message="Data refreshed successfully." + (" Retraining complete." if retrain else ""),
        new_rows_added=max(0, new_rows),
        total_rows=len(combined_df),
        retraining_triggered=retrain,
    )
