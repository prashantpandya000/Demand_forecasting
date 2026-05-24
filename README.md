# DemandIQ

### Universal AI-Powered Demand Forecasting Platform

DemandIQ is an end-to-end demand forecasting platform built for FMCG, retail, and supply-chain teams. Upload your historical sales data, configure your forecast horizon, choose from a library of statistical and ML models, and get actionable predictions with full explainability — all through a clean web UI backed by a production-grade FastAPI service.

---

## Features

- **Data Ingestion & Validation** — Upload CSV/Excel sales files, automatic schema detection, duplicate handling, and data-quality scoring with per-column anomaly reports
- **Feature Engineering Pipeline** — Automated lag features, rolling statistics, calendar encodings (day-of-week, week-of-year, holidays), promotional flags, and external regressor support
- **Multi-Model Forecasting** — Run one or more models simultaneously: statistical baselines (Naive, SES, Holt-Winters), classical time-series (ARIMA, SARIMA, Prophet), and gradient-boosting / deep-learning models (XGBoost, LightGBM, LSTM, N-BEATS)
- **Evaluation & Model Selection** — Walk-forward cross-validation with configurable windows, automatic best-model selection, and a rich metrics dashboard (MAE, RMSE, MAPE, WAPE, coverage)
- **Interactive Dashboard** — Forecast plots with confidence intervals, actuals overlay, model comparison charts, SKU/channel/region drill-down, and one-click CSV export

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Browser / UI                         │
│                  React + Vite (port 3000)                   │
└───────────────────────────┬─────────────────────────────────┘
                            │  REST / JSON
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    FastAPI Backend                           │
│                      (port 8000)                            │
│                                                             │
│  /upload  /forecast  /models  /metrics  /export             │
└────────┬──────────────────────────────────────┬────────────┘
         │                                      │
         ▼                                      ▼
┌─────────────────────┐             ┌───────────────────────┐
│    ML Pipeline      │             │  SQLite / PostgreSQL   │
│                     │             │                        │
│  • Preprocessing    │             │  • Uploaded datasets   │
│  • Feature eng.     │             │  • Forecast runs       │
│  • Model training   │             │  • Model artefacts     │
│  • Evaluation       │             │  • Metric history      │
│  • Inference        │             │                        │
└─────────────────────┘             └───────────────────────┘
```

---

## Quick Start

### Prerequisites

| Tool | Minimum Version |
|------|----------------|
| Python | 3.11+ |
| Node.js | 20+ |
| Docker + Docker Compose | 24+ (optional) |

---

### Without Docker

#### Backend

```bash
# 1. Create and activate a virtual environment
cd backend
python -m venv .venv

# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Copy environment config
cp ../.env.example .env

# 4. Start the API server
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

The API will be available at http://localhost:8000.
Interactive docs: http://localhost:8000/docs

#### Frontend

```bash
# In a new terminal
cd frontend

# 1. Install dependencies
npm install

# 2. Copy environment config
cp ../.env.example .env.local
# Edit .env.local and set: VITE_API_URL=http://localhost:8000

# 3. Start dev server
npm run dev
```

The UI will be available at http://localhost:3000.

---

### With Docker

```bash
# From the project root
docker-compose up --build
```

| Service | URL |
|---------|-----|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:8000 |
| API Docs | http://localhost:8000/docs |

To stop:
```bash
docker-compose down
```

To rebuild after code changes:
```bash
docker-compose up --build --force-recreate
```

---

## Sample Data

A realistic synthetic FMCG dataset is included for development and demo purposes.

### Generate

```bash
cd sample_data
pip install pandas numpy   # if not already installed
python generate_sample.py
```

This creates two files:

| File | Rows | Description |
|------|------|-------------|
| `sample_data/sales_data.csv` | ~9 400 | Weekly sales for 3 SKUs × 2 channels × 3 states, 2021-2023 |
| `sample_data/holidays.csv` | ~75 | Indian public holidays with state coverage |

### Load into DemandIQ

1. Open the UI at http://localhost:3000
2. Navigate to **Datasets → Upload**
3. Select `sample_data/sales_data.csv`
4. Map columns: `date`, `sku_id`, `sales_quantity`
5. Click **Validate & Import**

See `sample_data/README.md` for full column reference and built-in data effects.

---

## API Documentation

All endpoints are prefixed with `/api/v1`. Interactive Swagger docs available at `/docs`.

