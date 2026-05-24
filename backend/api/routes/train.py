"""
Training API route.
POST /api/train → SSE stream of training progress + final results.
"""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

from ml.training import TrainingConfig, run_training_stream
from api.routes.upload import session_store
from api.routes.clean import _get_canonical_df

router = APIRouter(prefix="/api", tags=["train"])


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class TrainRequest(BaseModel):
    session_id: str
    # Accept both naming conventions (frontend sends horizon/metric)
    horizon_months: Optional[int] = None
    horizon: Optional[int] = None          # alias used by frontend
    selection_metric: Optional[str] = None
    metric: Optional[str] = None           # alias used by frontend
    val_months: Optional[int] = 3
    models: Optional[List[str]] = None
    use_walk_forward_cv: Optional[bool] = True
    date_col: Optional[str] = "date"
    sku_col: Optional[str] = "sku_id"
    qty_col: Optional[str] = "sales_quantity"

    @property
    def resolved_horizon(self) -> int:
        return self.horizon_months or self.horizon or 3

    @property
    def resolved_metric(self) -> str:
        return (self.selection_metric or self.metric or "rmse").lower()


# ---------------------------------------------------------------------------
# Route
# ---------------------------------------------------------------------------

@router.post("/train")
async def train_models(request: TrainRequest):
    """
    Stream training progress as Server-Sent Events.

    Progress events → data: {type, sku_id, model, status, progress, metric_value, message}
    Complete event  → data: {type:"complete", result: TrainingResult}
    """
    session = session_store.get(request.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    # Prefer featured_df > cleaned_df > raw df
    df = (
        session.get("featured_df")
        or session.get("cleaned_df")
        or _get_canonical_df(session)
    )
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data available for training.")

    default_models = [
        "sma", "exp_smoothing", "arima", "sarima", "prophet",
        "random_forest", "xgboost", "lightgbm", "ridge_lasso", "ensemble",
    ]

    # Normalize model names from frontend (may be display names)
    model_name_map = {
        "sma": "sma", "simple moving average": "sma",
        "holt-winters": "exp_smoothing", "holt winters": "exp_smoothing", "exp_smoothing": "exp_smoothing",
        "arima": "arima",
        "sarima": "sarima",
        "prophet": "prophet",
        "random forest": "random_forest", "random_forest": "random_forest",
        "xgboost": "xgboost",
        "lightgbm": "lightgbm",
        "ridge": "ridge_lasso", "lasso": "ridge_lasso", "ridge_lasso": "ridge_lasso",
        "ensemble": "ensemble",
    }

    raw_models = request.models or default_models
    normalized_models = list({
        model_name_map.get(m.lower(), m.lower())
        for m in raw_models
    })

    config = TrainingConfig(
        horizon_months=request.resolved_horizon,
        selection_metric=request.resolved_metric,
        val_months=request.val_months or 3,
        models=normalized_models,
        use_walk_forward_cv=request.use_walk_forward_cv if request.use_walk_forward_cv is not None else True,
        date_col=request.date_col or "date",
        sku_col=request.sku_col or "sku_id",
        qty_col=request.qty_col or "sales_quantity",
    )

    async def event_generator():
        import time
        t_start = time.time()
        async for event in run_training_stream(df, config):
            raw_event_type = event.get("event", "message")
            data = event.get("data", {})

            # Translate backend event format → frontend TrainingProgressEvent format
            if raw_event_type == "progress":
                status = data.get("status", "training")
                # Map to frontend event types
                if status == "training" and data.get("model_name") == "starting":
                    fe_type = "sku_start"
                elif status == "done":
                    fe_type = "sku_done"
                elif status == "error":
                    fe_type = "error"
                else:
                    fe_type = "progress"

                payload = {
                    "type": fe_type,
                    "sku_id": data.get("sku_id"),
                    "model": data.get("model_name"),
                    "progress": data.get("progress_pct"),
                    "metric_value": data.get("current_metric"),
                    "metric_name": config.selection_metric,
                    "message": f"SKU {data.get('sku_id')}: {data.get('model_name')} — {status}",
                }

            elif raw_event_type == "complete":
                # Reshape to match frontend TrainingResult interface
                total_skus = data.get("total_skus", 0)
                trained_skus = data.get("trained_skus", 0)
                sku_results_raw = data.get("sku_results", {})
                model_dist_raw = data.get("model_distribution", {})
                overall_metrics = data.get("overall_metrics", {})
                elapsed = time.time() - t_start

                # Reshape sku_results: dict → list of SKUResult
                sku_results_list = []
                for sku_id, res in sku_results_raw.items():
                    bm = res.get("best_metrics", {}) or {}
                    sku_results_list.append({
                        "sku_id": sku_id,
                        "best_model": res.get("best_model_name", "unknown"),
                        "metrics": {
                            "mae": bm.get("mae", 0),
                            "rmse": bm.get("rmse", 0),
                            "mape": bm.get("mape", 0),
                            "r2": bm.get("r2", 0),
                        },
                        "training_time_ms": 0,
                    })

                # Sort by RMSE for leaderboard
                sorted_by_rmse = sorted(
                    [r for r in sku_results_list if r["metrics"]["rmse"] > 0],
                    key=lambda x: x["metrics"]["rmse"]
                )
                top_performers = sorted_by_rmse[:5]
                hardest_skus = sorted_by_rmse[-5:] if len(sorted_by_rmse) > 5 else []

                # Reshape model_distribution: {model: count} → list
                total_wins = sum(model_dist_raw.values()) or 1
                model_dist_list = [
                    {
                        "model": model,
                        "count": count,
                        "percentage": round(count / total_wins * 100, 1),
                    }
                    for model, count in sorted(model_dist_raw.items(), key=lambda x: -x[1])
                ]

                training_result = {
                    "session_id": request.session_id,
                    "total_skus": total_skus,
                    "successful_skus": trained_skus,
                    "failed_skus": total_skus - trained_skus,
                    "avg_metrics": {
                        "mae": overall_metrics.get("mae", 0),
                        "rmse": overall_metrics.get("rmse", 0),
                        "mape": overall_metrics.get("mape", 0),
                        "r2": overall_metrics.get("r2", 0),
                    },
                    "model_distribution": model_dist_list,
                    "sku_results": sku_results_list,
                    "top_performers": top_performers,
                    "hardest_skus": hardest_skus,
                    "training_duration_s": round(elapsed, 1),
                }

                # Store in session for analytics endpoints
                session["training_result"] = training_result
                session["sku_results_raw"] = sku_results_raw

                payload = {
                    "type": "complete",
                    "progress": 100,
                    "message": f"Training complete — {trained_skus}/{total_skus} SKUs trained",
                    "result": training_result,
                }

            elif raw_event_type == "error":
                payload = {
                    "type": "error",
                    "message": data.get("message", "Training error"),
                }

            else:
                payload = {"type": "message", **data}

            yield {"event": "message", "data": json.dumps(payload)}

    return EventSourceResponse(event_generator())
