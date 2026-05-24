"""
ML-based forecasting models for DemandIQ.
Includes: RandomForest, XGBoost, LightGBM, Ridge+Lasso.
"""

from __future__ import annotations

import warnings
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")

from ml.models.base_model import BaseModel

# Feature columns excluded from model input
_META_COLS = {"date", "sku_id", "sales_quantity", "ds", "y"}


def _get_feature_cols(df: pd.DataFrame) -> List[str]:
    """Return numeric feature columns suitable for ML models."""
    num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    return [c for c in num_cols if c not in _META_COLS]


# ---------------------------------------------------------------------------
# Random Forest
# ---------------------------------------------------------------------------

class RandomForestModel(BaseModel):
    """sklearn RandomForestRegressor with feature importance."""

    def __init__(
        self,
        n_estimators: int = 200,
        max_depth: Optional[int] = None,
        min_samples_leaf: int = 2,
        n_jobs: int = -1,
        random_state: int = 42,
    ):
        super().__init__()
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.n_jobs = n_jobs
        self.random_state = random_state
        self._model = None
        self._feature_cols: List[str] = []

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "RandomForestModel":
        from sklearn.ensemble import RandomForestRegressor

        self._feature_cols = _get_feature_cols(X_train)
        X = X_train[self._feature_cols].fillna(0).values
        y = y_train.values

        self._model = RandomForestRegressor(
            n_estimators=self.n_estimators,
            max_depth=self.max_depth,
            min_samples_leaf=self.min_samples_leaf,
            n_jobs=self.n_jobs,
            random_state=self.random_state,
        )
        self._model.fit(X, y)
        self._feature_importances = dict(
            zip(self._feature_cols, self._model.feature_importances_)
        )
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        X = X_test[self._feature_cols].fillna(0).values
        return np.maximum(self._model.predict(X), 0)

    def get_name(self) -> str:
        return "RandomForest"


# ---------------------------------------------------------------------------
# XGBoost
# ---------------------------------------------------------------------------

class XGBoostModel(BaseModel):
    """XGBRegressor with SHAP value support."""

    def __init__(
        self,
        n_estimators: int = 300,
        max_depth: int = 6,
        learning_rate: float = 0.05,
        subsample: float = 0.8,
        colsample_bytree: float = 0.8,
        reg_alpha: float = 0.01,
        reg_lambda: float = 1.0,
        random_state: int = 42,
        n_jobs: int = -1,
    ):
        super().__init__()
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.learning_rate = learning_rate
        self.subsample = subsample
        self.colsample_bytree = colsample_bytree
        self.reg_alpha = reg_alpha
        self.reg_lambda = reg_lambda
        self.random_state = random_state
        self.n_jobs = n_jobs
        self._model = None
        self._feature_cols: List[str] = []
        self._shap_values: Optional[np.ndarray] = None

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "XGBoostModel":
        from xgboost import XGBRegressor

        self._feature_cols = _get_feature_cols(X_train)
        X = X_train[self._feature_cols].fillna(0).values
        y = y_train.values

        self._model = XGBRegressor(
            n_estimators=self.n_estimators,
            max_depth=self.max_depth,
            learning_rate=self.learning_rate,
            subsample=self.subsample,
            colsample_bytree=self.colsample_bytree,
            reg_alpha=self.reg_alpha,
            reg_lambda=self.reg_lambda,
            random_state=self.random_state,
            n_jobs=self.n_jobs,
            verbosity=0,
        )
        self._model.fit(X, y)
        self._feature_importances = dict(
            zip(self._feature_cols, self._model.feature_importances_)
        )
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        X = X_test[self._feature_cols].fillna(0).values
        return np.maximum(self._model.predict(X), 0)

    def get_shap_values(self, X: pd.DataFrame) -> Optional[Dict[str, Any]]:
        """Compute SHAP values for the given data subset."""
        try:
            import shap
            X_vals = X[self._feature_cols].fillna(0).values
            explainer = shap.TreeExplainer(self._model)
            shap_vals = explainer.shap_values(X_vals)
            mean_abs = np.abs(shap_vals).mean(axis=0)
            return dict(zip(self._feature_cols, mean_abs.tolist()))
        except Exception:
            return None

    def get_name(self) -> str:
        return "XGBoost"


# ---------------------------------------------------------------------------
# LightGBM
# ---------------------------------------------------------------------------