### Datasets

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/datasets/upload` | Upload a CSV/Excel file. Returns `dataset_id`. |
| `GET` | `/api/v1/datasets` | List all uploaded datasets. |
| `GET` | `/api/v1/datasets/{id}` | Get dataset metadata and quality report. |
| `DELETE` | `/api/v1/datasets/{id}` | Delete a dataset and its associated runs. |

**Upload example:**
```bash
curl -X POST http://localhost:8000/api/v1/datasets/upload \
  -F "file=@sample_data/sales_data.csv"
```

**Response:**
```json
{
  "dataset_id": "ds_a1b2c3",
  "rows": 9408,
  "columns": ["date","sku_id","sales_quantity","sales_channel","state","price_per_unit","promo_flag","stock_level"],
  "quality_score": 0.97,
  "issues": ["sales_quantity: 188 missing values (2.0%)"]
}
```

### Forecasts

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/v1/forecasts` | Create a new forecast run. |
| `GET` | `/api/v1/forecasts` | List all forecast runs. |
| `GET` | `/api/v1/forecasts/{id}` | Get forecast results and metrics. |
| `GET` | `/api/v1/forecasts/{id}/export` | Download forecast as CSV. |
| `DELETE` | `/api/v1/forecasts/{id}` | Delete a forecast run. |

**Create forecast example:**
```bash
curl -X POST http://localhost:8000/api/v1/forecasts \
  -H "Content-Type: application/json" \
  -d '{
    "dataset_id": "ds_a1b2c3",
    "target_column": "sales_quantity",
    "date_column": "date",
    "horizon": 12,
    "frequency": "W",
    "models": ["prophet", "xgboost"],
    "group_by": ["sku_id", "state"]
  }'
```

**Response:**
```json
{
  "forecast_id": "fc_x9y8z7",
  "status": "running",
  "created_at": "2024-01-15T10:30:00Z"
}
```

### Models

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/models` | List all available models with metadata. |
| `GET` | `/api/v1/models/{name}` | Get model details, parameters, and requirements. |

### Metrics

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/forecasts/{id}/metrics` | Get evaluation metrics for a completed run. |
| `GET` | `/api/v1/forecasts/{id}/metrics/compare` | Compare metrics across models in a run. |

### Health

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Service health check. |
| `GET` | `/api/v1/status` | Backend status including DB connectivity. |

---

## Pipeline Stages

### Stage 1 — Data Ingestion & Validation

Accepts CSV and Excel uploads up to `MAX_UPLOAD_SIZE_MB` (default 100 MB). The validator checks:

- **Schema detection**: Identifies date, target, group, and covariate columns automatically
- **Type coercion**: Parses date strings in ISO, DD/MM/YYYY, and MM-DD-YYYY formats
- **Quality scoring**: Reports missing-value rates, duplicate timestamps, negative quantities, and implausible outliers
- **Frequency inference**: Detects daily, weekly, or monthly cadence from the date column

### Stage 2 — Feature Engineering

Transforms raw time-series into model-ready feature matrices:

- **Lag features**: Configurable lags (e.g., t-1, t-4, t-52 for weekly data)
- **Rolling statistics**: Rolling mean, std, min, max over windows of 4/8/12/26 weeks
- **Calendar encodings**: Week-of-year, month, quarter, day-of-week, is_weekend, is_month_end
- **Holiday flags**: Merges with the holiday calendar; encodes distance-to-next-holiday
- **Promotional encoding**: Binary flag plus interaction terms with seasonal features
- **Fourier terms**: Sine/cosine pairs for multi-period seasonality without dummy explosion
- **Target encoding**: Group-level mean encoding for categorical features (SKU, region)

### Stage 3 — Model Training

Each model is trained independently per group (e.g., per SKU × channel × state) or globally with group embeddings, depending on model type:

- **Naive / SES / Holt-Winters**: Fit per series; fast, interpretable baselines
- **ARIMA / SARIMA**: Auto-order selection via AIC; per-series fitting
- **Prophet**: Additive decomposition with holiday regressors; handles missing data natively
- **XGBoost / LightGBM**: Trained on the full feature matrix; one global model with group features
- **LSTM**: Sequence-to-sequence model; requires ≥104 weeks of training data per group

### Stage 4 — Evaluation

Walk-forward (expanding window) cross-validation:

1. Train on weeks 1…N, predict weeks N+1…N+H
2. Slide window forward by H weeks, repeat
3. Aggregate metrics across all folds

Supports configurable `n_splits` (default 3) and `horizon` (default 12 weeks).

### Stage 5 — Inference & Export

Generates final forecasts with:

- **Point estimates**: Mean prediction for each future period
- **Prediction intervals**: 80% and 95% coverage bands (parametric or bootstrap)
- **Residual diagnostics**: ACF/PACF of residuals, Ljung-Box test for autocorrelation
- **Export formats**: CSV (date, group keys, forecast, lower_80, upper_80, lower_95, upper_95)

