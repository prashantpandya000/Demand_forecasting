"""
Core training pipeline for DemandIQ.
Per-SKU: walk-forward CV, multi-model training, best model selection, SSE progress events.
"""

from __future__ import annotations

import asyncio
import datetime
import time
import traceback
from dataclasses import dataclass, field, asdict
from typing import Any, AsyncGenerator, Dict, List, Optional

import numpy as np
import pandas as pd

from ml.evaluation import compute_metrics, aggregate_metrics
from ml.models.base_model import BaseModel
from ml.models.statistical_models import (
    SimpleMovingAverage,
    ExponentialSmoothingModel,
    ARIMAModel,
    SARIMAModel,
    ProphetModel,
)
from ml.models.ml_models import (
    RandomForestModel,
    XGBoostModel,
    LightGBMModel,
    RidgeLassoModel,
)
from ml.models.ensemble_model import WeightedEnsemble


# ---------------------------------------------------------------------------
# Data classes
# ---------------------------------------------------------------------------

@dataclass
class SKUTrainResult:
    sku_id: str
    best_model_name: str
    best_metrics: Dict[str, Any]
    all_model_metrics: Dict[str, Dict[str, Any]]
    feature_importances: Optional[Dict[str, float]] = None
    train_rows: int = 0
    val_rows: int = 0
    error: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class TrainingConfig:
    horizon_months: int = 3
    selection_metric: str = "rmse"            # mae | rmse | mape | mase
    val_months: int = 3
    min_train_months: int = 12
    models: List[str] = field(default_factory=lambda: [
        "sma", "exp_smoothing", "arima", "sarima", "prophet",
        "random_forest", "xgboost", "lightgbm", "ridge_lasso", "ensemble",
    ])
    use_walk_forward_cv: bool = True
    cv_folds: int = 3
    date_col: str = "date"
    sku_col: str = "sku_id"
    qty_col: str = "sales_quantity"


# ---------------------------------------------------------------------------
# Model factory
# ---------------------------------------------------------------------------

def _build_models(config: TrainingConfig) -> List[BaseModel]:
    model_map = {
        "sma": SimpleMovingAverage(window=4),
        "exp_smoothing": ExponentialSmoothingModel(),
        "arima": ARIMAModel(),
        "sarima": SARIMAModel(),
        "prophet": ProphetModel(),
        "random_forest": RandomForestModel(n_estimators=100),
        "xgboost": XGBoostModel(n_estimators=200),
        "lightgbm": LightGBMModel(n_estimators=200),
        "ridge_lasso": RidgeLassoModel(),
    }
    selected = [
        model_map[name]
        for name in config.models
        if name in model_map
    ]
    return selected


# ---------------------------------------------------------------------------
# Walk-forward CV
# ---------------------------------------------------------------------------

def _walk_forward_cv(
    model_cls_factory,
    df_sku: pd.DataFrame,
    qty_col: str,
    date_col: str,
    n_folds: int = 3,
    val_size: int = 4,
) -> Dict[str, float]:
    """
    Walk-forward (expanding window) cross-validation.
    Returns averaged metrics across folds.
    """
    n = len(df_sku)
    min_train = max(12, val_size + 1)
    fold_metrics: List[Dict[str, float]] = []

    for fold in range(n_folds):
        val_end = n - fold * val_size
        val_start = val_end - val_size
        train_end = val_start

        if train_end < min_train or val_start < 0:
            break

        train_df = df_sku.iloc[:train_end]
        val_df = df_sku.iloc[val_start:val_end]

        if len(train_df) < min_train or len(val_df) == 0:
            break

        y_train = train_df[qty_col]
        X_train = train_df.drop(columns=[qty_col], errors="ignore")
        y_val = val_df[qty_col].values
        X_val = val_df.drop(columns=[qty_col], errors="ignore")

        try:
            model = model_cls_factory()
            model.fit(X_train, y_train)
            preds = model.predict(X_val)
            metrics = compute_metrics(y_val, preds)
            fold_metrics.append(metrics)
        except Exception:
            continue

    if fold_metrics:
        return aggregate_metrics(fold_metrics)
    return {"mae": np.inf, "rmse": np.inf, "mape": None, "r2": None, "bias": 0}


