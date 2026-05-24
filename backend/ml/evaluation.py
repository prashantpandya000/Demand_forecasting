"""
Model evaluation metrics for DemandIQ.
Computes MAE, MSE, RMSE, MAPE, MASE, R², WAPE, Bias with safe zero-division handling.
"""

from __future__ import annotations

from typing import Dict, Optional

import numpy as np


def compute_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_naive: Optional[np.ndarray] = None,
    eps: float = 1e-8,
) -> Dict[str, float]:
    """
    Compute all forecast accuracy metrics.

    Parameters
    ----------
    y_true : np.ndarray
        Actual observed values.
    y_pred : np.ndarray
        Forecasted/predicted values.
    y_naive : np.ndarray, optional
        Naive forecast (e.g., seasonal naive) used as MASE denominator.
        If None, the in-sample mean absolute difference is used as denominator.
    eps : float
        Small constant to prevent division by zero.

    Returns
    -------
    dict with keys: mae, mse, rmse, mape, mase, r2, wape, bias
    """
    y_true = np.asarray(y_true, dtype=float).flatten()
    y_pred = np.asarray(y_pred, dtype=float).flatten()

    # Align lengths
    n = min(len(y_true), len(y_pred))
    y_true = y_true[:n]
    y_pred = y_pred[:n]

    errors = y_true - y_pred
    abs_errors = np.abs(errors)

    # MAE
    mae = float(np.mean(abs_errors))

    # MSE
    mse = float(np.mean(errors ** 2))

    # RMSE
    rmse = float(np.sqrt(mse))

    # MAPE — exclude zeros in denominator
    nonzero_mask = np.abs(y_true) > eps
    if nonzero_mask.sum() > 0:
        mape = float(
            np.mean(np.abs(errors[nonzero_mask]) / np.abs(y_true[nonzero_mask])) * 100
        )
    else:
        mape = float("nan")

    # MASE — Mean Absolute Scaled Error
    if y_naive is not None:
        y_naive = np.asarray(y_naive, dtype=float).flatten()[:n]
        naive_mae = float(np.mean(np.abs(y_true - y_naive)))
    else:
        # Use naive seasonal (lag-1) difference as scale
        if n > 1:
            naive_mae = float(np.mean(np.abs(np.diff(y_true))))
        else:
            naive_mae = 0.0

    if naive_mae > eps:
        mase = mae / naive_mae
    else:
        mase = float("nan")

    # R²
    ss_res = float(np.sum(errors ** 2))
    ss_tot = float(np.sum((y_true - np.mean(y_true)) ** 2))
    if ss_tot > eps:
        r2 = 1.0 - ss_res / ss_tot
    else:
        r2 = float("nan")

    # WAPE — Weighted Absolute Percentage Error = sum(|errors|) / sum(y_true)
    total_actual = float(np.sum(np.abs(y_true)))
    if total_actual > eps:
        wape = float(np.sum(abs_errors) / total_actual * 100)
    else:
        wape = float("nan")

    # Bias — mean signed error (positive = over-forecast)
    bias = float(np.mean(errors))

    return {
        "mae": round(mae, 4),
        "mse": round(mse, 4),
        "rmse": round(rmse, 4),
        "mape": round(mape, 4) if not np.isnan(mape) else None,
        "mase": round(mase, 4) if not np.isnan(mase) else None,
        "r2": round(r2, 4) if not np.isnan(r2) else None,
        "wape": round(wape, 4) if not np.isnan(wape) else None,
        "bias": round(bias, 4),
    }


def aggregate_metrics(metric_list: list[Dict[str, float]]) -> Dict[str, float]:
    """Average a list of metric dicts (e.g., across SKUs)."""
    if not metric_list:
        return {}
    keys = metric_list[0].keys()
    result = {}
    for k in keys:
        vals = [m[k] for m in metric_list if m.get(k) is not None]
        result[k] = round(float(np.mean(vals)), 4) if vals else None
    return result
