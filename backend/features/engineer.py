"""
Feature engineering for DemandIQ.

Generates temporal, lag, rolling, STL, and business-event features per SKU.
All event features carry float uplift/suppression coefficients — not just binary flags —
calibrated per product category (beverages, ice cream, pharma, etc.) and channel.
"""

from __future__ import annotations

import datetime
import warnings
from typing import Any, Dict, List, Optional, Tuple

import holidays as holidays_lib
import numpy as np
import pandas as pd
from sklearn.preprocessing import LabelEncoder
from statsmodels.tsa.seasonal import STL

from features.event_weights import (
    build_ipl_date_set,
    build_election_df,
    get_covid_severity,
    get_event_uplift,
    infer_category,
)

warnings.filterwarnings("ignore")

DEFAULT_LAG_PERIODS = [1, 2, 3, 7, 14, 28]
DEFAULT_ROLLING_WINDOWS = [4, 8, 13, 26]

# India holiday calendar (nationwide)
_IND_HOLIDAYS = holidays_lib.India()


# ---------------------------------------------------------------------------
# Pre-built calendars (computed once at module import)
# ---------------------------------------------------------------------------

_IPL_DATE_SET: set = build_ipl_date_set()
_ELECTION_DF: pd.DataFrame = build_election_df()


# ---------------------------------------------------------------------------
# Temporal features
# ---------------------------------------------------------------------------

def _add_temporal_features(df: pd.DataFrame, date_col: str) -> pd.DataFrame:
    dt = pd.to_datetime(df[date_col], errors="coerce")
    df["day_of_week"]     = dt.dt.dayofweek
    df["day_of_month"]    = dt.dt.day
    df["week_of_month"]   = (dt.dt.day - 1) // 7 + 1
    df["week_of_year"]    = dt.dt.isocalendar().week.astype(int)
    df["month"]           = dt.dt.month
    df["quarter"]         = dt.dt.quarter
    df["year"]            = dt.dt.year
    df["is_weekend"]      = dt.dt.dayofweek.isin([5, 6]).astype(int)
    df["is_month_start"]  = dt.dt.is_month_start.astype(int)
    df["is_month_end"]    = dt.dt.is_month_end.astype(int)
    df["is_quarter_start"] = dt.dt.is_quarter_start.astype(int)
    df["is_quarter_end"]  = dt.dt.is_quarter_end.astype(int)

    # Cyclical encodings (preserves periodicity for ML models)
    df["week_of_year_sin"]  = np.sin(2 * np.pi * df["week_of_year"] / 52)
    df["week_of_year_cos"]  = np.cos(2 * np.pi * df["week_of_year"] / 52)
    df["month_sin"]         = np.sin(2 * np.pi * df["month"] / 12)
    df["month_cos"]         = np.cos(2 * np.pi * df["month"] / 12)
    df["day_of_week_sin"]   = np.sin(2 * np.pi * df["day_of_week"] / 7)
    df["day_of_week_cos"]   = np.cos(2 * np.pi * df["day_of_week"] / 7)

    return df


# ---------------------------------------------------------------------------
# Business event features with uplift coefficients
# ---------------------------------------------------------------------------