# ---------------------------------------------------------------------------
# SKU-level training
# ---------------------------------------------------------------------------

def _prepare_sku_data(
    df: pd.DataFrame,
    sku_id: str,
    config: TrainingConfig,
) -> Optional[pd.DataFrame]:
    """Filter and sort data for one SKU. Returns None if insufficient."""
    sku_df = df[df[config.sku_col] == sku_id].copy()
    sku_df[config.date_col] = pd.to_datetime(sku_df[config.date_col], errors="coerce")
    sku_df = sku_df.dropna(subset=[config.date_col]).sort_values(config.date_col).reset_index(drop=True)

    if len(sku_df) < 10:
        return None

    span_days = (sku_df[config.date_col].max() - sku_df[config.date_col].min()).days
    if span_days < config.min_train_months * 28:
        return None

    return sku_df


def _split_train_val(
    df: pd.DataFrame,
    config: TrainingConfig,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Split into train / validation by last N months."""
    if config.date_col in df.columns:
        max_date = df[config.date_col].max()
        val_start = max_date - pd.DateOffset(months=config.val_months)
        train_df = df[df[config.date_col] < val_start].copy()
        val_df = df[df[config.date_col] >= val_start].copy()
    else:
        split = max(1, len(df) - config.val_months * 4)
        train_df = df.iloc[:split].copy()
        val_df = df.iloc[split:].copy()
    return train_df, val_df


def _train_single_sku(
    df: pd.DataFrame,
    sku_id: str,
    models: List[BaseModel],
    config: TrainingConfig,
) -> SKUTrainResult:
    """Train all models on one SKU, return best model info."""
    sku_df = _prepare_sku_data(df, sku_id, config)
    if sku_df is None:
        return SKUTrainResult(
            sku_id=sku_id,
            best_model_name="SMA_4",
            best_metrics={},
            all_model_metrics={},
            error="Insufficient data",
        )

    train_df, val_df = _split_train_val(sku_df, config)
    if len(train_df) < 8 or len(val_df) == 0:
        return SKUTrainResult(
            sku_id=sku_id,
            best_model_name="SMA_4",
            best_metrics={},
            all_model_metrics={},
            error="Train/val split too small",
        )

    qty_col = config.qty_col
    date_col = config.date_col

    y_train = train_df[qty_col].fillna(0)
    X_train = train_df.drop(columns=[qty_col], errors="ignore")
    y_val = val_df[qty_col].fillna(0).values
    X_val = val_df.drop(columns=[qty_col], errors="ignore")

    model_metrics: Dict[str, Dict[str, Any]] = {}
    fitted_models: Dict[str, BaseModel] = {}
    model_mae_list: List[float] = []
    trained_model_list: List[BaseModel] = []

    for model in models:
        model_name = model.get_name()
        try:
            model.fit(X_train, y_train)
            preds = model.predict(X_val)
            metrics = compute_metrics(y_val, preds)
            model.set_metrics(metrics)
            model_metrics[model_name] = metrics
            fitted_models[model_name] = model
            mae_val = metrics.get("mae") or np.inf
            model_mae_list.append(float(mae_val))
            trained_model_list.append(model)
        except Exception as exc:
            model_metrics[model_name] = {"error": str(exc)}

    # Build ensemble from top-3 non-error models
    if len(trained_model_list) >= 2 and "ensemble" in config.models:
        try:
            ensemble = WeightedEnsemble(
                models=trained_model_list[:5],
                validation_maes=model_mae_list[:5],
            )
            ensemble.fit(X_train, y_train)
            ens_preds = ensemble.predict(X_val)
            ens_metrics = compute_metrics(y_val, ens_preds)
            ensemble.set_metrics(ens_metrics)
            model_metrics[ensemble.get_name()] = ens_metrics
            fitted_models[ensemble.get_name()] = ensemble
        except Exception as exc:
            model_metrics["WeightedEnsemble"] = {"error": str(exc)}

    # Select best model by chosen metric
    selection_metric = config.selection_metric
    best_name = None
    best_score = np.inf

    for name, mdict in model_metrics.items():
        if "error" in mdict:
            continue
        score = mdict.get(selection_metric)
        if score is None:
            continue
        if float(score) < best_score:
            best_score = float(score)
            best_name = name

    if best_name is None and fitted_models:
        best_name = list(fitted_models.keys())[0]
    elif best_name is None:
        best_name = "SMA_4"

    best_metrics = model_metrics.get(best_name, {})
    feature_importances = None
    if best_name in fitted_models:
        feature_importances = fitted_models[best_name].get_feature_importances()

    return SKUTrainResult(
        sku_id=sku_id,
        best_model_name=best_name,
        best_metrics=best_metrics,
        all_model_metrics=model_metrics,
        feature_importances=feature_importances,
        train_rows=len(train_df),
        val_rows=len(val_df),
    )


# ---------------------------------------------------------------------------
# Async SSE training runner
# ---------------------------------------------------------------------------

async def run_training_stream(
    df: pd.DataFrame,
    config: TrainingConfig,
) -> AsyncGenerator[Dict[str, Any], None]:
    """
    Async generator that yields SSE-compatible event dicts during training.

    Each event:
      {event: "progress", data: {sku_id, model_name, status, progress_pct, current_metric}}

    Final event:
      {event: "complete", data: {sku_results, model_distribution, overall_metrics}}
    """
    sku_col = config.sku_col
    skus = df[sku_col].dropna().unique().tolist() if sku_col in df.columns else []
    total_skus = len(skus)

    if total_skus == 0:
        yield {"event": "error", "data": {"message": "No SKUs found in data."}}
        return

    models_template = _build_models(config)
    all_sku_results: Dict[str, SKUTrainResult] = {}
    model_win_counts: Dict[str, int] = {}

    for idx, sku_id in enumerate(skus):
        # Rebuild fresh model instances for each SKU
        sku_models = _build_models(config)

        yield {
            "event": "progress",
            "data": {
                "sku_id": str(sku_id),
                "model_name": "starting",
                "status": "training",
                "progress_pct": round(idx / total_skus * 100, 1),
                "current_metric": None,
            },
        }

        # Yield control to event loop
        await asyncio.sleep(0)

        try:
            result = _train_single_sku(df, sku_id, sku_models, config)
        except Exception as exc:
            result = SKUTrainResult(
                sku_id=str(sku_id),
                best_model_name="SMA_4",
                best_metrics={},
                all_model_metrics={},
                error=traceback.format_exc(),
            )

        all_sku_results[str(sku_id)] = result

        if result.error is None:
            win_model = result.best_model_name
            model_win_counts[win_model] = model_win_counts.get(win_model, 0) + 1

        best_rmse = result.best_metrics.get("rmse") if result.best_metrics else None

        yield {
            "event": "progress",
            "data": {
                "sku_id": str(sku_id),
                "model_name": result.best_model_name,
                "status": "done" if not result.error else "error",
                "progress_pct": round((idx + 1) / total_skus * 100, 1),
                "current_metric": best_rmse,
            },
        }

        await asyncio.sleep(0)

    # Overall aggregate metrics
    all_best_metrics = [
        r.best_metrics for r in all_sku_results.values()
        if r.best_metrics and not r.error
    ]
    overall_metrics = aggregate_metrics(all_best_metrics) if all_best_metrics else {}

    sku_result_dicts = {
        sku_id: result.to_dict()
        for sku_id, result in all_sku_results.items()
    }

    yield {
        "event": "complete",
        "data": {
            "status": "complete",
            "total_skus": total_skus,
            "trained_skus": len([r for r in all_sku_results.values() if not r.error]),
            "sku_results": sku_result_dicts,
            "model_distribution": model_win_counts,
            "overall_metrics": overall_metrics,
        },
    }


def run_training_sync(
    df: pd.DataFrame,
    config: TrainingConfig,
) -> Dict[str, Any]:
    """
    Synchronous wrapper for training (used outside SSE context).
    Returns the final completion payload.
    """
    loop = asyncio.new_event_loop()
    last_event = None

    async def _collect():
        nonlocal last_event
        async for event in run_training_stream(df, config):
            last_event = event

    loop.run_until_complete(_collect())
    loop.close()

    if last_event and last_event.get("event") == "complete":
        return last_event["data"]
    return {"status": "error", "detail": "Training produced no complete event."}
