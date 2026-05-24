"""
Abstract base class for all DemandIQ forecasting models.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, Dict, Optional

import numpy as np
import pandas as pd


class BaseModel(ABC):
    """
    Abstract base class all models must implement.

    Lifecycle
    ---------
    1. fit(X_train, y_train) — train the model
    2. predict(X_test) — return point predictions as np.ndarray
    3. get_metrics() — return dict of evaluation metrics (populated after evaluate())
    4. get_name() — return human-readable model name string
    """

    def __init__(self):
        self._metrics: Dict[str, float] = {}
        self._is_fitted: bool = False
        self._feature_importances: Optional[Dict[str, float]] = None

    @abstractmethod
    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "BaseModel":
        """Train the model. Must set self._is_fitted = True."""
        ...

    @abstractmethod
    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        """Return an array of point predictions."""
        ...

    @abstractmethod
    def get_name(self) -> str:
        """Return a human-readable model name."""
        ...

    def get_metrics(self) -> Dict[str, float]:
        """Return evaluation metrics populated after calling evaluate()."""
        return self._metrics

    def set_metrics(self, metrics: Dict[str, float]) -> None:
        """Store evaluation metrics."""
        self._metrics = metrics

    def get_feature_importances(self) -> Optional[Dict[str, float]]:
        """Return feature importances if available."""
        return self._feature_importances

    def is_fitted(self) -> bool:
        return self._is_fitted

    def __repr__(self) -> str:
        return f"{self.get_name()}(fitted={self._is_fitted})"
