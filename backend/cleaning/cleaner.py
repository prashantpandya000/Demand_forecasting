"""
Data cleaning operations for DemandIQ.
Applies corrections based on approved CleaningSuggestion IDs and user options.
"""

from __future__ import annotations

import datetime
import re
from typing import Any, Dict, List, Optional, Tuple

import holidays
import numpy as np
import pandas as pd


# ---------------------------------------------------------------------------
# Audit log helper
# ---------------------------------------------------------------------------

def _log(op: str, rows_affected: int, detail: str) -> Dict[str, Any]:
    return {
        "operation": op,
        "rows_affected": rows_affected,
        "detail": detail,
        "timestamp": datetime.datetime.utcnow().isoformat(),
    }


# ---------------------------------------------------------------------------
# Individual cleaning operations
# ---------------------------------------------------------------------------

def remove_duplicates(
    df: pd.DataFrame,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Remove duplicate (date, sku_id) rows, keeping first occurrence."""
    before = len(df)
    subset = [c for c in [date_col, sku_col] if c in df.columns]
    df = df.drop_duplicates(subset=subset, keep="first").reset_index(drop=True)
    removed = before - len(df)
    return df, _log("remove_duplicates", removed, f"Removed {removed} duplicate rows.")


def fix_negative_values(
    df: pd.DataFrame,
    qty_col: str = "sales_quantity",
    strategy: str = "zero",  # zero | abs | drop
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Handle negative sales_quantity values."""
    if qty_col not in df.columns:
        return df, _log("fix_negative_values", 0, "Column not found.")
    neg_mask = df[qty_col] < 0
    count = int(neg_mask.sum())
    if strategy == "zero":
        df.loc[neg_mask, qty_col] = 0
    elif strategy == "abs":
        df.loc[neg_mask, qty_col] = df.loc[neg_mask, qty_col].abs()
    elif strategy == "drop":
        df = df[~neg_mask].reset_index(drop=True)
    return df, _log("fix_negative_values", count, f"Fixed {count} negative values using '{strategy}' strategy.")


def standardize_categoricals(
    df: pd.DataFrame,
    columns: Optional[List[str]] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Standardize categorical columns: title case, strip, unify separators."""
    if columns is None:
        columns = [
            c for c in ["sales_channel", "state", "region", "warehouse_id", "pack_type"]
            if c in df.columns
        ]
    total_changed = 0
    details = []
    for col in columns:
        if col not in df.columns:
            continue
        original = df[col].copy()
        df[col] = (
            df[col]
            .astype(str)
            .str.strip()
            .str.replace(r"[\-_/]+", " ", regex=True)
            .str.replace(r"\s+", " ", regex=True)
            .str.title()
            .replace("Nan", np.nan)
        )
        changed = int((original.astype(str) != df[col].astype(str)).sum())
        total_changed += changed
        details.append(f"{col}: {changed} values normalized")
    return df, _log("standardize_categoricals", total_changed, "; ".join(details))


def fix_mixed_date_formats(
    df: pd.DataFrame,
    date_col: str = "date",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Parse date column to uniform datetime."""
    if date_col not in df.columns:
        return df, _log("fix_mixed_date_formats", 0, "Date column not found.")
    before_nulls = int(df[date_col].isna().sum())
    df[date_col] = pd.to_datetime(df[date_col], infer_datetime_format=True, errors="coerce")
    after_nulls = int(df[date_col].isna().sum())
    new_nulls = after_nulls - before_nulls
    return df, _log(
        "fix_mixed_date_formats",
        len(df) - after_nulls,
        f"Parsed date column. New unparseable rows: {new_nulls}.",
    )


def fill_missing_dates(
    df: pd.DataFrame,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
    strategy: str = "zero",  # zero | ffill | bfill | interpolate
    freq: str = "D",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Fill missing date slots per SKU by expanding to a full date range.
    Other numeric columns are forward-filled; categorical columns from the SKU group.
    """
    if date_col not in df.columns or sku_col not in df.columns:
        return df, _log("fill_missing_dates", 0, "Required columns not found.")

    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
    df = df.dropna(subset=[date_col]).reset_index(drop=True)

    all_groups: List[pd.DataFrame] = []
    rows_added = 0

    categorical_cols = [
        c for c in df.columns
        if c not in [date_col, qty_col] and df[c].dtype == object
    ]

    for sku, grp in df.groupby(sku_col, sort=False):
        grp = grp.set_index(date_col).sort_index()
        full_range = pd.date_range(grp.index.min(), grp.index.max(), freq=freq)
        grp = grp.reindex(full_range)
        new_rows = int(grp[qty_col].isna().sum()) if qty_col in grp.columns else 0
        rows_added += new_rows

        # Fill sku_id for new rows
        grp[sku_col] = sku

        # Fill categoricals with the mode
        for col in categorical_cols:
            if col in grp.columns:
                mode_val = grp[col].mode()
                grp[col] = grp[col].fillna(mode_val[0] if len(mode_val) > 0 else np.nan)

        # Fill quantity
        if qty_col in grp.columns:
            if strategy == "zero":
                grp[qty_col] = grp[qty_col].fillna(0)
            elif strategy == "ffill":
                grp[qty_col] = grp[qty_col].ffill()
            elif strategy == "bfill":
                grp[qty_col] = grp[qty_col].bfill()
            elif strategy == "interpolate":
                grp[qty_col] = grp[qty_col].interpolate(method="linear", limit_direction="both")

        grp = grp.reset_index().rename(columns={"index": date_col})
        all_groups.append(grp)

    if all_groups:
        result = pd.concat(all_groups, ignore_index=True)
    else:
        result = df.copy()

    return result, _log("fill_missing_dates", rows_added, f"Inserted {rows_added} missing date rows using '{strategy}'.")


def impute_missing_sales(
    df: pd.DataFrame,
    qty_col: str = "sales_quantity",
    sku_col: str = "sku_id",
    strategy: str = "median",  # median | rolling_mean | zero
    rolling_window: int = 4,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Impute missing values in sales_quantity."""
    if qty_col not in df.columns:
        return df, _log("impute_missing_sales", 0, "Column not found.")
    null_count = int(df[qty_col].isna().sum())
    if null_count == 0:
        return df, _log("impute_missing_sales", 0, "No missing values.")

    if strategy == "zero":
        df[qty_col] = df[qty_col].fillna(0)
    elif strategy == "median":
        if sku_col in df.columns:
            df[qty_col] = df.groupby(sku_col)[qty_col].transform(
                lambda x: x.fillna(x.median())
            )
        else:
            df[qty_col] = df[qty_col].fillna(df[qty_col].median())
    elif strategy == "rolling_mean":
        if sku_col in df.columns:
            df[qty_col] = df.groupby(sku_col)[qty_col].transform(
                lambda x: x.fillna(
                    x.rolling(rolling_window, min_periods=1).mean()
                )
            )
        else:
            df[qty_col] = df[qty_col].fillna(
                df[qty_col].rolling(rolling_window, min_periods=1).mean()
            )
    # Final fallback
    df[qty_col] = df[qty_col].fillna(0)
    return df, _log("impute_missing_sales", null_count, f"Imputed {null_count} missing sales using '{strategy}'.")


def winsorize_outliers(
    df: pd.DataFrame,
    qty_col: str = "sales_quantity",
    sku_col: str = "sku_id",
    method: str = "iqr",      # iqr | percentile
    iqr_multiplier: float = 1.5,
    lower_pct: float = 0.01,
    upper_pct: float = 0.99,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Cap outliers per SKU using IQR or percentile winsorization."""
    if qty_col not in df.columns:
        return df, _log("winsorize_outliers", 0, "Column not found.")

    total_capped = 0

    def _cap_series(x: pd.Series) -> pd.Series:
        nonlocal total_capped
        if method == "iqr":
            q1 = x.quantile(0.25)
            q3 = x.quantile(0.75)
            iqr = q3 - q1
            lo = q1 - iqr_multiplier * iqr
            hi = q3 + iqr_multiplier * iqr
        else:
            lo = x.quantile(lower_pct)
            hi = x.quantile(upper_pct)
        capped = ((x < lo) | (x > hi)).sum()
        total_capped += int(capped)
        return x.clip(lower=lo, upper=hi)

    if sku_col in df.columns:
        df[qty_col] = df.groupby(sku_col)[qty_col].transform(_cap_series)
    else:
        df[qty_col] = _cap_series(df[qty_col])

    return df, _log("winsorize_outliers", total_capped, f"Winsorized {total_capped} outlier values.")


def aggregate_to_frequency(
    df: pd.DataFrame,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
    freq: str = "W",  # W | M
    agg_map: Optional[Dict[str, str]] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Aggregate data to weekly (W) or monthly (M) frequency."""
    if date_col not in df.columns:
        return df, _log("aggregate_to_frequency", 0, "Date column not found.")

    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
    before = len(df)

    group_cols = [sku_col, date_col] if sku_col in df.columns else [date_col]
    numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()

    if agg_map is None:
        agg_map = {c: "sum" for c in numeric_cols}
        if qty_col in agg_map:
            agg_map[qty_col] = "sum"

    if sku_col in df.columns:
        df[date_col] = df[date_col].dt.to_period(freq).dt.start_time
        df = (
            df.groupby([sku_col, date_col], as_index=False)
            .agg({k: v for k, v in agg_map.items() if k in df.columns})
        )
    else:
        df[date_col] = df[date_col].dt.to_period(freq).dt.start_time
        df = df.groupby(date_col, as_index=False).agg(
            {k: v for k, v in agg_map.items() if k in df.columns}
        )

    df = df.reset_index(drop=True)
    after = len(df)
    return df, _log("aggregate_to_frequency", before - after, f"Aggregated to {freq} frequency: {before} → {after} rows.")


def extract_date_features(
    df: pd.DataFrame,
    date_col: str = "date",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """Add date component columns to the DataFrame."""
    if date_col not in df.columns:
        return df, _log("extract_date_features", 0, "Date column not found.")
    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
    df["day"] = df[date_col].dt.day
    df["week"] = df[date_col].dt.isocalendar().week.astype(int)
    df["month"] = df[date_col].dt.month
    df["quarter"] = df[date_col].dt.quarter
    df["year"] = df[date_col].dt.year
    df["day_of_week"] = df[date_col].dt.dayofweek          # 0=Mon
    df["is_weekend"] = df["day_of_week"].isin([5, 6]).astype(int)
    df["is_month_start"] = df[date_col].dt.is_month_start.astype(int)
    df["is_month_end"] = df[date_col].dt.is_month_end.astype(int)
    return df, _log("extract_date_features", len(df), "Date components extracted.")


def flag_special_periods(
    df: pd.DataFrame,
    date_col: str = "date",
    country: str = "IN",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Add binary flag columns:
    - covid_flag: 2020-03-01 to 2021-12-31
    - ipl_week_flag: March–May annually (IPL season proxy)
    - holiday_flag: using `holidays` library for India
    - election_week_flag: approx general election periods for India
    """
    if date_col not in df.columns:
        return df, _log("flag_special_periods", 0, "Date column not found.")

    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")

    # COVID period
    covid_start = pd.Timestamp("2020-03-01")
    covid_end = pd.Timestamp("2021-12-31")
    df["covid_flag"] = (
        (df[date_col] >= covid_start) & (df[date_col] <= covid_end)
    ).astype(int)

    # IPL weeks (roughly March 22 – May 31 each year)
    df["ipl_week_flag"] = (
        (df[date_col].dt.month >= 3) &
        (df[date_col].dt.month <= 5) &
        ~(
            (df[date_col].dt.month == 3) & (df[date_col].dt.day < 22)
        )
    ).astype(int)

    # India holidays
    years = df[date_col].dt.year.dropna().unique().astype(int).tolist()
    try:
        india_holidays = holidays.India(years=years)
        holiday_dates = set(india_holidays.keys())
        df["holiday_flag"] = df[date_col].dt.date.apply(
            lambda d: 1 if d in holiday_dates else 0
        )
    except Exception:
        df["holiday_flag"] = 0

    # Election weeks — India general elections roughly every 5 years
    # 2019: Apr-May, 2024: Apr-Jun
    election_windows = [
        ("2019-04-11", "2019-05-23"),
        ("2024-04-19", "2024-06-04"),
        ("2014-04-07", "2014-05-12"),
    ]
    df["election_week_flag"] = 0
    for start_str, end_str in election_windows:
        start_ts = pd.Timestamp(start_str)
        end_ts = pd.Timestamp(end_str)
        mask = (df[date_col] >= start_ts) & (df[date_col] <= end_ts)
        df.loc[mask, "election_week_flag"] = 1

    return df, _log("flag_special_periods", len(df), "Special period flags added.")


# ---------------------------------------------------------------------------
# Master apply function
# ---------------------------------------------------------------------------

OPERATION_MAP = {
    "duplicate_rows": "remove_duplicates",
    "negative_sales": "fix_negative_values",
    "categorical_inconsistency": "standardize_categoricals",
    "mixed_date_formats": "fix_mixed_date_formats",
    "missing_date_gaps": "fill_missing_dates",
    "missing_values": "impute_missing_sales",
    "spike_anomaly": "winsorize_outliers",
}


def apply_cleaning(
    df: pd.DataFrame,
    approved_issue_types: List[str],
    options: Optional[Dict[str, Any]] = None,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
) -> Tuple[pd.DataFrame, List[Dict[str, Any]]]:
    """
    Apply approved cleaning operations and return the cleaned DataFrame + audit log.

    Parameters
    ----------
    approved_issue_types : list of issue_type strings from CleaningSuggestion
    options : optional per-operation config overrides
        e.g. {"fill_strategy": "ffill", "winsorize_method": "percentile",
              "impute_strategy": "rolling_mean", "aggregate_freq": "W"}
    """
    if options is None:
        options = {}

    audit_log: List[Dict[str, Any]] = []

    # Always fix date formats first (other ops depend on it)
    df, entry = fix_mixed_date_formats(df, date_col=date_col)
    audit_log.append(entry)

    if "duplicate_rows" in approved_issue_types:
        df, entry = remove_duplicates(df, date_col=date_col, sku_col=sku_col, qty_col=qty_col)
        audit_log.append(entry)

    if "negative_sales" in approved_issue_types:
        strategy = options.get("negative_strategy", "zero")
        df, entry = fix_negative_values(df, qty_col=qty_col, strategy=strategy)
        audit_log.append(entry)

    if "categorical_inconsistency" in approved_issue_types:
        cols = options.get("categorical_columns", None)
        df, entry = standardize_categoricals(df, columns=cols)
        audit_log.append(entry)

    if "missing_date_gaps" in approved_issue_types:
        fill_strategy = options.get("fill_strategy", "zero")
        freq = options.get("date_freq", "D")
        df, entry = fill_missing_dates(
            df, date_col=date_col, sku_col=sku_col, qty_col=qty_col,
            strategy=fill_strategy, freq=freq
        )
        audit_log.append(entry)

    if "missing_values" in approved_issue_types:
        impute_strategy = options.get("impute_strategy", "median")
        df, entry = impute_missing_sales(
            df, qty_col=qty_col, sku_col=sku_col, strategy=impute_strategy
        )
        audit_log.append(entry)

    if "spike_anomaly" in approved_issue_types:
        winsorize_method = options.get("winsorize_method", "iqr")
        iqr_mult = options.get("iqr_multiplier", 1.5)
        lo_pct = options.get("lower_pct", 0.01)
        hi_pct = options.get("upper_pct", 0.99)
        df, entry = winsorize_outliers(
            df, qty_col=qty_col, sku_col=sku_col,
            method=winsorize_method, iqr_multiplier=iqr_mult,
            lower_pct=lo_pct, upper_pct=hi_pct,
        )
        audit_log.append(entry)

    # Always extract date features and flags
    df, entry = extract_date_features(df, date_col=date_col)
    audit_log.append(entry)

    df, entry = flag_special_periods(df, date_col=date_col)
    audit_log.append(entry)

    # Optional aggregation
    agg_freq = options.get("aggregate_freq", None)
    if agg_freq in ("W", "M"):
        df, entry = aggregate_to_frequency(
            df, date_col=date_col, sku_col=sku_col, qty_col=qty_col, freq=agg_freq
        )
        audit_log.append(entry)

    return df, audit_log