def _add_business_event_features(
    df: pd.DataFrame,
    date_col: str,
    sku_col: Optional[str],
    channel_col: Optional[str],
    state_col: Optional[str],
) -> pd.DataFrame:
    """
    Add business event features with per-category float coefficients:

    ipl_uplift_factor         — 1.0 (no IPL) to 1.35 (IPL peak, beverages, horeca)
    covid_suppression_factor  — 1.0 (normal) down to 0.30 (severe lockdown)
    election_disruption_factor— 1.0 (normal) down to ~0.92 (national election)
    holiday_uplift_factor     — 1.0 (no holiday) up to 1.35 (Diwali for snacks)
    summer_uplift_factor      — 1.0 (off-peak) up to 1.80 (peak summer, ice cream)
    combined_event_index      — geometric mean of all active multipliers
    ipl_flag                  — binary convenience flag (1 during IPL)
    covid_severity            — integer 0–3
    state_election_flag       — binary
    national_election_flag    — binary
    holiday_flag              — binary
    holiday_name              — text name of holiday (or '')
    ipl_channel_interaction   — ipl_uplift_factor × channel_ipl_modifier
    """
    dt = pd.to_datetime(df[date_col], errors="coerce")
    dates = dt.dt.date

    # Vectorised IPL flag
    ipl_flags = dates.apply(lambda d: 1 if d in _IPL_DATE_SET else 0)
    df["ipl_flag"] = ipl_flags.values

    # COVID severity per row
    df["covid_severity"] = dates.apply(
        lambda d: get_covid_severity(d) if pd.notna(d) else 0
    ).values

    # Election flags (join on date)
    if not _ELECTION_DF.empty:
        election_dates_national = set(
            _ELECTION_DF.loc[_ELECTION_DF["election_type"] == "national", "date"]
        )
        election_dates_state: Dict[str, set] = {}
        for scope, grp in _ELECTION_DF[_ELECTION_DF["election_type"] == "state"].groupby("scope"):
            election_dates_state[scope] = set(grp["date"])

        df["national_election_flag"] = dates.apply(
            lambda d: 1 if d in election_dates_national else 0
        ).values

        if state_col and state_col in df.columns:
            def _state_election(row):
                d = row[date_col]
                if pd.isna(d):
                    return 0
                d = pd.Timestamp(d).date()
                state = str(row.get(state_col, "")).strip().title()
                state_dates = election_dates_state.get(state, set())
                # Also check "all" scope
                all_dates = election_dates_state.get("all", set())
                return 1 if (d in state_dates or d in all_dates) else 0
            df["state_election_flag"] = df.apply(_state_election, axis=1)
        else:
            df["state_election_flag"] = 0
    else:
        df["national_election_flag"] = 0
        df["state_election_flag"] = 0

    # Holiday flags (India national calendar)
    def _holiday_info(d) -> Tuple[int, str]:
        if pd.isna(d):
            return 0, ""
        try:
            d = d if isinstance(d, datetime.date) else pd.Timestamp(d).date()
            name = _IND_HOLIDAYS.get(d, "")
            return (1, name) if name else (0, "")
        except Exception:
            return 0, ""

    hol_info = dates.apply(_holiday_info)
    df["holiday_flag"] = hol_info.apply(lambda x: x[0]).values
    df["holiday_name"] = hol_info.apply(lambda x: x[1]).values

    # Per-row event uplift multipliers
    def _compute_uplifts(row):
        d = row.get(date_col)
        if pd.isna(d):
            d = datetime.date.today()
        else:
            try:
                d = pd.Timestamp(d).date()
            except Exception:
                d = datetime.date.today()

        sku = str(row.get(sku_col, "")) if sku_col else ""
        channel = str(row.get(channel_col, "retail")).lower() if channel_col else "retail"

        return pd.Series(get_event_uplift(
            date=d,
            sku_id=sku,
            channel=channel,
            covid_severity=int(row.get("covid_severity", 0)),
            is_ipl=bool(row.get("ipl_flag", 0)),
            is_state_election=bool(row.get("state_election_flag", 0)),
            is_national_election=bool(row.get("national_election_flag", 0)),
            holiday_name=str(row.get("holiday_name", "")),
        ))

    uplift_df = df.apply(_compute_uplifts, axis=1)
    for col in uplift_df.columns:
        df[col] = uplift_df[col].values

    # Channel × IPL interaction (numeric)
    if channel_col and channel_col in df.columns:
        df["ipl_channel_interaction"] = df["ipl_uplift_factor"] * df["ipl_flag"]
    else:
        df["ipl_channel_interaction"] = df["ipl_uplift_factor"] * df["ipl_flag"]

    # Demand pressure index: combined_event_index × (1 − covid_severity/3)
    df["demand_pressure_index"] = (
        df["combined_event_index"] * (1 - df["covid_severity"] / 3.0)
    ).round(4)

    return df


# ---------------------------------------------------------------------------
# License renewal features
# ---------------------------------------------------------------------------

