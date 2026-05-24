"""
DemandIQ Sample Data Generator
================================
Generates realistic FMCG synthetic datasets for development and testing.

Products:
  - ICE_CREAM_VANILLA_500ML  : strong summer seasonality
  - COLA_BEVERAGE_330ML      : IPL season spike + summer peak
  - MINERAL_WATER_1L         : steady with summer peak

Channels : retail, online
States   : Maharashtra, Karnataka, Delhi
Period   : 2021-01-04 to 2023-12-25 (weekly, Monday anchored)
"""

import os
import random
import numpy as np
import pandas as pd
from datetime import date

# ─────────────────────────────────────────────
# Reproducibility
# ─────────────────────────────────────────────
SEED = 42
rng  = np.random.default_rng(SEED)
random.seed(SEED)

# ─────────────────────────────────────────────
# Constants
# ─────────────────────────────────────────────
SKUs = ["ICE_CREAM_VANILLA_500ML", "COLA_BEVERAGE_330ML", "MINERAL_WATER_1L"]

CHANNELS = ["retail", "online"]
STATES   = ["Maharashtra", "Karnataka", "Delhi"]

START_DATE = "2021-01-04"
END_DATE   = "2023-12-25"

# Base prices per unit (INR)
BASE_PRICES = {
    "ICE_CREAM_VANILLA_500ML": 120.0,
    "COLA_BEVERAGE_330ML":      35.0,
    "MINERAL_WATER_1L":         20.0,
}

# Baseline weekly sales (units) per channel
BASELINES = {
    ("ICE_CREAM_VANILLA_500ML", "retail"):  650,
    ("ICE_CREAM_VANILLA_500ML", "online"):  150,
    ("COLA_BEVERAGE_330ML",     "retail"):  950,
    ("COLA_BEVERAGE_330ML",     "online"):  250,
    ("MINERAL_WATER_1L",        "retail"): 1600,
    ("MINERAL_WATER_1L",        "online"):  400,
}

# State-level multipliers (demand index)
STATE_MUL = {
    "Maharashtra": 1.15,
    "Karnataka":   0.95,
    "Delhi":       0.90,
}

# ─────────────────────────────────────────────
# Seasonality helpers
# ─────────────────────────────────────────────

def _summer_factor(month: int, sku: str) -> float:
    """Return a multiplicative summer-peak factor for a given month."""
    if sku == "ICE_CREAM_VANILLA_500ML":
        # Apr-Jun peak (2.25x), Jan-Feb winter trough (0.50x)
        profile = {1: 0.52, 2: 0.50, 3: 0.80, 4: 1.55, 5: 2.25, 6: 2.20,
                   7: 1.60, 8: 1.30, 9: 1.00, 10: 0.85, 11: 0.65, 12: 0.55}
    elif sku == "COLA_BEVERAGE_330ML":
        # Moderate summer peak, IPL handled separately
        profile = {1: 0.90, 2: 0.88, 3: 1.05, 4: 1.20, 5: 1.35, 6: 1.30,
                   7: 1.15, 8: 1.10, 9: 1.00, 10: 0.95, 11: 0.92, 12: 0.95}
    else:  # MINERAL_WATER_1L
        profile = {1: 0.85, 2: 0.84, 3: 0.95, 4: 1.10, 5: 1.30, 6: 1.35,
                   7: 1.20, 8: 1.15, 9: 1.00, 10: 0.92, 11: 0.88, 12: 0.87}
    return profile[month]


def _ipl_factor(month: int, sku: str) -> float:
    """IPL season (Mar-May) boosts cola by ~30%."""
    if sku == "COLA_BEVERAGE_330ML" and month in (3, 4, 5):
        return 1.30
    return 1.0


def _covid_factor(dt: pd.Timestamp) -> float:
    """COVID lockdown dip: Mar-May 2021 (since data starts 2021)."""
    if dt.year == 2021 and dt.month in (3, 4, 5):
        return 0.60          # 40 % reduction
    return 1.0


