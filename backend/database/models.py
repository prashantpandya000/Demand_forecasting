"""
SQLAlchemy ORM models for DemandIQ.
Tables: upload_sessions, cleaning_logs, forecast_runs, sku_metadata, model_results
"""

import datetime
from sqlalchemy import (
    Column,
    String,
    Integer,
    Float,
    Boolean,
    DateTime,
    Text,
    JSON,
    ForeignKey,
)
from sqlalchemy.orm import relationship
from database.connection import Base


class UploadSession(Base):
    __tablename__ = "upload_sessions"

    id = Column(String(64), primary_key=True, index=True)
    filename = Column(String(512), nullable=False)
    original_rows = Column(Integer, nullable=True)
    total_skus = Column(Integer, nullable=True)
    date_range_start = Column(DateTime, nullable=True)
    date_range_end = Column(DateTime, nullable=True)
    column_mapping = Column(JSON, nullable=True)        # {canonical: original_col}
    detected_columns = Column(JSON, nullable=True)      # [{name, dtype, completeness}]
    status = Column(String(32), default="uploaded")     # uploaded | cleaned | trained | forecasted
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    cleaning_logs = relationship("CleaningLog", back_populates="session", cascade="all, delete-orphan")
    forecast_runs = relationship("ForecastRun", back_populates="session", cascade="all, delete-orphan")
    sku_metadata = relationship("SKUMetadata", back_populates="session", cascade="all, delete-orphan")


class CleaningLog(Base):
    __tablename__ = "cleaning_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(String(64), ForeignKey("upload_sessions.id"), nullable=False, index=True)
    issue_type = Column(String(128), nullable=False)
    severity = Column(String(16), nullable=False)       # low | medium | high
    affected_rows = Column(Integer, default=0)
    description = Column(Text, nullable=True)
    suggested_fix = Column(Text, nullable=True)
    applied = Column(Boolean, default=False)
    applied_at = Column(DateTime, nullable=True)
    rows_affected_after = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    session = relationship("UploadSession", back_populates="cleaning_logs")


class ForecastRun(Base):
    __tablename__ = "forecast_runs"

    id = Column(String(64), primary_key=True, index=True)
    session_id = Column(String(64), ForeignKey("upload_sessions.id"), nullable=False, index=True)
    horizon_months = Column(Integer, nullable=False)
    metric_used = Column(String(32), default="rmse")
    models_used = Column(JSON, nullable=True)           # list of model names
    overall_mae = Column(Float, nullable=True)
    overall_rmse = Column(Float, nullable=True)
    overall_mape = Column(Float, nullable=True)
    overall_r2 = Column(Float, nullable=True)
    status = Column(String(32), default="pending")      # pending | running | complete | failed
    error_message = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    session = relationship("UploadSession", back_populates="forecast_runs")
    model_results = relationship("ModelResult", back_populates="forecast_run", cascade="all, delete-orphan")


class SKUMetadata(Base):
    __tablename__ = "sku_metadata"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(String(64), ForeignKey("upload_sessions.id"), nullable=False, index=True)
    sku_id = Column(String(256), nullable=False, index=True)
    total_records = Column(Integer, nullable=True)
    date_range_start = Column(DateTime, nullable=True)
    date_range_end = Column(DateTime, nullable=True)
    months_of_data = Column(Float, nullable=True)
    avg_weekly_sales = Column(Float, nullable=True)
    total_sales = Column(Float, nullable=True)
    zero_pct = Column(Float, nullable=True)
    missing_pct = Column(Float, nullable=True)
    channels = Column(JSON, nullable=True)
    warehouses = Column(JSON, nullable=True)
    best_model = Column(String(128), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    session = relationship("UploadSession", back_populates="sku_metadata")


class ModelResult(Base):
    __tablename__ = "model_results"

    id = Column(Integer, primary_key=True, autoincrement=True)
    forecast_run_id = Column(String(64), ForeignKey("forecast_runs.id"), nullable=False, index=True)
    sku_id = Column(String(256), nullable=False, index=True)
    model_name = Column(String(128), nullable=False)
    mae = Column(Float, nullable=True)
    mse = Column(Float, nullable=True)
    rmse = Column(Float, nullable=True)
    mape = Column(Float, nullable=True)
    mase = Column(Float, nullable=True)
    r2 = Column(Float, nullable=True)
    wape = Column(Float, nullable=True)
    bias = Column(Float, nullable=True)
    is_best = Column(Boolean, default=False)
    forecast_values = Column(JSON, nullable=True)       # [{date, value, ci_80_lo, ci_80_hi, ci_95_lo, ci_95_hi}]
    feature_importances = Column(JSON, nullable=True)   # {feature: importance}
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    forecast_run = relationship("ForecastRun", back_populates="model_results")