---

## Model Zoo

| Model | Type | Min. History | Seasonality | Regressors | Best For |
|-------|------|-------------|-------------|-----------|---------|
| `naive` | Statistical | 1 period | No | No | Quick baseline; sanity check |
| `ses` | Statistical | 4 periods | No | No | Stationary series with no trend |
| `holt_winters` | Statistical | 2 full cycles | Additive / Multiplicative | No | Short series with clear seasonality |
| `arima` | Statistical | 30 periods | Via differencing | No | Univariate; auto-order selection |
| `sarima` | Statistical | 2 full cycles | Yes | No | Strong seasonal patterns |
| `prophet` | Bayesian | 52 weeks | Multiple | Yes | Irregular holidays; missing data |
| `xgboost` | ML | 104 weeks | Via features | Yes | Many series; complex interactions |
| `lightgbm` | ML | 104 weeks | Via features | Yes | Same as XGBoost; faster on large data |
| `lstm` | Deep Learning | 156 weeks | Implicit | Yes | Very large datasets; non-linear patterns |
| `nbeats` | Deep Learning | 156 weeks | Implicit | No | Pure time-series; no covariates needed |

---

## Evaluation Metrics

| Metric | Formula | Interpretation |
|--------|---------|---------------|
| **MAE** | mean( \|y - ŷ\| ) | Average absolute error in original units; easy to communicate |
| **RMSE** | sqrt( mean( (y - ŷ)² ) ) | Penalises large errors more than MAE; same units as target |
| **MAPE** | mean( \|y - ŷ\| / y ) × 100 | Percentage error; undefined when y = 0 |
| **WAPE** | sum(\|y - ŷ\|) / sum(y) × 100 | Weighted version of MAPE; robust to zero actuals |
| **Bias** | mean(ŷ - y) | Systematic over- (+) or under-forecasting (-); should be near 0 |
| **Coverage 80%** | % intervals containing actual | Should be ~80%; lower = overconfident model |
| **Coverage 95%** | % intervals containing actual | Should be ~95% |
| **SMAPE** | mean( 2×\|y - ŷ\| / (\|y\| + \|ŷ\|) ) × 100 | Symmetric; bounded 0-200%; handles near-zero actuals better than MAPE |

---

## Configuration

All configuration is done via environment variables. Copy `.env.example` to `.env` and edit as needed.

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `sqlite:///./demandiq.db` | SQLAlchemy connection string. Use `postgresql://user:pass@host/db` for production. |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated list of allowed CORS origins. |
| `MAX_UPLOAD_SIZE_MB` | `100` | Maximum file upload size in megabytes. |
| `DEFAULT_FORECAST_HORIZON` | `3` | Default number of periods to forecast when not specified. |
| `SECRET_KEY` | `change-me-in-production` | Secret key for signing tokens. **Must be changed in production.** |

### Switching to PostgreSQL

```bash
# .env
DATABASE_URL=postgresql://demandiq:password@localhost:5432/demandiq

# docker-compose.yml — add a db service:
#   db:
#     image: postgres:16-alpine
#     environment:
#       POSTGRES_USER: demandiq
#       POSTGRES_PASSWORD: password
#       POSTGRES_DB: demandiq
#     volumes:
#       - pgdata:/var/lib/postgresql/data
```

---

## Contributing

Contributions are welcome. Please follow these steps:

1. **Fork** the repository and create a feature branch:
   ```bash
   git checkout -b feature/your-feature-name
   ```

2. **Install dev dependencies:**
   ```bash
   pip install -r backend/requirements-dev.txt
   npm install --prefix frontend
   ```

3. **Run the test suite** before opening a PR:
   ```bash
   # Backend
   cd backend && pytest --cov=. --cov-report=term-missing

   # Frontend
   cd frontend && npm run test
   ```

4. **Lint your code:**
   ```bash
   # Backend
   ruff check . && mypy .

   # Frontend
   npm run lint
   ```

5. **Open a Pull Request** against `main`. Include a description of what changed and why.

### Code Style

- Python: [Ruff](https://docs.astral.sh/ruff/) (Black-compatible formatting, isort)
- TypeScript/JS: ESLint + Prettier (config in `frontend/.eslintrc`)
- Commit messages: [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`)

### Reporting Issues

Please open a GitHub Issue with:
- A minimal reproducible example (dataset snippet or steps to reproduce)
- Expected vs. actual behaviour
- Environment details (OS, Python version, browser)

---

## License

MIT © DemandIQ Contributors
