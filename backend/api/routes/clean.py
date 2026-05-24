"""
Cleaning API routes.
POST /api/clean     → detect issues, return suggestions
POST /api/clean/apply → apply approved suggestions by ID, return audit log
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from cleaning.detector import detect_issues, CleaningSuggestion
from cleaning.cleaner import apply_cleaning
from api.routes.upload import session_store
from ingestion.schema_detector import apply_column_mapping

router = APIRouter(prefix="/api", tags=["clean"])


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------

class CleanRequest(BaseModel):
    session_id: str
    date_col: Optional[str] = "date"
    sku_col: Optional[str] = "sku_id"
    qty_col: Optional[str] = "sales_quantity"


class SuggestionOut(BaseModel):
    id: str
    issue_type: str
    severity: str
    affected_rows: int
    description: str
    suggested_fix: str
    auto_applicable: bool
    affected_skus: List[str]
    extra: Dict[str, Any]


class CleanDetectResponse(BaseModel):
    session_id: str
    total_rows: int
    issues_found: int
    suggestions: List[SuggestionOut]


class ApplyCleanRequest(BaseModel):
    session_id: str
    # Frontend sends approved suggestion IDs
    approved_ids: Optional[List[str]] = None
    # Legacy fallback: accept by issue_type
    approved_issue_types: Optional[List[str]] = None
    options: Optional[Dict[str, Any]] = None
    date_col: Optional[str] = "date"
    sku_col: Optional[str] = "sku_id"
    qty_col: Optional[str] = "sales_quantity"


class AuditEntry(BaseModel):
    operation: str
    rows_affected: int
    detail: str
    timestamp: str


class CleanedStats(BaseModel):
    rows_removed: int
    values_imputed: int
    outliers_capped: int
    duplicates_removed: int
    total_rows_before: int
    total_rows_after: int


class ApplyCleanResponse(BaseModel):
    session_id: str
    cleaned_stats: CleanedStats
    audit_log: List[Dict[str, Any]]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_canonical_df(session: Dict[str, Any]) -> pd.DataFrame:
    """Return DataFrame with canonical column names applied."""
    df = session.get("cleaned_df") or session.get("df")
    mapping = session.get("column_mapping", {})
    if df is not None and mapping:
        df = apply_column_mapping(df.copy(), mapping)
    return df


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.post("/clean", response_model=CleanDetectResponse)
async def detect_cleaning_issues(request: CleanRequest):
    """Run the data quality detector and return suggestions."""
    session = session_store.get(request.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = _get_canonical_df(session)
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data in session.")

    suggestions: List[CleaningSuggestion] = detect_issues(
        df=df,
        date_col=request.date_col or "date",
        sku_col=request.sku_col or "sku_id",
        qty_col=request.qty_col or "sales_quantity",
    )

    # Store suggestions in session keyed by id for apply step
    session["cleaning_suggestions"] = {s.id: s for s in suggestions}

    return CleanDetectResponse(
        session_id=request.session_id,
        total_rows=len(df),
        issues_found=len(suggestions),
        suggestions=[
            SuggestionOut(
                id=s.id,
                issue_type=s.issue_type,
                severity=s.severity,
                affected_rows=s.affected_rows,
                description=s.description,
                suggested_fix=s.suggested_fix,
                auto_applicable=s.auto_applicable,
                affected_skus=s.affected_skus,
                extra=s.extra,
            )
            for s in suggestions
        ],
    )


@router.post("/clean/apply", response_model=ApplyCleanResponse)
async def apply_cleaning_ops(request: ApplyCleanRequest):
    """Apply approved cleaning operations and return cleaned data summary."""
    session = session_store.get(request.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found.")

    df = _get_canonical_df(session)
    if df is None or len(df) == 0:
        raise HTTPException(status_code=400, detail="No data in session.")

    original_rows = len(df)
    date_col = request.date_col or "date"
    sku_col = request.sku_col or "sku_id"
    qty_col = request.qty_col or "sales_quantity"

    # Resolve approved issue types from IDs or direct list
    approved_issue_types: List[str] = []
    stored_suggestions: Dict[str, CleaningSuggestion] = session.get("cleaning_suggestions", {})

    if request.approved_ids:
        for sid in request.approved_ids:
            suggestion = stored_suggestions.get(sid)
            if suggestion and suggestion.issue_type not in approved_issue_types:
                approved_issue_types.append(suggestion.issue_type)
    elif request.approved_issue_types:
        approved_issue_types = request.approved_issue_types

    if not approved_issue_types:
        # Nothing to apply — return stats with no changes
        return ApplyCleanResponse(
            session_id=request.session_id,
            cleaned_stats=CleanedStats(
                rows_removed=0,
                values_imputed=0,
                outliers_capped=0,
                duplicates_removed=0,
                total_rows_before=original_rows,
                total_rows_after=original_rows,
            ),
            audit_log=[],
        )

    try:
        cleaned_df, audit_log = apply_cleaning(
            df=df,
            approved_issue_types=approved_issue_types,
            options=request.options or {},
            date_col=date_col,
            sku_col=sku_col,
            qty_col=qty_col,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Cleaning failed: {exc}")

    # Store cleaned DataFrame back in session
    session["cleaned_df"] = cleaned_df

    # Compute summary stats from audit log
    rows_removed = original_rows - len(cleaned_df)
    values_imputed = sum(
        e.get("rows_affected", 0) for e in audit_log
        if "impute" in e.get("operation", "").lower() or "fill" in e.get("operation", "").lower()
    )
    outliers_capped = sum(
        e.get("rows_affected", 0) for e in audit_log
        if "outlier" in e.get("operation", "").lower() or "winsor" in e.get("operation", "").lower()
    )
    duplicates_removed = sum(
        e.get("rows_affected", 0) for e in audit_log
        if "duplicate" in e.get("operation", "").lower()
    )

    # Enrich audit log entries with timestamp if missing
    now_str = datetime.datetime.utcnow().isoformat()
    for entry in audit_log:
        if "timestamp" not in entry:
            entry["timestamp"] = now_str

    return ApplyCleanResponse(
        session_id=request.session_id,
        cleaned_stats=CleanedStats(
            rows_removed=rows_removed,
            values_imputed=values_imputed,
            outliers_capped=outliers_capped,
            duplicates_removed=duplicates_removed,
            total_rows_before=original_rows,
            total_rows_after=len(cleaned_df),
        ),
        audit_log=audit_log,
    )
