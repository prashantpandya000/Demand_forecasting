"""
Schema detector — fuzzy-matches uploaded column names to canonical field names.
Uses fuzzywuzzy for similarity scoring.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple
import pandas as pd
from fuzzywuzzy import fuzz, process

# ---------------------------------------------------------------------------
# Canonical field definitions
# ---------------------------------------------------------------------------

COMPULSORY_FIELDS: Dict[str, List[str]] = {
    "date": [
        "date", "order_date", "sale_date", "transaction_date", "invoice_date",
        "period", "week", "month", "year_month", "time", "timestamp",
        "dispatch_date", "ship_date", "delivery_date",
    ],
    "sku_id": [
        "sku_id", "sku", "product_id", "product_code", "item_id", "item_code",
        "article_id", "article_code", "material", "part_number", "barcode",
        "asin", "variant_id",
    ],
    "sales_quantity": [
        "sales_quantity", "quantity", "qty", "units_sold", "sales_units",
        "demand", "volume", "pieces", "sold_qty", "dispatch_qty",
        "shipped_qty", "offtake", "sales_vol",
    ],
    "sales_channel": [
        "sales_channel", "channel", "platform", "marketplace", "store_type",
        "fulfilment_channel", "fulfillment_channel", "trade_channel", "channel_name",
        "distribution_channel", "outlet_type", "retailer_type", "customer_type",
        "channel_type", "mode_of_sale", "channel_category",
    ],
}

OPTIONAL_FIELDS: Dict[str, List[str]] = {
    # ── Financial ───────────────────────────────────────────────────────────────
    "revenue": [
        "revenue", "net_revenue", "gross_revenue", "sales_value",
        "amount", "net_sales", "total_sales", "sale_amount", "gmv", "turnover",
    ],
    "price_per_unit": [
        "price_per_unit", "unit_price", "mrp", "selling_price", "price",
        "asp", "avg_price", "rate", "rate_per_unit",
    ],
    # ── Geography ───────────────────────────────────────────────────────────────
    "state": [
        "state", "province", "state_name", "geo_state", "state_code",
        "delivery_state", "ship_to_state",
    ],
    "region": [
        "region", "zone", "territory", "geo_region", "area", "cluster",
        "sales_zone", "distributor_zone",
    ],
    # ── Supply chain ────────────────────────────────────────────────────────────
    "warehouse_id": [
        "warehouse_id", "warehouse", "wh_id", "warehouse_code", "depot",
        "dc_id", "distribution_center", "fulfillment_center", "fc_id",
        "dispatch_warehouse", "source_warehouse", "storage_location",
    ],
    # ── Product attributes ──────────────────────────────────────────────────────
    "pack_type": [
        "pack_type", "pack_size", "packaging", "pack_format", "uom",
        "unit_of_measure", "case_pack", "formulation", "form",
        "liquid", "solid", "bulk", "variant", "pack_description",
        "product_form", "dosage_form",
    ],
    # ── Promotions & demand events ───────────────────────────────────────────────
    "promo_flag": [
        "promo_flag", "promotion", "is_promo", "promo", "discount_flag",
        "campaign", "offer", "on_deal", "discounted", "promotional_price",
    ],
    "ipl_week_flag": [
        "ipl_week_flag", "ipl_flag", "ipl_week", "ipl", "cricket_event",
        "ipl_match_week",
    ],
    "holiday_flag": [
        "holiday_flag", "is_holiday", "public_holiday", "national_holiday",
        "holiday", "festive_day",
    ],
    "election_flag": [
        "election_flag", "election_week", "is_election", "election",
        "state_election", "national_election", "election_period",
    ],
    "covid_flag": [
        "covid_flag", "covid_period", "lockdown_flag", "covid_severity",
        "lockdown_level", "restriction_level", "pandemic_flag",
    ],
    # ── Inventory ───────────────────────────────────────────────────────────────
    "stock_level": [
        "stock_level", "inventory", "on_hand", "stock", "closing_stock",
        "inventory_level", "available_qty", "opening_stock", "inventory_on_hand",
    ],
    "return_qty": [
        "return_qty", "returns", "returned", "sales_return", "cancelled_qty",
        "refund_qty", "reversal_qty",
    ],
    # ── License / regulatory ────────────────────────────────────────────────────
    "license_renewal_key": [
        "license_renewal_key", "license_key", "renewal_key", "license_no",
        "license_number", "registration_key", "permit_no", "license_id",
        "drug_license", "fssai_no", "gstin", "license_code",
    ],
    "license_validity": [
        "license_validity", "validity_date", "expiry_date", "license_expiry",
        "renewal_date", "valid_upto", "valid_till", "license_valid_till",
        "expiration_date", "renewal_due_date", "license_end_date",
    ],
}

ALL_FIELDS: Dict[str, List[str]] = {**COMPULSORY_FIELDS, **OPTIONAL_FIELDS}
COMPULSORY_KEYS = set(COMPULSORY_FIELDS.keys())
OPTIONAL_KEYS = set(OPTIONAL_FIELDS.keys())

# Minimum similarity score to accept a mapping
MATCH_THRESHOLD = 55


# ---------------------------------------------------------------------------
# Core matching logic
# ---------------------------------------------------------------------------

def _best_match(
    col: str,
    aliases: List[str],
    threshold: int = MATCH_THRESHOLD,
) -> Tuple[int, str]:
    """Return (best_score, best_alias) for a column vs alias list."""
    col_lower = col.lower().strip().replace(" ", "_").replace("-", "_")
    best_score = 0
    best_alias = ""
    for alias in aliases:
        score = fuzz.token_set_ratio(col_lower, alias)
        if score > best_score:
            best_score = score
            best_alias = alias
    return best_score, best_alias


def detect_schema(
    df: pd.DataFrame,
) -> Dict[str, Any]:
    """
    Fuzzy-match DataFrame columns to canonical field names.

    Returns
    -------
    {
        "column_mapping": {canonical: original_col_or_null},
        "mapping_confidence": {canonical: score},
        "missing_compulsory": [canonical_name, ...],
        "matched_optional": [canonical_name, ...],
        "unmapped_columns": [original_col, ...],
        "suggestions": [{"canonical": ..., "original": ..., "score": ...}]
    }
    """
    columns = list(df.columns)
    col_lower_map: Dict[str, str] = {
        c.lower().strip().replace(" ", "_").replace("-", "_"): c for c in columns
    }

    assigned: Dict[str, Tuple[str, int]] = {}  # canonical -> (original_col, score)
    used_originals: set = set()

    # First pass — exact / near-exact matches (score >= 90)
    for canonical, aliases in ALL_FIELDS.items():
        for orig_lower, orig in col_lower_map.items():
            if orig in used_originals:
                continue
            score, _ = _best_match(orig_lower, aliases, threshold=90)
            if score >= 90 and canonical not in assigned:
                assigned[canonical] = (orig, score)
                used_originals.add(orig)
                break

    # Second pass — fuzzy matches for remaining canonicals
    for canonical, aliases in ALL_FIELDS.items():
        if canonical in assigned:
            continue
        best_score = 0
        best_orig: Optional[str] = None
        for orig_lower, orig in col_lower_map.items():
            if orig in used_originals:
                continue
            score, _ = _best_match(orig_lower, aliases)
            if score > best_score:
                best_score = score
                best_orig = orig
        if best_score >= MATCH_THRESHOLD and best_orig is not None:
            assigned[canonical] = (best_orig, best_score)
            used_originals.add(best_orig)

    column_mapping: Dict[str, Optional[str]] = {}
    mapping_confidence: Dict[str, int] = {}
    suggestions: List[Dict[str, Any]] = []

    for canonical in ALL_FIELDS:
        if canonical in assigned:
            orig, score = assigned[canonical]
            column_mapping[canonical] = orig
            mapping_confidence[canonical] = score
            suggestions.append(
                {"canonical": canonical, "original": orig, "score": score, "auto_mapped": True}
            )
        else:
            column_mapping[canonical] = None
            mapping_confidence[canonical] = 0

    missing_compulsory = [
        c for c in COMPULSORY_KEYS if column_mapping.get(c) is None
    ]
    matched_optional = [
        c for c in OPTIONAL_KEYS if column_mapping.get(c) is not None
    ]
    unmapped_columns = [c for c in columns if c not in used_originals]

    return {
        "column_mapping": column_mapping,
        "mapping_confidence": mapping_confidence,
        "missing_compulsory": missing_compulsory,
        "matched_optional": matched_optional,
        "unmapped_columns": unmapped_columns,
        "suggestions": suggestions,
    }


def apply_column_mapping(
    df: pd.DataFrame,
    column_mapping: Dict[str, Optional[str]],
) -> pd.DataFrame:
    """
    Rename DataFrame columns using a confirmed canonical mapping.
    Only renames columns that are mapped; unmapped columns are kept as-is.
    """
    rename_map = {
        orig: canonical
        for canonical, orig in column_mapping.items()
        if orig is not None and orig in df.columns
    }
    return df.rename(columns=rename_map)
