"""
Weighted Ensemble model for DemandIQ.
Combines predictions from multiple models using inverse-MAE weighting.
"""

from __future__ import annotations

from typing import Dict, List, Optional

import numpy as np
import pandas as pd

from ml.models.base_model import BaseModel


class WeightedEnsemble(BaseModel):
    """
    Combine predictions from multiple fitted models using inverse-MAE weights.

    Higher-accuracy models (lower MAE) receive proportionally more weight.
    If all MAEs are zero, equal weighting is used.
    """

    def __init__(
        self,
        models: List[BaseModel],
        validation_maes: List[float],
    ):
        """
        Parameters
        ----------
        models : list of fitted BaseModel instances
        validation_maes : list of MAE values for each model (from validation set)
        """
        super().__init__()
        if len(models) != len(validation_maes):
            raise ValueError("models and validation_maes must have the same length.")
        self.models = models
        self.validation_maes = validation_maes
        self._weights: np.ndarray = self._compute_weights(validation_maes)

    @staticmethod
    def _compute_weights(maes: List[float]) -> np.ndarray:
        """Compute inverse-MAE normalized weights."""
        arr = np.array(maes, dtype=float)
        # Avoid division by zero
        arr = np.where(arr <= 0, 1e-6, arr)
        inv = 1.0 / arr
        return inv / inv.sum()

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "WeightedEnsemble":
        """
        Ensemble assumes component models are already fitted.
        This method is a no-op but marks the ensemble as fitted.
        """
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        """Return weighted average of each model's predictions."""
        all_preds = np.stack(
            [model.predict(X_test) for model in self.models],
            axis=0,
        )  # shape: (n_models, n_test)
        weighted = (all_preds * self._weights[:, np.newaxis]).sum(axis=0)
        return np.maximum(weighted, 0)

    def get_name(self) -> str:
        names = "+".join(m.get_name() for m in self.models)
        return f"WeightedEnsemble({names})"

    def get_weights_summary(self) -> Dict[str, float]:
        """Return {model_name: weight} dict."""
        return {m.get_name(): float(w) for m, w in zip(self.models, self._weights)}