def _add_license_renewal_features(
    df: pd.DataFrame,
    date_col: str,
    license_key_col: Optional[str] = None,
    license_validity_col: Optional[str] = None,
) -> pd.DataFrame:
    """
    Compute license-renewal proximity features.

    If a license_validity_date column is present:
      - days_to_license_expiry  : days until next expiry (negative = already expired)
      - license_active_flag     : 1 if license currently valid
      - license_expiry_30d_flag : 1 if expiry within 30 days (demand surge for pharma)
      - license_expiry_cyclical_sin/cos : cyclical encoding of days-to-expiry (0–365)

    If only a license_key is present (no dates), we create a presence flag only.
    """
    dt = pd.to_datetime(df[date_col], errors="coerce")

    # Presence-only flag
    if license_key_col and license_key_col in df.columns:
        df["license_key_present"] = df[license_key_col].notna().astype(int)
    else:
        df["license_key_present"] = 0

    if license_validity_col and license_validity_col in df.columns:
        validity = pd.to_datetime(df[license_validity_col], errors="coerce")
        days_diff = (validity - dt).dt.days.fillna(365)
        df["days_to_license_expiry"]   = days_diff
        df["license_active_flag"]      = (days_diff >= 0).astype(int)
        df["license_expiry_30d_flag"]  = ((days_diff >= 0) & (days_diff <= 30)).astype(int)
        df["license_expiry_90d_flag"]  = ((days_diff >= 0) & (days_diff <= 90)).astype(int)

        # Cyclical encoding: normalise days within a 365-day renewal cycle
        cycle_pos = (days_diff % 365).clip(0, 364)
        df["license_cycle_sin"] = np.sin(2 * np.pi * cycle_pos / 365)
        df["license_cycle_cos"] = np.cos(2 * np.pi * cycle_pos / 365)
    else:
        # No validity date — fill with neutral values
        df["days_to_license_expiry"]  = 365
        df["license_active_flag"]     = 1
        df["license_expiry_30d_flag"] = 0
        df["license_expiry_90d_flag"] = 0
        df["license_cycle_sin"]       = 0.0
        df["license_cycle_cos"]       = 1.0

    return df


# ---------------------------------------------------------------------------
# Pack type & liquid features
# ---------------------------------------------------------------------------

def _add_pack_type_features(
    df: pd.DataFrame,
    pack_type_col: Optional[str] = None,
) -> pd.DataFrame:
    """
    Derive pack-type flags and category encoding.

    liquid_pack_flag  : 1 for liquid/RTD/tetra/PET/can formats
    bulk_pack_flag    : 1 for bulk/B2B/institutional sizes
    premium_pack_flag : 1 for premium/gift-pack formats
    pack_type_encoded : label-encoded integer
    """
    LIQUID_KEYWORDS  = {"liquid", "rtd", "tetra", "pet", "can", "bottle", "flask", "ml", "ltr", "litre", "liter"}
    BULK_KEYWORDS    = {"bulk", "drum", "pallet", "institutional", "hd", "kg", "kgs", "ton", "sack"}
    PREMIUM_KEYWORDS = {"gift", "premium", "luxury", "deluxe", "special", "combo", "hamper"}

    if pack_type_col and pack_type_col in df.columns:
        raw = df[pack_type_col].astype(str).str.lower().str.strip()
        df["liquid_pack_flag"]  = raw.apply(lambda v: 1 if any(k in v for k in LIQUID_KEYWORDS) else 0)
        df["bulk_pack_flag"]    = raw.apply(lambda v: 1 if any(k in v for k in BULK_KEYWORDS) else 0)
        df["premium_pack_flag"] = raw.apply(lambda v: 1 if any(k in v for k in PREMIUM_KEYWORDS) else 0)
    else:
        # Infer from SKU if pack_type column not present
        if "sku_id" in df.columns:
            sku_lower = df["sku_id"].astype(str).str.lower()
            df["liquid_pack_flag"]  = sku_lower.apply(lambda v: 1 if any(k in v for k in LIQUID_KEYWORDS) else 0)
            df["bulk_pack_flag"]    = sku_lower.apply(lambda v: 1 if any(k in v for k in BULK_KEYWORDS) else 0)
            df["premium_pack_flag"] = sku_lower.apply(lambda v: 0)  # can't infer from SKU
        else:
            df["liquid_pack_flag"]  = 0
            df["bulk_pack_flag"]    = 0
            df["premium_pack_flag"] = 0

    return df