# ─────────────────────────────────────────────
# Holiday calendar
# ─────────────────────────────────────────────

def _build_holiday_calendar() -> pd.DataFrame:
    """Return a DataFrame of Indian holidays 2021-2023 with state coverage."""
    rows = []

    # National holidays (affect all states)
    national = [
        # 2021
        ("2021-01-14", "Makar Sankranti"),
        ("2021-01-26", "Republic Day"),
        ("2021-03-29", "Holi"),
        ("2021-08-15", "Independence Day"),
        ("2021-10-15", "Dussehra"),
        ("2021-11-04", "Diwali"),
        ("2021-12-25", "Christmas"),
        # 2022
        ("2022-01-14", "Makar Sankranti"),
        ("2022-01-26", "Republic Day"),
        ("2022-03-18", "Holi"),
        ("2022-08-15", "Independence Day"),
        ("2022-10-05", "Dussehra"),
        ("2022-10-24", "Diwali"),
        ("2022-12-25", "Christmas"),
        # 2023
        ("2023-01-14", "Makar Sankranti"),
        ("2023-01-26", "Republic Day"),
        ("2023-03-08", "Holi"),
        ("2023-08-15", "Independence Day"),
        ("2023-10-24", "Dussehra"),
        ("2023-11-12", "Diwali"),
        ("2023-12-25", "Christmas"),
    ]
    for dt, name in national:
        for state in STATES:
            rows.append({"date": dt, "holiday_name": name, "state": state})

    # State-specific
    state_specific = [
        ("2021-05-01", "Maharashtra Day",   "Maharashtra"),
        ("2022-05-01", "Maharashtra Day",   "Maharashtra"),
        ("2023-05-01", "Maharashtra Day",   "Maharashtra"),
        ("2021-11-01", "Karnataka Rajyotsava", "Karnataka"),
        ("2022-11-01", "Karnataka Rajyotsava", "Karnataka"),
        ("2023-11-01", "Karnataka Rajyotsava", "Karnataka"),
    ]
    for dt, name, state in state_specific:
        rows.append({"date": dt, "holiday_name": name, "state": state})

    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"])
    return df.sort_values("date").reset_index(drop=True)


def _holiday_factor(dt: pd.Timestamp, holiday_dates: set, name_map: dict) -> float:
    """Return sales multiplier for the week containing a major holiday."""
    # Look ahead 7 days from Monday
    for offset in range(7):
        check = dt + pd.Timedelta(days=offset)
        if check in holiday_dates:
            name = name_map.get(check, "")
            if "Diwali" in name:
                return 1.15
            if "Christmas" in name or "Dussehra" in name or "Holi" in name:
                return 1.10
            return 1.05
    return 1.0


# ─────────────────────────────────────────────
# Promo schedule
# ─────────────────────────────────────────────

def _build_promo_weeks(weeks: pd.DatetimeIndex) -> set:
    """Randomly mark ~8% of weeks as promotional."""
    n_promo = max(1, int(len(weeks) * 0.08))
    chosen  = rng.choice(len(weeks), size=n_promo, replace=False)
    return set(weeks[chosen])


# ─────────────────────────────────────────────
# Main generation
# ─────────────────────────────────────────────

