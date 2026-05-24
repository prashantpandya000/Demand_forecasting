"""
Statistical forecasting models for DemandIQ.
Includes: SMA, ExponentialSmoothing (Holt-Winters), ARIMA, SARIMA, Prophet.
"""

from __future__ import annotations

import itertools
import warnings
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")

from ml.models.base_model import BaseModel


# ---------------------------------------------------------------------------
# Simple Moving Average
# ---------------------------------------------------------------------------

class SimpleMovingAverage(BaseModel):
    """Predicts using the rolling mean of the last N periods."""

    def __init__(self, window: int = 4):
        super().__init__()
        self.window = window
        self._last_values: Optional[np.ndarray] = None
        self._mean: float = 0.0

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "SimpleMovingAverage":
        y = y_train.values.astype(float)
        self._last_values = y[-self.window:] if len(y) >= self.window else y
        self._mean = float(np.mean(self._last_values))
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        n = len(X_test)
        preds = []
        history = list(self._last_values) if self._last_values is not None else [self._mean]
        for _ in range(n):
            window_vals = history[-self.window:] if len(history) >= self.window else history
            pred = float(np.mean(window_vals))
            preds.append(pred)
            history.append(pred)
        return np.array(preds)

    def get_name(self) -> str:
        return f"SMA_{self.window}"


# ---------------------------------------------------------------------------
# Exponential Smoothing (Holt-Winters)
# ---------------------------------------------------------------------------

class ExponentialSmoothingModel(BaseModel):
    """Holt-Winters triple exponential smoothing via statsmodels."""

    def __init__(
        self,
        trend: Optional[str] = "add",
        seasonal: Optional[str] = "add",
        seasonal_periods: int = 12,
        damped_trend: bool = True,
    ):
        super().__init__()
        self.trend = trend
        self.seasonal = seasonal
        self.seasonal_periods = seasonal_periods
        self.damped_trend = damped_trend
        self._model_fit = None
        self._last_index = None
        self._freq = None

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "ExponentialSmoothingModel":
        from statsmodels.tsa.holtwinters import ExponentialSmoothing

        y = y_train.values.astype(float)
        n = len(y)

        # Adjust if series too short for seasonal model
        sp = self.seasonal_periods if n >= self.seasonal_periods * 2 else None
        seasonal = self.seasonal if sp is not None else None
        trend = self.trend

        try:
            model = ExponentialSmoothing(
                y,
                trend=trend,
                seasonal=seasonal,
                seasonal_periods=sp,
                damped_trend=self.damped_trend if trend else False,
            )
            self._model_fit = model.fit(optimized=True, remove_bias=True)
        except Exception:
            # Fallback to simple exponential smoothing
            model = ExponentialSmoothing(y, trend=None, seasonal=None)
            self._model_fit = model.fit(optimized=True)

        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        n = len(X_test)
        forecast = self._model_fit.forecast(n)
        return np.maximum(forecast, 0)

    def get_name(self) -> str:
        return "ExponentialSmoothing"


# ---------------------------------------------------------------------------
# ARIMA
# ---------------------------------------------------------------------------

class ARIMAModel(BaseModel):
    """Auto-select ARIMA order (p,d,q) by minimizing AIC over a search space."""

    def __init__(self, max_order: int = 3):
        super().__init__()
        self.max_order = max_order
        self._model_fit = None
        self._best_order = (1, 1, 1)
        self._history: Optional[np.ndarray] = None

    def _select_order(self, y: np.ndarray) -> tuple:
        from statsmodels.tsa.arima.model import ARIMA

        best_aic = np.inf
        best_order = (1, 1, 1)
        p_range = range(0, min(self.max_order + 1, 4))
        d_range = range(0, 3)
        q_range = range(0, min(self.max_order + 1, 4))

        for p, d, q in itertools.product(p_range, d_range, q_range):
            if p == 0 and d == 0 and q == 0:
                continue
            try:
                model = ARIMA(y, order=(p, d, q))
                result = model.fit()
                if result.aic < best_aic:
                    best_aic = result.aic
                    best_order = (p, d, q)
            except Exception:
                continue
        return best_order

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "ARIMAModel":
        from statsmodels.tsa.arima.model import ARIMA

        y = y_train.values.astype(float)
        self._history = y.copy()

        if len(y) >= 20:
            self._best_order = self._select_order(y)
        else:
            self._best_order = (1, 1, 0)

        model = ARIMA(y, order=self._best_order)
        self._model_fit = model.fit()
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        n = len(X_test)
        forecast = self._model_fit.forecast(steps=n)
        return np.maximum(np.array(forecast), 0)

    def get_name(self) -> str:
        p, d, q = self._best_order
        return f"ARIMA({p},{d},{q})"


# ---------------------------------------------------------------------------
# SARIMA
# ---------------------------------------------------------------------------

