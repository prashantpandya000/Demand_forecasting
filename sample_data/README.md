# DemandIQ Sample Data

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