def generate_sales_data(holidays_df: pd.DataFrame) -> pd.DataFrame:
    weeks = pd.date_range(start=START_DATE, end=END_DATE, freq="W-MON")

    # Pre-build holiday lookup
    # Map date → holiday name (first hit wins)
    holiday_map: dict[pd.Timestamp, str] = {}
    for _, row in holidays_df.iterrows():
        d = pd.Timestamp(row["date"])
        if d not in holiday_map:
            holiday_map[d] = row["holiday_name"]
    holiday_dates = set(holiday_map.keys())

    rows = []

    for sku in SKUs:
        base_price = BASE_PRICES[sku]
        promo_weeks = _build_promo_weeks(weeks)

        for channel in CHANNELS:
            baseline = BASELINES[(sku, channel)]

            for state in STATES:
                state_mul = STATE_MUL[state]

                for week in weeks:
                    # ── Deterministic factors ──────────────────────────
                    season_f  = _summer_factor(week.month, sku)
                    ipl_f     = _ipl_factor(week.month, sku)
                    covid_f   = _covid_factor(week)
                    holiday_f = _holiday_factor(week, holiday_dates, holiday_map)

                    is_promo  = week in promo_weeks
                    promo_f   = 1.20 if is_promo else 1.0

                    # ── Channel online discount ────────────────────────
                    channel_f = 0.90 if channel == "online" else 1.0

                    # ── Compose mean ───────────────────────────────────
                    mu = (baseline
                          * season_f
                          * ipl_f
                          * covid_f
                          * holiday_f
                          * promo_f
                          * state_mul
                          * channel_f)

                    # ── Gaussian noise (8-12%) ─────────────────────────
                    noise_pct = rng.uniform(0.08, 0.12)
                    qty = max(0, rng.normal(mu, mu * noise_pct))
                    qty = int(round(qty))

                    # ── Price with minor weekly variation ──────────────
                    price = round(base_price * rng.uniform(0.97, 1.03), 2)

                    # ── Stock level: loosely correlated with sales ──────
                    # Higher sales → lower stock (sell-through effect)
                    stock_base = baseline * 3.5
                    stock = max(0, int(round(
                        stock_base * rng.uniform(0.5, 1.5) - qty * rng.uniform(0.1, 0.3)
                    )))

                    rows.append({
                        "date":           week.strftime("%Y-%m-%d"),
                        "sku_id":         sku,
                        "sales_quantity": qty,
                        "sales_channel":  channel,
                        "state":          state,
                        "price_per_unit": price,
                        "promo_flag":     int(is_promo),
                        "stock_level":    stock,
                    })

    df = pd.DataFrame(rows)

    # ── Inject missing values (~2%) ────────────────────────────────────
    n_missing = int(len(df) * 0.02)
    miss_idx  = rng.choice(df.index, size=n_missing, replace=False)
    df.loc[miss_idx, "sales_quantity"] = np.nan

    # ── Inject outliers (~1%) ──────────────────────────────────────────
    n_outliers = int(len(df) * 0.01)
    out_idx    = rng.choice(df.index, size=n_outliers, replace=False)
    # Some outliers are spikes (3-5x normal), others are near-zero
    for idx in out_idx:
        if rng.random() > 0.4:
            df.at[idx, "sales_quantity"] = df.at[idx, "sales_quantity"] * rng.uniform(3.0, 5.0) \
                if pd.notna(df.at[idx, "sales_quantity"]) else np.nan
        else:
            df.at[idx, "sales_quantity"] = rng.integers(0, 10)

    # Round quantities that are still floats (from noise) after outlier injection
    df["sales_quantity"] = df["sales_quantity"].apply(
        lambda x: int(round(x)) if pd.notna(x) else np.nan
    )

    df = df.sort_values(["date", "sku_id", "state", "sales_channel"]).reset_index(drop=True)
    return df


# ─────────────────────────────────────────────
# Entry point
# ─────────────────────────────────────────────

