"""
Business event calendars and category-level uplift coefficients for DemandIQ.

Each event carries a float multiplier representing expected demand impact:
  > 1.0  → uplift  (e.g. 1.30 = +30% demand)
  < 1.0  → suppression (e.g. 0.60 = -40% demand)
  = 1.0  → no expected impact

Weights are calibrated from industry norms for Indian FMCG / consumer goods.
Categories: beverages, icecream, water, snacks, personal_care, pharma, general
"""

from __future__ import annotations

import datetime
from typing import Dict, List, Tuple

import pandas as pd

# ---------------------------------------------------------------------------
# IPL Season Calendar (exact dates by edition)
# ---------------------------------------------------------------------------

IPL_SEASONS: List[Tuple[str, str]] = [
    ("2019-03-23", "2019-05-12"),
    ("2020-09-19", "2020-11-10"),   # COVID-shifted, UAE
    ("2021-04-09", "2021-05-02"),   # Phase 1 (halted due to COVID)
    ("2021-09-19", "2021-10-15"),   # Phase 2 (UAE)
    ("2022-03-26", "2022-05-29"),
    ("2023-03-31", "2023-05-28"),
    ("2024-03-22", "2024-05-26"),
    ("2025-03-21", "2025-05-25"),   # projected
]

# ---------------------------------------------------------------------------
# State & National Election Calendar (India)
# ---------------------------------------------------------------------------

# Format: (start_date, end_date, election_type, state_or_national)
ELECTION_WINDOWS: List[Tuple[str, str, str, str]] = [
    # National
    ("2019-04-11", "2019-05-23", "national", "all"),
    ("2024-04-19", "2024-06-01", "national", "all"),
    # Major state elections (sample — extend as needed)
    ("2019-10-21", "2019-10-21", "state", "Maharashtra"),
    ("2019-10-21", "2019-10-21", "state", "Haryana"),
    ("2020-11-03", "2020-11-10", "state", "Bihar"),
    ("2021-03-27", "2021-04-29", "state", "Tamil Nadu"),
    ("2021-03-27", "2021-04-29", "state", "West Bengal"),
    ("2022-02-10", "2022-03-07", "state", "Uttar Pradesh"),
    ("2022-02-12", "2022-03-05", "state", "Punjab"),
    ("2022-02-14", "2022-03-03", "state", "Uttarakhand"),
    ("2022-02-14", "2022-03-03", "state", "Goa"),
    ("2022-11-12", "2022-12-08", "state", "Gujarat"),
    ("2022-11-17", "2022-12-08", "state", "Himachal Pradesh"),
    ("2023-11-07", "2023-12-03", "state", "Rajasthan"),
    ("2023-11-07", "2023-12-03", "state", "Madhya Pradesh"),
    ("2023-11-07", "2023-12-03", "state", "Chhattisgarh"),
    ("2023-11-25", "2023-12-03", "state", "Telangana"),
    ("2024-04-26", "2024-05-13", "state", "Andhra Pradesh"),
    ("2024-04-26", "2024-05-13", "state", "Odisha"),
    ("2024-05-10", "2024-06-04", "state", "Arunachal Pradesh"),
    ("2024-09-05", "2024-10-05", "state", "Haryana"),
    ("2024-11-05", "2024-11-20", "state", "Maharashtra"),
    ("2024-11-13", "2024-11-20", "state", "Jharkhand"),
]

# ---------------------------------------------------------------------------
# COVID Severity Timeline (India)
#   0 = no impact, 1 = mild, 2 = moderate, 3 = severe lockdown
# ---------------------------------------------------------------------------

COVID_SEVERITY_PERIODS: List[Tuple[str, str, int]] = [
    ("2020-03-25", "2020-05-03", 3),   # Lockdown 1.0 + 2.0
    ("2020-05-04", "2020-05-31", 2),   # Lockdown 3.0 / 4.0 (partial unlock)
    ("2020-06-01", "2020-08-31", 1),   # Unlock 1.0 – 3.0
    ("2020-09-01", "2020-12-31", 1),   # Gradual unlock, festive
    ("2021-01-01", "2021-03-31", 1),   # Pre-second-wave
    ("2021-04-01", "2021-05-31", 2),   # Second wave, regional lockdowns
    ("2021-06-01", "2021-09-30", 1),   # Recovery
    ("2021-10-01", "2022-02-28", 0),   # Near-normal (festive + Omicron mild)
    ("2022-03-01", "9999-12-31", 0),   # Normal operations
]