# ---------------------------------------------------------------------------
# Warehouse region features
# ---------------------------------------------------------------------------

def _add_warehouse_features(
    df: pd.DataFrame,
    warehouse_col: Optional[str] = None,
) -> pd.DataFrame:
    """
    Derive region from warehouse ID prefix (e.g. WH-MUM-01 → Mumbai → West).
    Adds warehouse_region (text) and warehouse_region_encoded (integer).
    """
    CITY_REGION_MAP = {
        "mum": "West",  "bom": "West", "pun": "West",  "ahm": "West",
        "del": "North", "ncr": "North", "noi": "North", "grg": "North", "gur": "North",
        "blr": "South", "ban": "South", "che": "South", "hyd": "South", "coc": "South",
        "kol": "East",  "pat": "East",  "bhu": "East",
        "luc": "Central", "bho": "Central", "nag": "Central",
    }

    if warehouse_col and warehouse_col in df.columns:
        def _extract_region(wh_id: str) -> str:
            if pd.isna(wh_id) or wh_id.strip() == "":
                return "Unknown"
            parts = str(wh_id).lower().replace("-", " ").replace("_", " ").split()
            for part in parts:
                for prefix, region in CITY_REGION_MAP.items():
                    if part.startswith(prefix):
                        return region
            return "Other"

        df["warehouse_region"] = df[warehouse_col].apply(_extract_region)
    elif "state" in df.columns:
        STATE_REGION_MAP = {
            "Maharashtra": "West", "Gujarat": "West", "Rajasthan": "West", "Goa": "West",
            "Delhi": "North", "Uttar Pradesh": "North", "Haryana": "North",
            "Punjab": "North", "Himachal Pradesh": "North", "Uttarakhand": "North",
            "Karnataka": "South", "Tamil Nadu": "South", "Andhra Pradesh": "South",
            "Telangana": "South", "Kerala": "South",
            "West Bengal": "East", "Bihar": "East", "Odisha": "East",
            "Madhya Pradesh": "Central", "Chhattisgarh": "Central",
        }
        df["warehouse_region"] = df["state"].map(STATE_REGION_MAP).fillna("Other")
    else:
        df["warehouse_region"] = "Unknown"

    le = LabelEncoder()
    df["warehouse_region_encoded"] = le.fit_transform(df["warehouse_region"].astype(str))
    return df


# ---------------------------------------------------------------------------
# Days since last sale
# ---------------------------------------------------------------------------

def _add_days_since_last_sale(
    df: pd.DataFrame,
    date_col: str,
    qty_col: str,
    sku_col: Optional[str],
) -> pd.DataFrame:
    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")
    df = df.sort_values([sku_col, date_col] if sku_col else [date_col]).reset_index(drop=True)

    def _days_since(grp: pd.DataFrame) -> pd.Series:
        result = np.full(len(grp), 0.0)
        last_sale_date = None
        for i, (_, row) in enumerate(grp.iterrows()):
            qty = row.get(qty_col, 0)
            if pd.notna(qty) and qty > 0:
                last_sale_date = row[date_col]
            if last_sale_date is not None and pd.notna(row[date_col]):
                result[i] = (row[date_col] - last_sale_date).days
        return pd.Series(result, index=grp.index)

    if sku_col and sku_col in df.columns:
        df["days_since_last_sale"] = df.groupby(sku_col, group_keys=False).apply(_days_since)
    else:
        df["days_since_last_sale"] = _days_since(df)

    df["days_since_last_sale"] = df["days_since_last_sale"].fillna(0)
    return df


# ---------------------------------------------------------------------------
# Lag & rolling features
# ---------------------------------------------------------------------------

def _add_lag_features(df, qty_col, sku_col, lag_periods):
    if sku_col and sku_col in df.columns:
        for lag in lag_periods:
            df[f"lag_{lag}"] = df.groupby(sku_col)[qty_col].shift(lag)
    else:
        for lag in lag_periods:
            df[f"lag_{lag}"] = df[qty_col].shift(lag)
    return df


