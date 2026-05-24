"""
Upload API route — POST /api/upload
Accepts one or more CSV/Excel files, parses them, detects schema, returns session info.
Response shape matches the frontend UploadResponse TypeScript interface.
"""

from __future__ import annotations

import uuid
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel

from ingestion.parser import parse_file
from ingestion.schema_detector import detect_schema

router = APIRouter(prefix="/api", tags=["upload"])

# ---------------------------------------------------------------------------
# In-memory session store  (keyed by session_id)
# ---------------------------------------------------------------------------
session_store: Dict[str, Dict[str, Any]] = {}


# ---------------------------------------------------------------------------
# Response models (shapes match frontend TypeScript interfaces)
# ---------------------------------------------------------------------------

class ColumnMappingItem(BaseModel):
    """Matches frontend ColumnMapping interface."""
    detected_column: str
    mapped_field: str
    confidence: int
    data_type: str


class DateRange(BaseModel):
    start: Optional[str]
    end: Optional[str]


class UploadResponse(BaseModel):
    session_id: str
    filename: str
    total_rows: int
    sku_count: int
    date_range: DateRange
    detected_columns: List[str]           # just column names
    column_mapping: List[ColumnMappingItem]
    completeness_stats: Dict[str, float]  # {col_name: pct}
    preview_rows: List[Dict[str, Any]]
    missing_required_fields: List[str]
    matched_optional_fields: List[str]


# ---------------------------------------------------------------------------
# Route
# ---------------------------------------------------------------------------

@router.post("/upload", response_model=UploadResponse)
async def upload_file(files: List[UploadFile] = File(...)):
    """
    Accept one or more CSV/Excel files.
    If multiple files are uploaded, they are concatenated (union of columns).
    """
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")

    allowed_extensions = (".csv", ".xlsx", ".xls")
    dfs: List[pd.DataFrame] = []
    filenames: List[str] = []

    for f in files:
        filename = f.filename or "upload.csv"
        if not filename.lower().endswith(allowed_extensions):
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type: {filename}. Use CSV or Excel.",
            )
        raw = await f.read()
        if len(raw) == 0:
            raise HTTPException(status_code=400, detail=f"File is empty: {filename}")
        try:
            df, _ = parse_file(raw, filename)
            dfs.append(df)
            filenames.append(filename)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=f"Parsing failed for {filename}: {exc}")

    # Merge multiple files
    if len(dfs) == 1:
        df = dfs[0]
    else:
        df = pd.concat(dfs, ignore_index=True)

    combined_filename = filenames[0] if len(filenames) == 1 else f"{len(filenames)} files"

    # Schema detection
    schema_result = detect_schema(df)
    column_mapping_dict: Dict[str, Optional[str]] = schema_result["column_mapping"]
    mapping_confidence: Dict[str, int] = schema_result["mapping_confidence"]

    # Compute date range and SKU count using mapping
    date_range_start: Optional[str] = None
    date_range_end: Optional[str] = None
    sku_count = 0

    date_orig = column_mapping_dict.get("date")
    sku_orig = column_mapping_dict.get("sku_id")

    if date_orig and date_orig in df.columns:
        dates = pd.to_datetime(df[date_orig], errors="coerce").dropna()
        if len(dates) > 0:
            date_range_start = str(dates.min().strftime("%Y-%m-%d"))
            date_range_end = str(dates.max().strftime("%Y-%m-%d"))

    if sku_orig and sku_orig in df.columns:
        sku_count = int(df[sku_orig].nunique(dropna=True))

    # Completeness stats: {column_name: pct_non_null}
    total = len(df)
    completeness_stats: Dict[str, float] = {
        col: round(float(df[col].notna().sum()) / total * 100, 1) if total > 0 else 0.0
        for col in df.columns
    }

    # Build column_mapping list (matches frontend ColumnMapping[])
    # Invert: canonical → original  becomes  list of {detected_column, mapped_field, confidence, data_type}
    canonical_to_original: Dict[str, str] = {
        k: v for k, v in column_mapping_dict.items() if v is not None
    }
    original_to_canonical = {v: k for k, v in canonical_to_original.items()}

    column_mapping_list: List[ColumnMappingItem] = []
    for col in df.columns:
        canonical = original_to_canonical.get(col, "unmapped")
        confidence = mapping_confidence.get(canonical, 0) if canonical != "unmapped" else 0
        # Detect dtype
        dtype_str = str(df[col].dtype)
        if "datetime" in dtype_str:
            data_type = "date"
        elif "int" in dtype_str:
            data_type = "int"
        elif "float" in dtype_str:
            data_type = "float"
        elif "object" in dtype_str or "string" in dtype_str:
            data_type = "string"
        elif "bool" in dtype_str:
            data_type = "boolean"
        else:
            data_type = "unknown"

        column_mapping_list.append(ColumnMappingItem(
            detected_column=col,
            mapped_field=canonical,
            confidence=confidence,
            data_type=data_type,
        ))

    # Preview (first 20 rows, NaN → None)
    preview_df = df.head(20).where(pd.notnull(df.head(20)), other=None)
    preview_rows = preview_df.to_dict(orient="records")

    # Missing required fields
    required_canonical = ["date", "sku_id", "sales_quantity"]
    missing_required = [
        req for req in required_canonical
        if column_mapping_dict.get(req) is None
    ]

    # Store session
    session_id = str(uuid.uuid4())
    session_store[session_id] = {
        "df": df,
        "filename": combined_filename,
        "column_mapping": column_mapping_dict,
        "total_rows": len(df),
        "sku_count": sku_count,
        "date_range_start": date_range_start,
        "date_range_end": date_range_end,
        "cleaned_df": None,
        "featured_df": None,
        "training_result": None,
        "fitted_models": {},
        "cleaning_suggestions": {},
    }

    return UploadResponse(
        session_id=session_id,
        filename=combined_filename,
        total_rows=len(df),
        sku_count=sku_count,
        date_range=DateRange(start=date_range_start, end=date_range_end),
        detected_columns=list(df.columns),
        column_mapping=column_mapping_list,
        completeness_stats=completeness_stats,
        preview_rows=preview_rows,
        missing_required_fields=missing_required,
        matched_optional_fields=schema_result.get("matched_optional", []),
    )