# ---------------------------------------------------------------------------
# Major Indian Holiday Uplifts
# Diwali and Holi are date-shifted yearly — computed dynamically via `holidays` lib.
# These are additional named uplifts beyond what the holidays lib provides.
# ---------------------------------------------------------------------------

NAMED_HOLIDAY_UPLIFTS: Dict[str, float] = {
    # Key Indian festivals
    "diwali":           1.28,
    "holi":             1.18,
    "durga puja":       1.20,
    "navratri":         1.15,
    "eid ul-fitr":      1.22,
    "eid ul-adha":      1.18,
    "christmas":        1.12,
    "new year":         1.10,
    "independence day": 1.05,
    "republic day":     1.05,
    "onam":             1.20,
    "pongal":           1.15,
    "baisakhi":         1.12,
    "ganesh chaturthi": 1.18,
    # IPL (overridden per category below)
    "ipl":              1.20,
    # Generic holiday
    "public holiday":   1.08,
}

# ---------------------------------------------------------------------------
# Category-level event uplift coefficients
# Structure: {category_keyword: {event_key: multiplier}}
# ---------------------------------------------------------------------------

CATEGORY_EVENT_WEIGHTS: Dict[str, Dict[str, float]] = {
    "beverages": {
        "ipl":          1.32,   # IPL is peak season — cola, energy drinks spike
        "diwali":       1.20,
        "holi":         1.25,
        "summer":       1.35,   # Apr–Jun (months 4–6)
        "covid_1":      0.82,   # mild lockdown
        "covid_2":      0.65,   # moderate lockdown
        "covid_3":      0.38,   # severe lockdown (hospitality shut)
        "election":     0.95,   # minor disruption
    },
    "icecream": {
        "ipl":          1.22,
        "diwali":       1.10,
        "holi":         1.18,
        "summer":       1.80,   # massive summer peak
        "covid_1":      0.75,
        "covid_2":      0.55,
        "covid_3":      0.30,   # delivery supply chain broken
        "election":     0.97,
    },
    "water": {
        "ipl":          1.18,
        "diwali":       1.08,
        "summer":       1.55,
        "covid_1":      0.90,   # essential — less impacted
        "covid_2":      0.80,
        "covid_3":      0.70,
        "election":     0.98,
    },
    "snacks": {
        "ipl":          1.28,   # snacking during matches
        "diwali":       1.35,
        "holi":         1.22,
        "summer":       1.08,
        "covid_1":      0.85,
        "covid_2":      0.70,
        "covid_3":      0.50,
        "election":     0.96,
    },
    "pharma": {
        "ipl":          1.00,   # no impact
        "diwali":       1.05,
        "summer":       1.10,   # ORS, antacids
        "covid_1":      1.40,   # spike in medicines
        "covid_2":      1.60,
        "covid_3":      2.20,   # panic buying
        "election":     0.95,
        "license_expiry_30d": 1.20,   # demand surge before license expiry
    },
    "personal_care": {
        "ipl":          1.05,
        "diwali":       1.25,
        "holi":         1.10,
        "summer":       1.12,
        "covid_1":      0.80,
        "covid_2":      0.60,
        "covid_3":      0.40,   # salons/retail shut
        "election":     0.95,
    },
    "general": {   # default fallback
        "ipl":          1.15,
        "diwali":       1.20,
        "holi":         1.12,
        "summer":       1.05,
        "covid_1":      0.85,
        "covid_2":      0.70,
        "covid_3":      0.50,
        "election":     0.96,
    },
}

# Channel-level IPL uplift modifier (multiplied on top of category weight)
CHANNEL_IPL_MODIFIER: Dict[str, float] = {
    "retail":       1.00,
    "online":       0.92,   # slightly less for online vs in-store impulse buys
    "wholesale":    1.08,   # distributors stock up pre-IPL
    "modern_trade": 1.05,
    "general_trade": 1.10,
    "horeca":       1.20,   # hotels/restaurants benefit most from IPL evenings
}

# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

def _to_date(s: str) -> datetime.date:
    return datetime.datetime.strptime(s, "%Y-%m-%d").date()


def build_ipl_date_set() -> set:
    """Return set of all dates that fall within any IPL season."""
    dates = set()
    for start_str, end_str in IPL_SEASONS:
        start = _to_date(start_str)
        end = _to_date(end_str)
        current = start
        while current <= end:
            dates.add(current)
            current += datetime.timedelta(days=1)
    return dates