class LightGBMModel(BaseModel):
    """LGBMRegressor with feature importance."""

    def __init__(
        self,
        n_estimators: int = 300,
        num_leaves: int = 63,
        learning_rate: float = 0.05,
        subsample: float = 0.8,
        colsample_bytree: float = 0.8,
        reg_alpha: float = 0.01,
        reg_lambda: float = 1.0,
        min_child_samples: int = 5,
        random_state: int = 42,
        n_jobs: int = -1,
    ):
        super().__init__()
        self.n_estimators = n_estimators
        self.num_leaves = num_leaves
        self.learning_rate = learning_rate
        self.subsample = subsample
        self.colsample_bytree = colsample_bytree
        self.reg_alpha = reg_alpha
        self.reg_lambda = reg_lambda
        self.min_child_samples = min_child_samples
        self.random_state = random_state
        self.n_jobs = n_jobs
        self._model = None
        self._feature_cols: List[str] = []

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "LightGBMModel":
        from lightgbm import LGBMRegressor

        self._feature_cols = _get_feature_cols(X_train)
        X = X_train[self._feature_cols].fillna(0).values
        y = y_train.values

        self._model = LGBMRegressor(
            n_estimators=self.n_estimators,
            num_leaves=self.num_leaves,
            learning_rate=self.learning_rate,
            subsample=self.subsample,
            colsample_bytree=self.colsample_bytree,
            reg_alpha=self.reg_alpha,
            reg_lambda=self.reg_lambda,
            min_child_samples=self.min_child_samples,
            random_state=self.random_state,
            n_jobs=self.n_jobs,
            verbosity=-1,
        )
        self._model.fit(X, y)
        importances = self._model.feature_importances_
        total = importances.sum() or 1
        self._feature_importances = dict(
            zip(self._feature_cols, (importances / total).tolist())
        )
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        X = X_test[self._feature_cols].fillna(0).values
        return np.maximum(self._model.predict(X), 0)

    def get_name(self) -> str:
        return "LightGBM"


# ---------------------------------------------------------------------------
# Ridge + Lasso
# ---------------------------------------------------------------------------

class RidgeLassoModel(BaseModel):
    """
    Runs both Ridge and Lasso with cross-validated alpha selection.
    Chooses the better one (lower CV RMSE) as the final model.
    """

    def __init__(self, cv: int = 5, alphas: Optional[List[float]] = None):
        super().__init__()
        self.cv = cv
        self.alphas = alphas or [0.01, 0.1, 1.0, 10.0, 100.0, 1000.0]
        self._model = None
        self._chosen: str = "Ridge"
        self._feature_cols: List[str] = []
        self._scaler = None

    def fit(self, X_train: pd.DataFrame, y_train: pd.Series) -> "RidgeLassoModel":
        from sklearn.linear_model import RidgeCV, LassoCV
        from sklearn.preprocessing import StandardScaler

        self._feature_cols = _get_feature_cols(X_train)
        X_raw = X_train[self._feature_cols].fillna(0).values
        y = y_train.values

        self._scaler = StandardScaler()
        X = self._scaler.fit_transform(X_raw)

        ridge = RidgeCV(alphas=self.alphas, cv=self.cv)
        ridge.fit(X, y)

        lasso = LassoCV(alphas=self.alphas, cv=self.cv, max_iter=5000)
        lasso.fit(X, y)

        ridge_preds = ridge.predict(X)
        lasso_preds = lasso.predict(X)

        ridge_rmse = float(np.sqrt(np.mean((y - ridge_preds) ** 2)))
        lasso_rmse = float(np.sqrt(np.mean((y - lasso_preds) ** 2)))

        if ridge_rmse <= lasso_rmse:
            self._model = ridge
            self._chosen = "Ridge"
        else:
            self._model = lasso
            self._chosen = "Lasso"

        # Feature importances as absolute coefficient values
        coefs = np.abs(self._model.coef_)
        total = coefs.sum() or 1
        self._feature_importances = dict(
            zip(self._feature_cols, (coefs / total).tolist())
        )
        self._is_fitted = True
        return self

    def predict(self, X_test: pd.DataFrame) -> np.ndarray:
        X_raw = X_test[self._feature_cols].fillna(0).values
        X = self._scaler.transform(X_raw)
        return np.maximum(self._model.predict(X), 0)

    def get_name(self) -> str:
        return f"RidgeLasso({self._chosen})"
