"""
Forecast generation for DemandIQ.
Produces point forecasts + 80% CI + 95% CI per SKU, with decomposition.
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from ml.models.base_model import BaseModel
from ml.models.statistical_models import (
    SimpleMovingAverage,
    ExponentialSmoothingModel,
    ProphetModel,
)


# ---------------------------------------------------------------------------
# Confidence interval helpers
# ---------------------------------------------------------------------------

def _bootstrap_ci(
    preds: np.ndarray,
    residual_std: float,
    ci_80: float = 1.282,
    ci_95: float = 1.960,
) -> Dict[str, np.ndarray]:
    """Compute CI bands from residual standard deviation."""
    lo_80 = np.maximum(preds - ci_80 * residual_std, 0)
    hi_80 = preds + ci_80 * residual_std
    lo_95 = np.maximum(preds - ci_95 * residual_std, 0)
    hi_95 = preds + ci_95 * residual_std
    return {
        "ci_80_lo": lo_80,
        "ci_80_hi": hi_80,
        "ci_95_lo": lo_95,
        "ci_95_hi": hi_95,
    }


def _estimate_residual_std(
    model: BaseModel,
    X_train: pd.DataFrame,
    y_train: pd.Series,
) -> float:
    """Estimate residual std by predicting on training data."""
    try:
        preds = model.predict(X_train)
        resids = y_train.values[:len(preds)] - preds
        return float(np.std(resids)) + 1e-6
    except Exception:
        return float(y_train.std()) + 1e-6


# ---------------------------------------------------------------------------
# Forecast date generation
# ---------------------------------------------------------------------------

def _generate_future_dates(
    last_date: pd.Timestamp,
    horizon_months: int,
    freq: str = "W",
) -> pd.DatetimeIndex:
    """Generate future dates for the forecast horizon."""
    if freq == "W":
        periods = horizon_months * 4
        return pd.date_range(
            start=last_date + pd.Timedelta(weeks=1),
            periods=periods,
            freq="W-MON",
        )
    elif freq == "M":
        return pd.date_range(
            start=last_date + pd.DateOffset(months=1),
            periods=horizon_months,
            freq="MS",
        )
    else:
        periods = horizon_months * 30
        return pd.date_range(
            start=last_date + pd.Timedelta(days=1),
            periods=periods,
            freq="D",
        )


def _infer_freq(df: pd.DataFrame, date_col: str) -> str:
    """Infer data frequency from median gap between records."""
    dates = pd.to_datetime(df[date_col]).sort_values()
    if len(dates) < 2:
        return "W"
    median_gap = dates.diff().dropna().median().days
    if median_gap >= 25:
        return "M"
    elif median_gap >= 5:
        return "W"
    return "D"


# ---------------------------------------------------------------------------
# Decompose forecast
# ---------------------------------------------------------------------------

def _decompose_forecast(
    df_sku: pd.DataFrame,
    future_dates: pd.DatetimeIndex,
    qty_col: str,
    preds: np.ndarray,
) -> Dict[str, List[float]]:
    """
    Decompose forecast into baseline, trend, seasonality, event_lift components.
    Uses simple regression-based trend + seasonal indices.
    """
    y = df_sku[qty_col].fillna(0).values.astype(float)
    n = len(y)

    # Baseline: overall mean
    baseline = float(np.mean(y))

    # Trend: simple linear regression slope
    if n > 1:
        x = np.arange(n)
        slope = np.polyfit(x, y, 1)[0]
    else:
        slope = 0.0

    # Seasonal indices (monthly, period=12)
    try:
        monthly_means = df_sku.groupby(
            pd.to_datetime(df_sku["date"]).dt.month
        )[qty_col].mean().to_dict() if "date" in df_sku.columns else {}
    except Exception:
        monthly_means = {}

    n_future = len(preds)
    component_baseline = []
    component_trend = []
    component_seasonality = []
    component_event_lift = []

    for i, (dt, pred) in enumerate(zip(future_dates, preds)):
        bl = max(baseline, 0.0)
        tr = slope * (n + i)
        month = dt.month
        seasonal_mean = monthly_means.get(month, baseline) if baseline > 0 else 0
        seasonality = max(seasonal_mean - baseline, -baseline)
        # Event lift heuristic: flag IPL/holiday boost
        ipl_boost = 0.0
        if 3 <= month <= 5:
            ipl_boost = bl * 0.05
        holiday_boost = 0.0  # Could be enriched from flag columns
        event_lift = ipl_boost + holiday_boost
        component_baseline.append(round(bl, 2))
        component_trend.append(round(tr, 4))
        component_seasonality.append(round(seasonality, 4))
        component_event_lift.append(round(event_lift, 4))

    return {
        "baseline": component_baseline,
        "trend": component_trend,
        "seasonality": component_seasonality,
        "event_lift": component_event_lift,
    }


# ---------------------------------------------------------------------------
# Main forecast function
# ---------------------------------------------------------------------------

def generate_sku_forecast(
    df: pd.DataFrame,
    sku_id: str,
    model: BaseModel,
    horizon_months: int = 3,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
) -> Dict[str, Any]:
    """
    Generate horizon-month forecast for a single SKU.

    Returns
    -------
    {
        sku_id, horizon_months, freq,
        forecast: [{date, value, ci_80_lo, ci_80_hi, ci_95_lo, ci_95_hi,
                    baseline, trend, seasonality, event_lift}],
        total_forecast
    }
    """
    # Filter + sort SKU data
    sku_df = df[df[sku_col] == sku_id].copy() if sku_col in df.columns else df.copy()
    sku_df[date_col] = pd.to_datetime(sku_df[date_col], errors="coerce")
    sku_df = sku_df.dropna(subset=[date_col]).sort_values(date_col).reset_index(drop=True)

    if len(sku_df) == 0:
        return {"sku_id": sku_id, "error": "No data for SKU."}

    freq = _infer_freq(sku_df, date_col)
    last_date = sku_df[date_col].max()
    future_dates = _generate_future_dates(last_date, horizon_months, freq)
    n_future = len(future_dates)

    # Build feature-aligned future DataFrame (fill with last known values or zeros)
    feature_cols = [c for c in sku_df.columns if c not in [date_col, sku_col, qty_col]]
    X_last = sku_df[feature_cols].iloc[[-1]] if feature_cols else pd.DataFrame([{}])

    # Build future X by repeating last row and updating temporal features
    future_rows = []
    for dt in future_dates:
        row = X_last.iloc[0].to_dict() if len(X_last) > 0 else {}
        # Update temporal features
        row["day_of_week"] = dt.dayofweek
        row["day_of_month"] = dt.day
        row["week_of_month"] = (dt.day - 1) // 7 + 1
        row["week_of_year"] = dt.isocalendar()[1]
        row["month"] = dt.month
        row["quarter"] = dt.quarter
        row["year"] = dt.year
        row["is_weekend"] = int(dt.dayofweek >= 5)
        row["is_month_start"] = int(dt.day == 1)
        row["is_month_end"] = int((dt + pd.Timedelta(days=1)).day == 1)
        row["month_sin"] = np.sin(2 * np.pi * dt.month / 12)
        row["month_cos"] = np.cos(2 * np.pi * dt.month / 12)
        row["week_of_year_sin"] = np.sin(2 * np.pi * int(dt.isocalendar()[1]) / 52)
        row["week_of_year_cos"] = np.cos(2 * np.pi * int(dt.isocalendar()[1]) / 52)
        row["ipl_week_flag"] = int(3 <= dt.month <= 5 and not (dt.month == 3 and dt.day < 22))
        row["covid_flag"] = 0
        row["holiday_flag"] = 0
        row["election_week_flag"] = 0
        row[date_col] = dt
        future_rows.append(row)

    X_future = pd.DataFrame(future_rows)

    # Estimate residual std from training data
    y_train = sku_df[qty_col].fillna(0)
    X_train = sku_df.drop(columns=[qty_col], errors="ignore")
    residual_std = _estimate_residual_std(model, X_train, y_train)

    # Generate predictions
    try:
        preds = model.predict(X_future)
        preds = np.maximum(np.array(preds[:n_future]), 0)
    except Exception as exc:
        # Fallback: repeat last known value
        last_val = float(y_train.iloc[-1]) if len(y_train) > 0 else 0.0
        preds = np.full(n_future, last_val)

    ci = _bootstrap_ci(preds, residual_std)
    decomp = _decompose_forecast(sku_df, future_dates, qty_col, preds)

    forecast_records = []
    for i, dt in enumerate(future_dates):
        forecast_records.append({
            "date": dt.strftime("%Y-%m-%d"),
            "value": round(float(preds[i]), 4),
            "ci_80_lo": round(float(ci["ci_80_lo"][i]), 4),
            "ci_80_hi": round(float(ci["ci_80_hi"][i]), 4),
            "ci_95_lo": round(float(ci["ci_95_lo"][i]), 4),
            "ci_95_hi": round(float(ci["ci_95_hi"][i]), 4),
            "baseline": decomp["baseline"][i],
            "trend": decomp["trend"][i],
            "seasonality": decomp["seasonality"][i],
            "event_lift": decomp["event_lift"][i],
        })

    return {
        "sku_id": sku_id,
        "horizon_months": horizon_months,
        "freq": freq,
        "model_used": model.get_name(),
        "last_actual_date": last_date.strftime("%Y-%m-%d"),
        "forecast": forecast_records,
        "total_forecast": round(float(preds.sum()), 2),
        "residual_std": round(residual_std, 4),
    }


def generate_all_forecasts(
    df: pd.DataFrame,
    sku_model_map: Dict[str, BaseModel],
    horizon_months: int = 3,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
    aggregate_by: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Generate forecasts for all SKUs.

    Parameters
    ----------
    sku_model_map : {sku_id: fitted BaseModel}
    aggregate_by : 'month' | 'week' | None — aggregate forecasts to this level

    Returns
    -------
    {
        skus: {sku_id: forecast_payload},
        aggregated: [{date, total_value, ...}] (if aggregate_by set),
        total_skus: int,
        horizon_months: int,
    }
    """
    sku_forecasts: Dict[str, Any] = {}
    for sku_id, model in sku_model_map.items():
        sku_forecasts[sku_id] = generate_sku_forecast(
            df=df,
            sku_id=sku_id,
            model=model,
            horizon_months=horizon_months,
            date_col=date_col,
            sku_col=sku_col,
            qty_col=qty_col,
        )

    aggregated = None
    if aggregate_by in ("month", "week"):
        all_records: List[Dict[str, Any]] = []
        for sku_id, payload in sku_forecasts.items():
            if "forecast" not in payload:
                continue
            for rec in payload["forecast"]:
                all_records.append(
                    {
                        "date": rec["date"],
                        "sku_id": sku_id,
                        "value": rec["value"],
                        "ci_80_lo": rec["ci_80_lo"],
                        "ci_80_hi": rec["ci_80_hi"],
                    }
                )
        if all_records:
            agg_df = pd.DataFrame(all_records)
            agg_df["date"] = pd.to_datetime(agg_df["date"])
            if aggregate_by == "month":
                agg_df["period"] = agg_df["date"].dt.to_period("M").astype(str)
            else:
                agg_df["period"] = agg_df["date"].dt.to_period("W").astype(str)
            agg = (
                agg_df.groupby("period")
                .agg(
                    total_value=("value", "sum"),
                    ci_80_lo=("ci_80_lo", "sum"),
                    ci_80_hi=("ci_80_hi", "sum"),
                    sku_count=("sku_id", "nunique"),
                )
                .reset_index()
                .rename(columns={"period": "date"})
                .sort_values("date")
                .to_dict(orient="records")
            )
            aggregated = agg

    return {
        "skus": sku_forecasts,
        "aggregated": aggregated,
        "total_skus": len(sku_forecasts),
        "horizon_months": horizon_months,
    }
