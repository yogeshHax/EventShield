"""Shared calculation helpers for the intelligence engines."""
from __future__ import annotations

PRIORITY_WEIGHTS: dict[str, int] = {"critical": 4, "high": 3, "medium": 2, "low": 1}
PRIORITY_ORDER: dict[str, int] = {"critical": 0, "high": 1, "medium": 2, "low": 3}

# Impact thresholds (share of lost capability, 0..1).
THRESHOLD_FAILED = 0.6
THRESHOLD_DEGRADED = 0.25
THRESHOLD_WARNING = 0.02


def priority_weight(priority: str | None) -> int:
    return PRIORITY_WEIGHTS.get((priority or "medium").lower(), 2)


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def round1(value: float) -> float:
    return round(float(value) + 0.0, 1)


def round2(value: float) -> float:
    return round(float(value) + 1e-12, 2)


def to_minutes(hhmm: str) -> int:
    try:
        hours, minutes = hhmm.strip().split(":")
        return int(hours) * 60 + int(minutes)
    except (ValueError, AttributeError):
        return 9 * 60


def from_minutes(total: int) -> str:
    total = max(0, min(total, 23 * 60 + 59))
    return f"{total // 60:02d}:{total % 60:02d}"


def node_key(kind: str, node_id: int) -> str:
    return f"{kind}:{int(node_id)}"


def duration_minutes(start: str, end: str) -> int:
    return max(0, to_minutes(end) - to_minutes(start))