class SARIMAModel(BaseModel):
    """Seasonal ARIMA — detects seasonal period (7/12/52) automatically."""

    def __init__(self, seasonal_period: Optional[int] = None):
        super().__init__()
        self._seasonal_period = seasonal_period
        self._model_fit = None
        self._order = (1, 1, 1)
        self._seasonal_order = (1, 0, 1, 12)

    def _detect_period(self, y: np.ndarray) -> int:
        """Heuristic: if len >= 104 use 52, elif >= 24 use 12, else 7."""
        if len(y) >= 104:
            return 52
        elif len(y) >= 24:
            return 12
        return 7

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "SARIMAModel":
        from statsmodels.tsa.statespace.sarimax import SARIMAX

        y = y_train.values.astype(float)
        period = self._seasonal_period or self._detect_period(y)

        if len(y) < period * 2:
            # Fall back to simpler config
            period = min(period, len(y) // 2) if len(y) > 4 else 2

        self._seasonal_order = (1, 0, 1, period)

        try:
            model = SARIMAX(
                y,
                order=(1, 1, 1),
                seasonal_order=self._seasonal_order,
                enforce_stationarity=False,
                enforce_invertibility=False,
            )
            self._model_fit = model.fit(disp=False, maxiter=200)
        except Exception:
            from statsmodels.tsa.arima.model import ARIMA
            self._model_fit = ARIMA(y, order=(1, 1, 1)).fit()

        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        n = len(X_test)
        forecast = self._model_fit.forecast(steps=n)
        return np.maximum(np.array(forecast), 0)

    def get_name(self) -> str:
        return f"SARIMA({self._seasonal_order[3]})"


# ---------------------------------------------------------------------------
# Prophet
# ---------------------------------------------------------------------------

class ProphetModel(BaseModel):
    """Facebook Prophet wrapper with holiday support and configurable seasonality."""

    def __init__(
        self,
        yearly_seasonality: bool = True,
        weekly_seasonality: bool = True,
        daily_seasonality: bool = False,
        country_holidays: str = "IN",
        changepoint_prior_scale: float = 0.05,
    ):
        super().__init__()
        self.yearly_seasonality = yearly_seasonality
        self.weekly_seasonality = weekly_seasonality
        self.daily_seasonality = daily_seasonality
        self.country_holidays = country_holidays
        self.changepoint_prior_scale = changepoint_prior_scale
        self._model = None
        self._last_date: Optional[pd.Timestamp] = None
        self._freq: str = "D"

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "ProphetModel":
        from prophet import Prophet

        # Build Prophet-format DataFrame
        date_col = None
        for col in X_train.columns:
            if col.lower() in ("date", "ds"):
                date_col = col
                break

        if date_col:
            ds = pd.to_datetime(X_train[date_col], errors="coerce")
        elif isinstance(X_train.index, pd.DatetimeIndex):
            ds = X_train.index.to_series().reset_index(drop=True)
        else:
            # Fallback: generate a dummy date series
            ds = pd.date_range(start="2020-01-01", periods=len(y_train), freq="D")

        prophet_df = pd.DataFrame({"ds": ds.values, "y": y_train.values})
        prophet_df = prophet_df.dropna()

        self._last_date = pd.to_datetime(prophet_df["ds"].iloc[-1])
        # Infer frequency
        if len(prophet_df) > 1:
            median_gap = (
                pd.to_datetime(prophet_df["ds"]).diff().dropna().median().days
            )
            if median_gap >= 25:
                self._freq = "MS"
            elif median_gap >= 6:
                self._freq = "W"
            else:
                self._freq = "D"

        model = Prophet(
            yearly_seasonality=self.yearly_seasonality,
            weekly_seasonality=self.weekly_seasonality,
            daily_seasonality=self.daily_seasonality,
            changepoint_prior_scale=self.changepoint_prior_scale,
            interval_width=0.95,
        )
        try:
            model.add_country_holidays(country_name=self.country_holidays)
        except Exception:
            pass

        model.fit(prophet_df)
        self._model = model
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        n = len(X_test)
        future = self._model.make_future_dataframe(periods=n, freq=self._freq, include_history=False)
        forecast = self._model.predict(future)
        preds = forecast["yhat"].values[:n]
        return np.maximum(preds, 0)

    def predict_with_intervals(self, n: int) -> pd.DataFrame:
        """Return DataFrame with yhat, yhat_lower, yhat_upper."""
        future = self._model.make_future_dataframe(periods=n, freq=self._freq, include_history=False)
        forecast = self._model.predict(future)
        cols = ["ds", "yhat", "yhat_lower", "yhat_upper", "trend", "additive_terms"]
        available = [c for c in cols if c in forecast.columns]
        return forecast[available].head(n)

    def get_name(self) -> str:
        return "Prophet"
