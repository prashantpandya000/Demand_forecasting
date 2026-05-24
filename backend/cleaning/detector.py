"""
Data quality detector for DemandIQ.
Identifies issues across multiple dimensions and returns structured CleaningSuggestion objects.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field, asdict
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
from scipy import stats as scipy_stats


# ---------------------------------------------------------------------------
# Data classes
# ---------------------------------------------------------------------------

@dataclass
class CleaningSuggestion:
    issue_type: str
    severity: str                    # low | medium | high
    affected_rows: int
    description: str
    suggested_fix: str
    auto_applicable: bool
    id: str = field(default_factory=lambda: str(uuid.uuid4()))
    affected_skus: List[str] = field(default_factory=list)
    extra: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

_DATE_FORMAT_REGEXES = [
    (r"^\d{4}-\d{2}-\d{2}$", "YYYY-MM-DD"),
    (r"^\d{2}/\d{2}/\d{4}$", "DD/MM/YYYY"),
    (r"^\d{2}-\d{2}-\d{4}$", "DD-MM-YYYY"),
    (r"^\d{4}/\d{2}/\d{2}$", "YYYY/MM/DD"),
    (r"^\d{2}\.\d{2}\.\d{4}$", "DD.MM.YYYY"),
    (r"^\d{1,2}/\d{1,2}/\d{2}$", "M/D/YY"),
    (r"^\d{8}$", "YYYYMMDD"),
]


def _detect_date_formats(series: pd.Series) -> Dict[str, int]:
    """Return a dict of {format_name: count} from a string series."""
    fmt_counts: Dict[str, int] = {}
    for val in series.dropna().astype(str):
        matched = False
        for pattern, fmt_name in _DATE_FORMAT_REGEXES:
            if re.match(pattern, val.strip()):
                fmt_counts[fmt_name] = fmt_counts.get(fmt_name, 0) + 1
                matched = True
                break
        if not matched:
            fmt_counts["other"] = fmt_counts.get("other", 0) + 1
    return fmt_counts


def _iqr_zscore_outliers(series: pd.Series) -> pd.Series:
    """Return boolean mask of rows that are outliers by IQR *or* Z-score."""
    if len(series) < 4:
        return pd.Series(False, index=series.index)
    q1 = series.quantile(0.25)
    q3 = series.quantile(0.75)
    iqr = q3 - q1
    iqr_lower = q1 - 1.5 * iqr
    iqr_upper = q3 + 1.5 * iqr
    iqr_mask = (series < iqr_lower) | (series > iqr_upper)

    z_scores = np.abs(scipy_stats.zscore(series.fillna(series.median())))
    z_mask = pd.Series(z_scores > 3, index=series.index)

    return iqr_mask | z_mask


# ---------------------------------------------------------------------------
# Main detector
# ---------------------------------------------------------------------------

def detect_issues(
    df: pd.DataFrame,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
    categorical_cols: Optional[List[str]] = None,
) -> List[CleaningSuggestion]:
    """
    Detect data quality issues in a canonically-named DataFrame.

    Returns a list of CleaningSuggestion objects.
    """
    suggestions: List[CleaningSuggestion] = []

    # Ensure date column is parsed
    if date_col in df.columns:
        df = df.copy()
        df[date_col] = pd.to_datetime(df[date_col], errors="coerce")

    if categorical_cols is None:
        categorical_cols = [
            c for c in ["sales_channel", "state", "region", "warehouse_id", "pack_type"]
            if c in df.columns
        ]

    # 1. Negative values in sales_quantity
    if qty_col in df.columns:
        neg_mask = df[qty_col] < 0
        neg_count = int(neg_mask.sum())
        if neg_count > 0:
            affected_skus = (
                df.loc[neg_mask, sku_col].unique().tolist() if sku_col in df.columns else []
            )
            suggestions.append(
                CleaningSuggestion(
                    issue_type="negative_sales",
                    severity="high",
                    affected_rows=neg_count,
                    description=f"{neg_count} rows have negative sales_quantity values.",
                    suggested_fix="Set negative sales_quantity values to zero or remove them.",
                    auto_applicable=True,
                    affected_skus=affected_skus[:50],
                )
            )

    # 2. Spikes / anomalies per SKU
    if qty_col in df.columns and sku_col in df.columns:
        spike_rows: List[int] = []
        spike_skus: set = set()
        for sku, grp in df.groupby(sku_col):
            qty = grp[qty_col].dropna()
            if len(qty) < 4:
                continue
            outlier_mask = _iqr_zscore_outliers(qty)
            spike_idx = outlier_mask[outlier_mask].index.tolist()
            if spike_idx:
                spike_rows.extend(spike_idx)
                spike_skus.add(sku)
        if spike_rows:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="spike_anomaly",
                    severity="medium",
                    affected_rows=len(spike_rows),
                    description=(
                        f"{len(spike_rows)} spike/anomaly values detected across "
                        f"{len(spike_skus)} SKUs using IQR + Z-score (>3σ)."
                    ),
                    suggested_fix="Winsorize outliers at 1.5x IQR or a user-defined percentile.",
                    auto_applicable=True,
                    affected_skus=list(spike_skus)[:50],
                    extra={"spike_row_indices": spike_rows[:200]},
                )
            )

    # 3. Zero-inflated SKUs (>30% zeros)
    if qty_col in df.columns and sku_col in df.columns:
        zero_inflated_skus: List[str] = []
        for sku, grp in df.groupby(sku_col):
            qty = grp[qty_col].fillna(0)
            if len(qty) == 0:
                continue
            zero_pct = (qty == 0).sum() / len(qty)
            if zero_pct > 0.30:
                zero_inflated_skus.append(str(sku))
        if zero_inflated_skus:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="zero_inflated_skus",
                    severity="medium",
                    affected_rows=int(
                        df[df[sku_col].astype(str).isin(zero_inflated_skus)].shape[0]
                    ),
                    description=(
                        f"{len(zero_inflated_skus)} SKUs have >30% zero sales values, "
                        "which may indicate stockouts or inactive SKUs."
                    ),
                    suggested_fix=(
                        "Consider separating intermittent demand SKUs and applying "
                        "Croston's method or zero-aware imputation."
                    ),
                    auto_applicable=False,
                    affected_skus=zero_inflated_skus[:50],
                )
            )

    # 4. Duplicate rows (exact + near-duplicates by date+SKU)
    if date_col in df.columns and sku_col in df.columns:
        subset = [date_col, sku_col]
        dup_mask = df.duplicated(subset=subset, keep="first")
        dup_count = int(dup_mask.sum())
        if dup_count > 0:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="duplicate_rows",
                    severity="high",
                    affected_rows=dup_count,
                    description=(
                        f"{dup_count} duplicate rows detected based on (date, sku_id) combination."
                    ),
                    suggested_fix="Remove duplicate rows, keeping the first occurrence.",
                    auto_applicable=True,
                    extra={"duplicate_indices": dup_mask[dup_mask].index.tolist()[:200]},
                )
            )

    # 5. Missing date gaps per SKU
    if date_col in df.columns and sku_col in df.columns:
        gap_skus: List[str] = []
        total_gap_days = 0
        for sku, grp in df.groupby(sku_col):
            dates = grp[date_col].dropna().sort_values().unique()
            if len(dates) < 2:
                continue
            date_range = pd.date_range(dates.min(), dates.max(), freq="D")
            missing_dates = len(date_range) - len(dates)
            if missing_dates > 0:
                gap_skus.append(str(sku))
                total_gap_days += missing_dates
        if gap_skus:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="missing_date_gaps",
                    severity="medium",
                    affected_rows=total_gap_days,
                    description=(
                        f"{len(gap_skus)} SKUs have missing date gaps "
                        f"(total ~{total_gap_days} missing day slots)."
                    ),
                    suggested_fix=(
                        "Fill missing dates using forward-fill, backward-fill, "
                        "interpolation, or zero-fill (configurable per SKU)."
                    ),
                    auto_applicable=True,
                    affected_skus=gap_skus[:50],
                )
            )

    # 6. Format inconsistencies in categorical columns
    for col in categorical_cols:
        if col not in df.columns:
            continue
        series = df[col].dropna().astype(str)
        original_unique = set(series.unique())
        normalized = series.str.strip().str.title()
        normalized_unique = set(normalized.unique())
        # Also check for separator variants (-, _, /)
        sep_variants: set = set()
        for val in original_unique:
            base = re.sub(r"[\-_/\s]+", " ", val).strip().lower()
            sep_variants.add(base)

        inconsistencies = len(original_unique) - len(normalized_unique)
        if inconsistencies > 0:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="categorical_inconsistency",
                    severity="low",
                    affected_rows=int(
                        series[series != series.str.strip().str.title()].shape[0]
                    ),
                    description=(
                        f"Column '{col}' has {inconsistencies} casing/spacing inconsistencies "
                        f"across {len(original_unique)} unique values."
                    ),
                    suggested_fix=(
                        f"Standardize '{col}' to title case with stripped whitespace and "
                        "unified separators."
                    ),
                    auto_applicable=True,
                    extra={"column": col, "unique_before": len(original_unique),
                           "unique_after": len(normalized_unique)},
                )
            )

    # 7. SKUs with < 12 months of data
    if date_col in df.columns and sku_col in df.columns:
        short_skus: List[str] = []
        for sku, grp in df.groupby(sku_col):
            dates = grp[date_col].dropna()
            if len(dates) == 0:
                continue
            span_days = (dates.max() - dates.min()).days
            span_months = span_days / 30.44
            if span_months < 12:
                short_skus.append(str(sku))
        if short_skus:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="insufficient_history",
                    severity="medium",
                    affected_rows=int(
                        df[df[sku_col].astype(str).isin(short_skus)].shape[0]
                    ),
                    description=(
                        f"{len(short_skus)} SKUs have less than 12 months of historical data, "
                        "which may limit model accuracy."
                    ),
                    suggested_fix=(
                        "Consider excluding these SKUs from complex ML models or use "
                        "simpler baselines like Moving Average."
                    ),
                    auto_applicable=False,
                    affected_skus=short_skus[:50],
                )
            )

    # 8. Mixed date formats
    if date_col in df.columns:
        raw_date_series = df[date_col].astype(str)
        fmt_counts = _detect_date_formats(raw_date_series)
        if len(fmt_counts) > 1:
            suggestions.append(
                CleaningSuggestion(
                    issue_type="mixed_date_formats",
                    severity="high",
                    affected_rows=sum(fmt_counts.values()),
                    description=(
                        f"Date column contains {len(fmt_counts)} distinct formats: "
                        f"{fmt_counts}."
                    ),
                    suggested_fix="Parse dates uniformly using pandas to_datetime with infer_datetime_format=True.",
                    auto_applicable=True,
                    extra={"format_counts": fmt_counts},
                )
            )

    # 9. Missing values in critical columns
    for col in [date_col, sku_col, qty_col]:
        if col not in df.columns:
            continue
        null_count = int(df[col].isna().sum())
        if null_count > 0:
            pct = round(null_count / len(df) * 100, 1)
            severity = "high" if pct > 10 else "medium" if pct > 2 else "low"
            suggestions.append(
                CleaningSuggestion(
                    issue_type="missing_values",
                    severity=severity,
                    affected_rows=null_count,
                    description=(
                        f"Column '{col}' has {null_count} missing values ({pct}%)."
                    ),
                    suggested_fix=(
                        "Impute missing sales using median/rolling mean, or drop rows "
                        "with missing date/sku_id."
                    ),
                    auto_applicable=True,
                    extra={"column": col, "missing_pct": pct},
                )
            )

    return suggestions