def _add_rolling_features(df, qty_col, sku_col, windows):
    if sku_col and sku_col in df.columns:
        grouped = df.groupby(sku_col)[qty_col]
        for w in windows:
            df[f"rolling_mean_{w}"] = grouped.transform(lambda x: x.shift(1).rolling(w, min_periods=1).mean())
            df[f"rolling_std_{w}"]  = grouped.transform(lambda x: x.shift(1).rolling(w, min_periods=1).std().fillna(0))
            df[f"rolling_min_{w}"]  = grouped.transform(lambda x: x.shift(1).rolling(w, min_periods=1).min())
            df[f"rolling_max_{w}"]  = grouped.transform(lambda x: x.shift(1).rolling(w, min_periods=1).max())
    else:
        for w in windows:
            s = df[qty_col].shift(1)
            df[f"rolling_mean_{w}"] = s.rolling(w, min_periods=1).mean()
            df[f"rolling_std_{w}"]  = s.rolling(w, min_periods=1).std().fillna(0)
            df[f"rolling_min_{w}"]  = s.rolling(w, min_periods=1).min()
            df[f"rolling_max_{w}"]  = s.rolling(w, min_periods=1).max()
    return df


# ---------------------------------------------------------------------------
# STL decomposition
# ---------------------------------------------------------------------------

