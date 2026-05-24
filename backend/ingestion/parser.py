"""
File parser for CSV and Excel files.
Returns a DataFrame plus column dtype metadata.
Handles encoding issues gracefully.
"""

import io
import chardet
import pandas as pd
from pathlib import Path
from typing import Tuple, List, Dict, Any


def _detect_encoding(raw: bytes) -> str:
    """Use chardet to detect byte-stream encoding."""
    result = chardet.detect(raw[:65536])
    return result.get("encoding") or "utf-8"


def _dtype_label(series: pd.Series) -> str:
    """Return a human-readable dtype label for a series."""
    dtype = series.dtype
    if pd.api.types.is_datetime64_any_dtype(dtype):
        return "datetime"
    if pd.api.types.is_bool_dtype(dtype):
        return "boolean"
    if pd.api.types.is_integer_dtype(dtype):
        return "integer"
    if pd.api.types.is_float_dtype(dtype):
        return "float"
    # Try to infer if the object column might be dates
    if dtype == object:
        sample = series.dropna().head(20).astype(str)
        try:
            pd.to_datetime(sample, infer_datetime_format=True)
            return "date_string"
        except Exception:
            pass
        return "string"
    return str(dtype)


def _column_stats(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """Build per-column metadata including completeness."""
    stats = []
    total = len(df)
    for col in df.columns:
        non_null = int(df[col].notna().sum())
        completeness = round(non_null / total * 100, 2) if total > 0 else 0.0
        unique_count = int(df[col].nunique(dropna=True))
        stats.append(
            {
                "name": col,
                "dtype": _dtype_label(df[col]),
                "completeness_pct": completeness,
                "non_null_count": non_null,
                "null_count": total - non_null,
                "unique_count": unique_count,
                "sample_values": df[col].dropna().head(5).astype(str).tolist(),
            }
        )
    return stats


def parse_file(
    file_bytes: bytes,
    filename: str,
    sheet_name: int = 0,
) -> Tuple[pd.DataFrame, List[Dict[str, Any]]]:
    """
    Parse a CSV or Excel file from raw bytes.

    Parameters
    ----------
    file_bytes : bytes
        Raw file content.
    filename : str
        Original filename — used to determine parser.
    sheet_name : int
        Which Excel sheet to load (0-indexed).

    Returns
    -------
    df : pd.DataFrame
    column_stats : list[dict]
        Per-column metadata with dtype and completeness.
    """
    ext = Path(filename).suffix.lower()

    if ext in (".xlsx", ".xlsm"):
        df = _parse_excel_xlsx(file_bytes, sheet_name)
    elif ext in (".xls",):
        df = _parse_excel_xls(file_bytes, sheet_name)
    elif ext == ".csv":
        df = _parse_csv(file_bytes)
    else:
        # Attempt CSV as fallback
        df = _parse_csv(file_bytes)

    # Strip whitespace from column names
    df.columns = [str(c).strip() for c in df.columns]

    # Drop completely empty rows / columns
    df = df.dropna(how="all").reset_index(drop=True)

    col_stats = _column_stats(df)
    return df, col_stats


def _parse_csv(raw: bytes) -> pd.DataFrame:
    """Try multiple encodings and separators."""
    encoding = _detect_encoding(raw)
    encodings_to_try = list(dict.fromkeys([encoding, "utf-8", "latin-1", "cp1252"]))

    separators = [",", ";", "\t", "|"]

    last_exc: Exception = RuntimeError("Unknown parse error")
    for enc in encodings_to_try:
        for sep in separators:
            try:
                df = pd.read_csv(
                    io.BytesIO(raw),
                    sep=sep,
                    encoding=enc,
                    low_memory=False,
                    on_bad_lines="skip",
                    engine="python",
                )
                if df.shape[1] > 1:
                    return df
            except Exception as exc:
                last_exc = exc
                continue

    # Last resort — read with default settings
    try:
        text = raw.decode(encodings_to_try[-1], errors="replace")
        return pd.read_csv(io.StringIO(text), on_bad_lines="skip", engine="python")
    except Exception as exc:
        raise ValueError(f"Could not parse CSV file: {exc}") from exc


def _parse_excel_xlsx(raw: bytes, sheet_name: int) -> pd.DataFrame:
    """Parse .xlsx using openpyxl engine."""
    try:
        return pd.read_excel(
            io.BytesIO(raw),
            sheet_name=sheet_name,
            engine="openpyxl",
        )
    except Exception as exc:
        raise ValueError(f"Could not parse XLSX file: {exc}") from exc


def _parse_excel_xls(raw: bytes, sheet_name: int) -> pd.DataFrame:
    """Parse .xls using xlrd engine."""
    try:
        return pd.read_excel(
            io.BytesIO(raw),
            sheet_name=sheet_name,
            engine="xlrd",
        )
    except Exception as exc:
        raise ValueError(f"Could not parse XLS file: {exc}") from exc