def build_election_df() -> pd.DataFrame:
    """Return DataFrame of election windows with columns: date, election_type, scope."""
    rows = []
    for start_str, end_str, etype, scope in ELECTION_WINDOWS:
        start = pd.Timestamp(start_str)
        end = pd.Timestamp(end_str)
        current = start
        while current <= end:
            rows.append({"date": current.date(), "election_type": etype, "scope": scope})
            current += pd.Timedelta(days=1)
    return pd.DataFrame(rows)


def get_covid_severity(date: datetime.date) -> int:
    """Return COVID severity (0–3) for a given date."""
    for start_str, end_str, severity in COVID_SEVERITY_PERIODS:
        start = _to_date(start_str)
        end = _to_date(end_str)
        if start <= date <= end:
            return severity
    return 0


def infer_category(sku_id: str) -> str:
    """Infer product category from SKU identifier string."""
    sku = sku_id.lower()
    if any(k in sku for k in ["cola", "beverage", "drink", "juice", "soda", "energy", "tea", "coffee", "chai"]):
        return "beverages"
    if any(k in sku for k in ["ice", "cream", "gelato", "kulfi"]):
        return "icecream"
    if any(k in sku for k in ["water", "aqua", "mineral"]):
        return "water"
    if any(k in sku for k in ["chips", "snack", "biscuit", "namkeen", "cracker", "cookie", "wafer"]):
        return "snacks"
    if any(k in sku for k in ["tablet", "capsule", "syrup", "medicine", "pharma", "drug", "ors", "sachet"]):
        return "pharma"
    if any(k in sku for k in ["shampoo", "soap", "cream", "lotion", "face", "hair", "skin", "deo"]):
        return "personal_care"
    return "general"


def get_event_uplift(
    date: datetime.date,
    sku_id: str = "",
    channel: str = "retail",
    covid_severity: int = 0,
    is_ipl: bool = False,
    is_state_election: bool = False,
    is_national_election: bool = False,
    holiday_name: str = "",
) -> Dict[str, float]:
    """
    Compute all event multiplier features for a single row.

    Returns dict of feature_name → float value.
    """
    category = infer_category(sku_id)
    weights = CATEGORY_EVENT_WEIGHTS.get(category, CATEGORY_EVENT_WEIGHTS["general"])
    channel_norm = channel.lower().replace(" ", "_").replace("-", "_")

    # IPL uplift
    ipl_multiplier = 1.0
    if is_ipl:
        base_ipl = weights.get("ipl", 1.15)
        ch_mod = CHANNEL_IPL_MODIFIER.get(channel_norm, 1.00)
        ipl_multiplier = round(base_ipl * ch_mod, 4)

    # COVID suppression factor
    covid_key = f"covid_{covid_severity}"
    covid_multiplier = weights.get(covid_key, 1.0) if covid_severity > 0 else 1.0

    # Election disruption
    election_multiplier = 1.0
    if is_national_election:
        election_multiplier = weights.get("election", 0.96) - 0.04   # national = bigger disruption
    elif is_state_election:
        election_multiplier = weights.get("election", 0.96)

    # Holiday uplift
    holiday_multiplier = 1.0
    if holiday_name:
        h_lower = holiday_name.lower()
        for keyword, uplift in NAMED_HOLIDAY_UPLIFTS.items():
            if keyword in h_lower:
                # Apply category-specific override where available
                cat_override = weights.get(keyword.split()[0], None)
                holiday_multiplier = cat_override if cat_override else uplift
                break
        else:
            holiday_multiplier = NAMED_HOLIDAY_UPLIFTS.get("public holiday", 1.08)

    # Summer season (Apr–Jun)
    month = date.month
    summer_multiplier = 1.0
    if month in (4, 5, 6):
        summer_multiplier = weights.get("summer", 1.05)

    # Combined demand index: geometric mean of all active multipliers
    active = [m for m in [ipl_multiplier, covid_multiplier, election_multiplier,
                           holiday_multiplier, summer_multiplier] if m != 1.0]
    combined = 1.0
    for m in active:
        combined *= m
    if active:
        combined = round(combined ** (1.0 / len(active)), 4)   # geometric mean

    return {
        "ipl_uplift_factor":       round(ipl_multiplier, 4),
        "covid_suppression_factor": round(covid_multiplier, 4),
        "election_disruption_factor": round(election_multiplier, 4),
        "holiday_uplift_factor":   round(holiday_multiplier, 4),
        "summer_uplift_factor":    round(summer_multiplier, 4),
        "combined_event_index":    combined,
    }
