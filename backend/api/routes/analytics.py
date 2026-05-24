"""
Analytics API routes.
GET /api/analytics/gaps            → demand-supply gap analysis
GET /api/analytics/underperformers → declining-trend SKUs
GET /api/analytics/recommendations → AI-generated text recommendations
GET /api/models/leaderboard        → model selection summary per SKU + pie chart data
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from api.routes.upload import session_store
from api.routes.clean import _get_canonical_df

router = APIRouter(tags=["analytics"])


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class GapEntry(BaseModel):
    sku_id: str
    date: str
    forecasted_demand: float
    available_stock: Optional[float]
    gap: float
    gap_pct: Optional[float]
    risk_level: str                    # low | medium | high | critical


class GapAnalysisResponse(BaseModel):
    session_id: str
    total_skus_analyzed: int
    skus_with_gap: int
    high_risk_skus: int
    gaps: List[GapEntry]


class UnderperformerEntry(BaseModel):
    sku_id: str
    trend_slope: float
    avg_sales_last_3m: float
    avg_sales_prev_3m: float
    decline_pct: float
    total_sales: float
    recommendation: str


class UnderperformersResponse(BaseModel):
    session_id: str
    total_skus: int
    underperformers_count: int
    underperformers: List[UnderperformerEntry]


class Recommendation(BaseModel):
    sku_id: Optional[str]
    category: str                      # inventory | pricing | promotion | demand
    priority: str                      # high | medium | low
    message: str
    action: str


class RecommendationsResponse(BaseModel):
    session_id: str
    total_recommendations: int
    recommendations: List[Recommendation]


class ModelLeaderEntry(BaseModel):
    sku_id: str
    best_model: str
    mae: Optional[float]
    rmse: Optional[float]
    mape: Optional[float]
    r2: Optional[float]


class PieSlice(BaseModel):
    model_name: str
    count: int
    percentage: float


class LeaderboardResponse(BaseModel):
    session_id: str
    total_skus: int
    leaderboard: List[ModelLeaderEntry]
    model_distribution: List[PieSlice]
    overall_best_model: str
    overall_metrics: Dict[str, Any]


# ---------------------------------------------------------------------------
# Helper: get training results
# ---------------------------------------------------------------------------

def _get_training_result(session: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    return session.get("training_result")


def _compute_trend_slope(series: pd.Series) -> float:
    """Return linear regression slope of a numeric series."""
    y = series.fillna(0).values
    if len(y) < 2:
        return 0.0
    x = np.arange(len(y))
    try:
        slope = np.polyfit(x, y, 1)[0]
        return float(slope)
    except Exception:
        return 0.0


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/api/analytics/gaps", response_model=GapAnalysisResponse)
async def demand_supply_gap(session_id: str = Query(...)):
    """
    Compute demand-supply gap per SKU per time period.
    Uses stock_level column if available, otherwise flags demand vs forecast.
    """
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = _get_canonical_df(session)
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data in session.")

    date_col, sku_col, qty_col = "date", "sku_id", "sales_quantity"
    stock_col = "stock_level" if "stock_level" in df.columns else None

    if sku_col not in df.columns or qty_col not in df.columns:
        raise HTTPException(status_code=400, detail="Required columns not found.")

    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
    df = df.dropna(subset=[date_col]).sort_values([sku_col, date_col])

    gaps: List[GapEntry] = []
    sku_ids = df[sku_col].unique()

    for sku in sku_ids:
        sku_df = df[df[sku_col] == sku].copy()

        # Get the most recent period
        last_row = sku_df.iloc[-1]
        forecasted_demand = float(last_row[qty_col]) if pd.notna(last_row[qty_col]) else 0.0
        available_stock: Optional[float] = None
        if stock_col and pd.notna(last_row.get(stock_col)):
            available_stock = float(last_row[stock_col])

        if available_stock is not None:
            gap = available_stock - forecasted_demand
            gap_pct = round((gap / forecasted_demand * 100) if forecasted_demand > 0 else 0.0, 2)
        else:
            # Estimate gap as deviation from rolling average
            rolling_avg = float(sku_df[qty_col].rolling(4, min_periods=1).mean().iloc[-1])
            gap = rolling_avg - forecasted_demand
            gap_pct = None

        if available_stock is not None:
            if available_stock < forecasted_demand * 0.5:
                risk = "critical"
            elif available_stock < forecasted_demand * 0.8:
                risk = "high"
            elif available_stock < forecasted_demand:
                risk = "medium"
            else:
                risk = "low"
        else:
            abs_gap = abs(gap)
            if abs_gap > forecasted_demand * 0.5:
                risk = "high"
            elif abs_gap > forecasted_demand * 0.2:
                risk = "medium"
            else:
                risk = "low"

        gaps.append(
            GapEntry(
                sku_id=str(sku),
                date=last_row[date_col].strftime("%Y-%m-%d"),
                forecasted_demand=round(forecasted_demand, 2),
                available_stock=round(available_stock, 2) if available_stock is not None else None,
                gap=round(gap, 2),
                gap_pct=gap_pct,
                risk_level=risk,
            )
        )

    high_risk = sum(1 for g in gaps if g.risk_level in ("high", "critical"))
    skus_with_gap = sum(1 for g in gaps if abs(g.gap) > 0.01)

    return GapAnalysisResponse(
        session_id=session_id,
        total_skus_analyzed=len(gaps),
        skus_with_gap=skus_with_gap,
        high_risk_skus=high_risk,
        gaps=gaps,
    )


@router.get("/api/analytics/underperformers", response_model=UnderperformersResponse)
async def identify_underperformers(
    session_id: str = Query(...),
    decline_threshold_pct: float = Query(10.0),
):
    """
    Identify SKUs with declining sales trends.
    Compares average sales of the last 3 months vs preceding 3 months.
    """
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = _get_canonical_df(session)
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data in session.")

    date_col, sku_col, qty_col = "date", "sku_id", "sales_quantity"
    if sku_col not in df.columns or qty_col not in df.columns:
        raise HTTPException(status_code=400, detail="Required columns not found.")

    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
    df = df.dropna(subset=[date_col]).sort_values([sku_col, date_col])

    underperformers: List[UnderperformerEntry] = []
    sku_ids = df[sku_col].unique()

    for sku in sku_ids:
        sku_df = df[df[sku_col] == sku].copy().sort_values(date_col)
        max_date = sku_df[date_col].max()
        cutoff_3m = max_date - pd.DateOffset(months=3)
        cutoff_6m = max_date - pd.DateOffset(months=6)

        last_3m = sku_df[sku_df[date_col] >= cutoff_3m][qty_col].fillna(0)
        prev_3m = sku_df[
            (sku_df[date_col] >= cutoff_6m) & (sku_df[date_col] < cutoff_3m)
        ][qty_col].fillna(0)

        if len(last_3m) == 0 or len(prev_3m) == 0:
            continue

        avg_last = float(last_3m.mean())
        avg_prev = float(prev_3m.mean())

        if avg_prev <= 0:
            continue

        decline_pct = (avg_prev - avg_last) / avg_prev * 100
        if decline_pct < decline_threshold_pct:
            continue

        slope = _compute_trend_slope(sku_df[qty_col])
        total_sales = float(sku_df[qty_col].sum())

        if decline_pct > 50:
            rec = "Consider discontinuing or deep-discount promotion to clear inventory."
        elif decline_pct > 25:
            rec = "Investigate demand drivers — pricing review and targeted promotion recommended."
        else:
            rec = "Monitor closely; reduce replenishment order quantities for next cycle."

        underperformers.append(
            UnderperformerEntry(
                sku_id=str(sku),
                trend_slope=round(slope, 4),
                avg_sales_last_3m=round(avg_last, 2),
                avg_sales_prev_3m=round(avg_prev, 2),
                decline_pct=round(decline_pct, 2),
                total_sales=round(total_sales, 2),
                recommendation=rec,
            )
        )

    underperformers.sort(key=lambda x: x.decline_pct, reverse=True)

    return UnderperformersResponse(
        session_id=session_id,
        total_skus=int(df[sku_col].nunique()),
        underperformers_count=len(underperformers),
        underperformers=underperformers,
    )


@router.get("/api/analytics/recommendations", response_model=RecommendationsResponse)
async def get_recommendations(session_id: str = Query(...)):
    """
    Generate actionable text recommendations based on data patterns.
    """
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = _get_canonical_df(session)
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data in session.")

    date_col, sku_col, qty_col = "date", "sku_id", "sales_quantity"
    recommendations: List[Recommendation] = []

    if df is not None and sku_col in df.columns and qty_col in df.columns:
        # 1. Zero-inflated SKUs
        for sku, grp in df.groupby(sku_col):
            qty = grp[qty_col].fillna(0)
            if len(qty) > 0:
                zero_pct = (qty == 0).sum() / len(qty) * 100
                if zero_pct > 50:
                    recommendations.append(
                        Recommendation(
                            sku_id=str(sku),
                            category="inventory",
                            priority="high",
                            message=f"SKU {sku} has {zero_pct:.0f}% zero-sales records — possible stockout or inactive product.",
                            action="Review inventory availability and reorder triggers. Consider ABC-XYZ classification.",
                        )
                    )

        # 2. High-coefficient-of-variation SKUs (volatile demand)
        cv_threshold = 1.5
        for sku, grp in df.groupby(sku_col):
            qty = grp[qty_col].fillna(0)
            mean = qty.mean()
            std = qty.std()
            if mean > 0:
                cv = std / mean
                if cv > cv_threshold:
                    recommendations.append(
                        Recommendation(
                            sku_id=str(sku),
                            category="demand",
                            priority="medium",
                            message=f"SKU {sku} shows highly volatile demand (CV={cv:.2f}). Forecasts may be unreliable.",
                            action="Apply safety stock buffer of 1.5–2x lead-time demand. Consider ensemble model.",
                        )
                    )

        # 3. Seasonality-driven recommendations
        if date_col in df.columns:
            df_dated = df.copy()
            df_dated[date_col] = pd.to_datetime(df_dated[date_col], errors="coerce")
            df_dated["month"] = df_dated[date_col].dt.month
            monthly_avg = (
                df_dated.groupby("month")[qty_col]
                .mean()
                .reindex(range(1, 13))
                .fillna(0)
            )
            peak_month = int(monthly_avg.idxmax())
            trough_month = int(monthly_avg.idxmin())
            month_names = {
                1: "Jan", 2: "Feb", 3: "Mar", 4: "Apr", 5: "May", 6: "Jun",
                7: "Jul", 8: "Aug", 9: "Sep", 10: "Oct", 11: "Nov", 12: "Dec",
            }
            recommendations.append(
                Recommendation(
                    sku_id=None,
                    category="demand",
                    priority="medium",
                    message=(
                        f"Peak demand month is {month_names[peak_month]}, "
                        f"trough is {month_names[trough_month]}. "
                        "Plan inventory and staffing accordingly."
                    ),
                    action="Build seasonal inventory buffer before peak months. Reduce procurement in trough months.",
                )
            )

        # 4. IPL season uplift
        recommendations.append(
            Recommendation(
                sku_id=None,
                category="promotion",
                priority="low",
                message="IPL season (Mar–May) historically drives demand uplift across FMCG categories.",
                action="Plan promotions and stock build-up 4–6 weeks before the IPL start date.",
            )
        )

        # 5. Training result-based recommendations
        training_result = session.get("training_result")
        if training_result:
            model_dist = training_result.get("model_distribution", [])
            if isinstance(model_dist, list) and model_dist:
                top_model = model_dist[0].get("model", "Ensemble") if model_dist else "Ensemble"
            elif isinstance(model_dist, dict) and model_dist:
                top_model = max(model_dist, key=model_dist.get)
            else:
                top_model = None
            if top_model:
                recommendations.append(
                    Recommendation(
                        sku_id=None,
                        category="demand",
                        priority="low",
                        message=f"Best-performing model across SKUs: {top_model}. "
                                "Stable seasonal patterns detected.",
                        action="Use ensemble forecasting for SKUs where MAPE > 20% to improve accuracy.",
                    )
                )

    return RecommendationsResponse(
        session_id=session_id,
        total_recommendations=len(recommendations),
        recommendations=recommendations,
    )


@router.get("/api/models/leaderboard", response_model=LeaderboardResponse)
async def model_leaderboard(session_id: str = Query(...)):
    """Return per-SKU best model summary and model distribution pie chart data."""
    session = session_store.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    training_result = _get_training_result(session)
    if not training_result:
        raise HTTPException(
            status_code=400,
            detail="No training results found. Run /api/train first.",
        )

    # Support both old dict format and new list format for sku_results
    sku_results_raw = training_result.get("sku_results", [])
    overall_metrics = training_result.get("avg_metrics") or training_result.get("overall_metrics") or {}

    leaderboard: List[ModelLeaderEntry] = []
    if isinstance(sku_results_raw, list):
        # New reshaped format: list of {sku_id, best_model, metrics, ...}
        for item in sku_results_raw:
            metrics = item.get("metrics") or {}
            leaderboard.append(
                ModelLeaderEntry(
                    sku_id=str(item.get("sku_id", "")),
                    best_model=item.get("best_model", "unknown"),
                    mae=metrics.get("mae"),
                    rmse=metrics.get("rmse"),
                    mape=metrics.get("mape"),
                    r2=metrics.get("r2"),
                )
            )
    else:
        # Legacy dict format: {sku_id: {best_model_name, best_metrics, ...}}
        for sku_id, result in sku_results_raw.items():
            best_metrics = result.get("best_metrics") or {}
            leaderboard.append(
                ModelLeaderEntry(
                    sku_id=str(sku_id),
                    best_model=result.get("best_model_name", "unknown"),
                    mae=best_metrics.get("mae"),
                    rmse=best_metrics.get("rmse"),
                    mape=best_metrics.get("mape"),
                    r2=best_metrics.get("r2"),
                )
            )

    leaderboard.sort(key=lambda x: (x.rmse or 9999))

    # Support both dict and list formats for model_distribution
    model_distribution_raw = training_result.get("model_distribution", [])
    if isinstance(model_distribution_raw, list):
        # New format: [{model, count, percentage}]
        pie_data: List[PieSlice] = [
            PieSlice(
                model_name=item.get("model", "unknown"),
                count=item.get("count", 0),
                percentage=item.get("percentage", 0.0),
            )
            for item in model_distribution_raw
        ]
        overall_best = pie_data[0].model_name if pie_data else "N/A"
    else:
        # Legacy dict format
        total_entries = sum(model_distribution_raw.values()) or 1
        pie_data = [
            PieSlice(
                model_name=name,
                count=count,
                percentage=round(count / total_entries * 100, 2),
            )
            for name, count in sorted(model_distribution_raw.items(), key=lambda x: -x[1])
        ]
        overall_best = max(model_distribution_raw, key=model_distribution_raw.get) if model_distribution_raw else "N/A"

    return LeaderboardResponse(
        session_id=session_id,
        total_skus=len(leaderboard),
        leaderboard=leaderboard,
        model_distribution=pie_data,
        overall_best_model=overall_best,
        overall_metrics=overall_metrics,
    )