def _add_stl_features(df, qty_col, sku_col, date_col, period=52):
    df["stl_trend"] = np.nan
    df["stl_seasonal"] = np.nan
    df["stl_residual"] = np.nan

    def _decompose(grp):
        qty = grp[qty_col].values.astype(float)
        n = len(qty)
        if n < period * 2:
            grp = grp.copy()
            grp["stl_trend"] = np.nan
            grp["stl_seasonal"] = np.nan
            grp["stl_residual"] = np.nan
            return grp
        try:
            stl = STL(qty, period=min(period, n // 2), robust=True)
            res = stl.fit()
            grp = grp.copy()
            grp["stl_trend"] = res.trend
            grp["stl_seasonal"] = res.seasonal
            grp["stl_residual"] = res.resid
        except Exception:
            grp = grp.copy()
            grp["stl_trend"] = np.nan
            grp["stl_seasonal"] = np.nan
            grp["stl_residual"] = np.nan
        return grp

    if sku_col and sku_col in df.columns:
        df = df.groupby(sku_col, group_keys=False).apply(_decompose)
    else:
        df = _decompose(df)
    return df


# ---------------------------------------------------------------------------
# Categorical encoding
# ---------------------------------------------------------------------------

def _encode_categoricals(df, cols=None):
    if cols is None:
        cols = [c for c in [
            "sales_channel", "warehouse_id", "state", "region",
            "pack_type", "warehouse_region",
        ] if c in df.columns]
    encoding_maps: Dict[str, Dict[str, int]] = {}
    for col in cols:
        if col not in df.columns:
            continue
        le = LabelEncoder()
        df[col + "_encoded"] = le.fit_transform(df[col].astype(str).fillna("unknown"))
        encoding_maps[col] = {str(cls): int(i) for i, cls in enumerate(le.classes_)}
    return df, encoding_maps


# ---------------------------------------------------------------------------
# Master engineer function
# ---------------------------------------------------------------------------

def engineer_features(
    df: pd.DataFrame,
    date_col: str = "date",
    sku_col: str = "sku_id",
    qty_col: str = "sales_quantity",
    channel_col: Optional[str] = None,
    state_col: Optional[str] = None,
    warehouse_col: Optional[str] = None,
    pack_type_col: Optional[str] = None,
    license_key_col: Optional[str] = None,
    license_validity_col: Optional[str] = None,
    lag_periods: Optional[List[int]] = None,
    rolling_windows: Optional[List[int]] = None,
    stl_period: int = 52,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Full feature engineering pipeline.

    Auto-detects channel/state/warehouse/pack_type columns if not specified.
    Returns (feature_df, feature_metadata).
    """
    if lag_periods is None:
        lag_periods = DEFAULT_LAG_PERIODS
    if rolling_windows is None:
        rolling_windows = DEFAULT_ROLLING_WINDOWS

    df = df.copy()
    df[date_col] = pd.to_datetime(df[date_col], errors="coerce")

    # Auto-detect optional column names if not passed explicitly
    def _find_col(*candidates) -> Optional[str]:
        for c in candidates:
            if c in df.columns:
                return c
        return None

    if channel_col is None:
        channel_col = _find_col("sales_channel", "channel")
    if state_col is None:
        state_col = _find_col("state", "region", "zone", "geography")
    if warehouse_col is None:
        warehouse_col = _find_col("warehouse_id", "warehouse", "depot", "dc_id")
    if pack_type_col is None:
        pack_type_col = _find_col("pack_type", "pack_size", "packaging", "formulation")
    if license_key_col is None:
        license_key_col = _find_col("license_key", "license_renewal_key", "renewal_key", "license_no")
    if license_validity_col is None:
        license_validity_col = _find_col(
            "license_validity", "validity_date", "expiry_date",
            "license_expiry", "renewal_date", "valid_upto",
        )

    sku_present = sku_col in df.columns
    df = df.sort_values([sku_col, date_col] if sku_present else [date_col]).reset_index(drop=True)

    # 1. Temporal
    df = _add_temporal_features(df, date_col)

    # 2. Business events (IPL, elections, COVID, holidays) — with uplift weights
    df = _add_business_event_features(df, date_col, sku_col if sku_present else None,
                                      channel_col, state_col)

    # 3. License renewal
    df = _add_license_renewal_features(df, date_col, license_key_col, license_validity_col)

    # 4. Pack type / liquid flags
    df = _add_pack_type_features(df, pack_type_col)

    # 5. Warehouse region
    df = _add_warehouse_features(df, warehouse_col)

    # 6. Time-series features (requires qty)
    if qty_col in df.columns:
        df = _add_days_since_last_sale(df, date_col, qty_col, sku_col if sku_present else None)
        df = _add_lag_features(df, qty_col, sku_col if sku_present else None, lag_periods)
        df = _add_rolling_features(df, qty_col, sku_col if sku_present else None, rolling_windows)
        df = _add_stl_features(df, qty_col, sku_col if sku_present else None, date_col, stl_period)

    # 7. Categorical encoding
    df, encoding_maps = _encode_categoricals(df)

    # 8. Drop non-numeric text columns that were only used for derivation
    drop_text = [c for c in ["holiday_name", "warehouse_region"] if c in df.columns]
    df = df.drop(columns=drop_text, errors="ignore")

    # 9. Build metadata
    feature_cols = [c for c in df.columns if c not in [date_col, sku_col, qty_col]]

    _TYPE_MAP = {
        "lag_":               "lag",
        "rolling_":           "rolling",
        "stl_":               "decomposition",
        "_sin":               "cyclical",
        "_cos":               "cyclical",
        "_flag":              "event",
        "_factor":            "event",
        "_index":             "event",
        "_severity":          "event",
        "_interaction":       "event",
        "_encoded":           "categorical_encoded",
        "license_":           "license",
        "liquid_":            "pack_type",
        "bulk_":              "pack_type",
        "premium_":           "pack_type",
        "warehouse_region":   "categorical_encoded",
    }

    def _classify(col: str) -> str:
        for prefix, ftype in _TYPE_MAP.items():
            if prefix in col:
                return ftype
        return "temporal"

    feature_metadata: Dict[str, Any] = {
        "features": {},
        "encoding_maps": encoding_maps,
        "lag_periods": lag_periods,
        "rolling_windows": rolling_windows,
        "total_features": len(feature_cols),
        "optional_columns_detected": {
            "channel":  channel_col,
            "state":    state_col,
            "warehouse": warehouse_col,
            "pack_type": pack_type_col,
            "license_key": license_key_col,
            "license_validity": license_validity_col,
        },
    }

    for col in feature_cols:
        ftype = _classify(col)
        dtype = str(df[col].dtype)
        num = pd.api.types.is_numeric_dtype(df[col])
        feature_metadata["features"][col] = {
            "type":           ftype,
            "dtype":          dtype,
            "non_null_count": int(df[col].notna().sum()),
            "mean":           float(df[col].mean()) if num else None,
            "std":            float(df[col].std())  if num else None,
        }

    return df, feature_metadata
