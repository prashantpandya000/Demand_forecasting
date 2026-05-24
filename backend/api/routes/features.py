"""
Feature engineering API route.
POST /api/features → run feature engineering, return feature list + sample stats + correlation matrix.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from features.engineer import engineer_features
from api.routes.upload import session_store
from api.routes.clean import _get_canonical_df

router = APIRouter(prefix="/api", tags=["features"])


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class FeatureRequest(BaseModel):
    session_id: str
    date_col: Optional[str] = "date"
    sku_col: Optional[str] = "sku_id"
    qty_col: Optional[str] = "sales_quantity"
    lag_periods: Optional[List[int]] = None
    rolling_windows: Optional[List[int]] = None
    stl_period: Optional[int] = 52


class FeatureInfo(BaseModel):
    name: str
    feature_type: str
    dtype: str
    non_null_count: int
    mean: Optional[float]
    std: Optional[float]


class CorrelationEntry(BaseModel):
    feature: str
    correlation_with_target: float


class FeatureResponse(BaseModel):
    session_id: str
    total_features: int
    feature_list: List[FeatureInfo]
    target_correlations: List[CorrelationEntry]      # top 20 by |corr| with sales_quantity
    correlation_matrix: List[Dict[str, Any]]         # top 20 features pair-wise corr
    sample_statistics: Dict[str, Any]
    encoding_maps: Dict[str, Dict[str, int]]


# ---------------------------------------------------------------------------
# Route
# ---------------------------------------------------------------------------

@router.post("/features", response_model=FeatureResponse)
async def run_feature_engineering(request: FeatureRequest):
    """Run feature engineering on the session's cleaned (or raw) data."""
    session = session_store.get(request.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = _get_canonical_df(session)
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data in session.")

    date_col = request.date_col or "date"
    sku_col = request.sku_col or "sku_id"
    qty_col = request.qty_col or "sales_quantity"

    try:
        featured_df, feature_metadata = engineer_features(
            df=df,
            date_col=date_col,
            sku_col=sku_col,
            qty_col=qty_col,
            lag_periods=request.lag_periods,
            rolling_windows=request.rolling_windows,
            stl_period=request.stl_period or 52,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Feature engineering failed: {exc}")

    # Store in session
    session["featured_df"] = featured_df

    # Feature list
    feature_list: List[FeatureInfo] = []
    features_meta = feature_metadata.get("features", {})
    for name, info in features_meta.items():
        feature_list.append(
            FeatureInfo(
                name=name,
                feature_type=info.get("type", "unknown"),
                dtype=info.get("dtype", "float64"),
                non_null_count=info.get("non_null_count", 0),
                mean=info.get("mean"),
                std=info.get("std"),
            )
        )

    # Target correlations
    target_correlations: List[CorrelationEntry] = []
    if qty_col in featured_df.columns:
        numeric_cols = featured_df.select_dtypes(include=[np.number]).columns.tolist()
        feature_numeric = [
            c for c in numeric_cols
            if c != qty_col and c not in (date_col, sku_col)
        ]
        corr_series = (
            featured_df[feature_numeric + [qty_col]]
            .corr()[qty_col]
            .drop(qty_col)
            .dropna()
        )
        top_corr = corr_series.abs().nlargest(20)
        target_correlations = [
            CorrelationEntry(
                feature=feat,
                correlation_with_target=round(float(corr_series[feat]), 4),
            )
            for feat in top_corr.index
        ]

        # Correlation matrix for top-20 features
        top_features = [e.feature for e in target_correlations]
        if len(top_features) > 1:
            sub_corr = featured_df[top_features].corr()
            corr_matrix_records: List[Dict[str, Any]] = []
            for feat in sub_corr.index:
                row: Dict[str, Any] = {"feature": feat}
                for other in sub_corr.columns:
                    row[other] = round(float(sub_corr.loc[feat, other]), 4)
                corr_matrix_records.append(row)
        else:
            corr_matrix_records = []
    else:
        corr_matrix_records = []

    # Sample statistics
    numeric_df = featured_df.select_dtypes(include=[np.number])
    desc = numeric_df.describe().to_dict()
    sample_stats: Dict[str, Any] = {
        k: {stat: round(v, 4) if isinstance(v, float) else v for stat, v in v_dict.items()}
        for k, v_dict in desc.items()
    }

    return FeatureResponse(
        session_id=request.session_id,
        total_features=feature_metadata.get("total_features", len(feature_list)),
        feature_list=feature_list,
        target_correlations=target_correlations,
        correlation_matrix=corr_matrix_records,
        sample_statistics=sample_stats,
        encoding_maps=feature_metadata.get("encoding_maps", {}),
    )