if __name__ == "__main__":
    script_dir   = os.path.dirname(os.path.abspath(__file__))
    output_dir   = script_dir  # write into sample_data/

    print("DemandIQ Sample Data Generator")
    print("=" * 40)

    # 1. Holidays
    print("Generating holiday calendar …")
    holidays_df = _build_holiday_calendar()
    holidays_path = os.path.join(output_dir, "holidays.csv")
    holidays_df.to_csv(holidays_path, index=False)
    print(f"  Saved {len(holidays_df):,} rows  →  {holidays_path}")

    # 2. Sales data
    print("Generating sales data (this may take a few seconds) …")
    sales_df = generate_sales_data(holidays_df)
    sales_path = os.path.join(output_dir, "sales_data.csv")
    sales_df.to_csv(sales_path, index=False)
    print(f"  Saved {len(sales_df):,} rows  →  {sales_path}")

    # 3. Quick stats
    print("\nQuick stats:")
    print(f"  Date range   : {sales_df['date'].min()}  →  {sales_df['date'].max()}")
    print(f"  SKUs         : {sorted(sales_df['sku_id'].unique())}")
    print(f"  Channels     : {sorted(sales_df['sales_channel'].unique())}")
    print(f"  States       : {sorted(sales_df['state'].unique())}")
    print(f"  Missing qty  : {sales_df['sales_quantity'].isna().sum():,} "
          f"({sales_df['sales_quantity'].isna().mean()*100:.1f}%)")
    print(f"  Promo weeks  : {sales_df['promo_flag'].sum():,} rows flagged")

    # 4. README
    readme_path = os.path.join(output_dir, "README.md")
    readme_content = """# DemandIQ Sample Data

Synthetic FMCG dataset for development, testing, and demo purposes.

## Files

| File | Description |
|------|-------------|
| `sales_data.csv` | Weekly sales transactions (primary dataset) |
| `holidays.csv` | Indian public holiday calendar 2021-2023 |

## sales_data.csv — Column Reference

| Column | Type | Description |
|--------|------|-------------|
| `date` | YYYY-MM-DD | Week start date (Monday) |
| `sku_id` | string | Product identifier |
| `sales_quantity` | int / NaN | Units sold that week (~2% missing) |
| `sales_channel` | string | `retail` or `online` |
| `state` | string | Indian state |
| `price_per_unit` | float | Selling price in INR (±3% weekly variation) |
| `promo_flag` | 0/1 | 1 = promotional week (+20% uplift) |
| `stock_level` | int | End-of-week stock on hand |

## SKUs

| SKU | Baseline (retail/wk) | Key Pattern |
|-----|----------------------|-------------|
| ICE_CREAM_VANILLA_500ML | ~650 units | Strong summer peak (Apr-Jun 2.25x), winter trough (0.5x) |
| COLA_BEVERAGE_330ML | ~950 units | IPL season spike (Mar-May +30%), moderate summer peak |
| MINERAL_WATER_1L | ~1600 units | Steady with summer peak (Jun 1.35x) |

## Channels

| Channel | Volume Share | Notes |
|---------|-------------|-------|
| retail  | ~80% | Dominant; affected by in-store promos |
| online  | ~20% | 10% lower base price; same seasonality |

## States

| State | Demand Index | Notes |
|-------|-------------|-------|
| Maharashtra | 1.15 | Largest market |
| Karnataka | 0.95 | Mid-tier |
| Delhi | 0.90 | Slightly lower |

## Built-in Effects

- **COVID dip** : Mar-May 2021 — sales reduced by 40% (lockdown simulation)
- **Summer peak** : Apr-Jun each year
- **IPL season** : Mar-May — cola +30%
- **Diwali** : +15% for all SKUs
- **Christmas / Dussehra / Holi** : +10%
- **Promotions** : ~8% of weeks per SKU/channel combination, +20% uplift
- **Gaussian noise** : 8-12% per observation
- **Missing values** : ~2% of `sales_quantity` set to NaN
- **Outliers** : ~1% of rows — either 3-5x spikes or near-zero drops

## Regenerating

```bash
cd sample_data
python generate_sample.py
```

Requires: `pandas`, `numpy`

## Disclaimer

All data is synthetically generated. Any resemblance to real products, companies,
or market data is coincidental.
"""
    with open(readme_path, "w", encoding="utf-8") as f:
        f.write(readme_content)
    print(f"\nREADME written  →  {readme_path}")
    print("\nDone.")
