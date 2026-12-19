"""Automated Stress Testing Engine.

Systematically simulates individual primary resource failures, pairwise combinations,
and backup-degraded outage cases using the deterministic simulation engine.
Uses NumPy for reproducible summary statistics.
"""
from __future__ import annotations

import itertools
from typing import Any

from ..schemas.simulation import SimulationRequest
from ..utils.calculations import PRIORITY_ORDER, round1, round2
from .simulation_engine import run_simulation

try:
    import numpy as np
except ImportError:  # pragma: no cover - optional runtime safeguard
    np = None  # type: ignore


def _stats(values: list[float]) -> dict[str, float]:
    if not values:
        return {"mean": 0.0, "max": 0.0, "min": 0.0, "p90": 0.0}
    if np is not None:
        arr = np.array(values, dtype=float)
        return {
            "mean": round1(float(np.mean(arr))),
            "max": round1(float(np.max(arr))),
            "min": round1(float(np.min(arr))),
            "p90": round1(float(np.percentile(arr, 90))),
        }
    s = sorted(values)
    idx = min(len(s) - 1, int(0.9 * (len(s) - 1)))
    return {
        "mean": round1(sum(s) / len(s)),
        "max": round1(s[-1]),
        "min": round1(s[0]),
        "p90": round1(s[idx]),
    }


def _recovery_difficulty(impact: float, has_backup: bool, unresolved: int) -> str:
    if unresolved > 0 or (impact >= 60 and not has_backup):
        return "hard"
    if impact >= 30 or not has_backup:
        return "moderate"
    return "low"


def run_stress_test(
    event: Any,
    resources: list[Any],
    activities: list[Any],
    dependencies: list[Any],
    *,
    include_pairwise: bool = True,
    include_backup_failure: bool = True,
    max_pairs: int = 15,
    severity: float = 1.0,
    duration_minutes: int = 120,
) -> dict[str, Any]:
    """Execute a deterministic vulnerability sweep and return ranked findings."""
    primaries = [r for r in resources if not r.is_backup]
    backups = [r for r in resources if r.is_backup and r.status != "failed"]
    backup_by_cat: dict[str, list[Any]] = {}
    for b in backups:
        if b.backup_for:
            backup_by_cat.setdefault(b.backup_for, []).append(b)

    scenarios: list[dict[str, Any]] = []
    activity_fail_count: dict[int, int] = {a.id: 0 for a in activities}
    activity_names = {a.id: a.name for a in activities}
    resource_impact_acc: dict[int, list[float]] = {r.id: [] for r in primaries}

    def execute_case(label: str, mode: str, target_ids: list[int], activated_backup_ids: list[int]) -> dict[str, Any]:
        req = SimulationRequest(
            scenario_name=label,
            target_resource_ids=target_ids,
            severity=severity,
            duration_minutes=duration_minutes,
            activated_backup_ids=activated_backup_ids,
        )
        res = run_simulation(event, resources, activities, dependencies, req)
        for aid in res["affected_activity_ids"]:
            activity_fail_count[aid] = activity_fail_count.get(aid, 0) + 1
        for rid_str, imp in res["resource_impacts"].items():
            rid = int(rid_str)
            if rid in resource_impact_acc:
                resource_impact_acc[rid].append(round1(imp * 100))

        target_cats = {r.category for r in primaries if r.id in target_ids}
        has_backup = any(cat in backup_by_cat for cat in target_cats)
        unresolved = res["schedule"]["counts"].get("unresolved", 0)
        entry = {
            "scenario_name": label,
            "mode": mode,
            "target_resource_ids": target_ids,
            "target_names": res["target_names"],
            "activated_backup_ids": activated_backup_ids,
            "severity": severity,
            "duration_minutes": duration_minutes,
            "impact_score": res["impact_score"],
            "resilience_before": res["resilience_before"],
            "resilience_after": res["resilience_after"],
            "resilience_drop": round1(res["resilience_before"] - res["resilience_after"]),
            "affected_resources": res["affected_counts"]["resources"],
            "affected_activities": res["affected_counts"]["activities"],
            "affected_rooms": res["affected_counts"]["rooms"],
            "unresolved_activities": unresolved,
            "has_backup_available": has_backup,
            "recovery_difficulty": _recovery_difficulty(res["impact_score"], has_backup, unresolved),
            "overall_state": res["overall_state"],
        }
        scenarios.append(entry)
        return entry

    # 1. Single primary resource failures (without backups)
    single_results: list[dict[str, Any]] = []
    for r in primaries:
        single_results.append(execute_case(f"Single failure: {r.name}", "single", [r.id], []))

    # 2. Backup-active vs backup-unavailable check for backed-up critical resources
    if include_backup_failure:
        for r in primaries:
            cat_backups = backup_by_cat.get(r.category, [])
            if cat_backups and r.priority in ("critical", "high"):
                execute_case(
                    f"With backup: {r.name}",
                    "with_backup",
                    [r.id],
                    [b.id for b in cat_backups],
                )

    # 3. Pairwise combinations among highest-impact single failures
    if include_pairwise and max_pairs > 0 and len(primaries) >= 2:
        ranked_single = sorted(
            single_results,
            key=lambda s: (s["impact_score"], s["affected_activities"]),
            reverse=True,
        )
        top_ids = [s["target_resource_ids"][0] for s in ranked_single[:8]]
        by_id = {r.id: r for r in primaries}
        for id_a, id_b in list(itertools.combinations(top_ids, 2))[:max_pairs]:
            name_a = by_id[id_a].name
            name_b = by_id[id_b].name
            execute_case(f"Combined: {name_a} + {name_b}", "pairwise", [id_a, id_b], [])

    scenarios_sorted = sorted(
        scenarios,
        key=lambda s: (s["impact_score"], s["affected_activities"], -s["resilience_after"]),
        reverse=True,
    )

    total_runs = max(1, len(scenarios))
    vulnerability_ranking = []
    for s in sorted(single_results, key=lambda x: (x["impact_score"], x["affected_activities"]), reverse=True):
        rid = s["target_resource_ids"][0]
        r_obj = next(r for r in primaries if r.id == rid)
        vulnerability_ranking.append(
            {
                "resource_id": rid,
                "name": r_obj.name,
                "category": r_obj.category,
                "priority": r_obj.priority,
                "solo_impact_score": s["impact_score"],
                "resilience_drop": s["resilience_drop"],
                "affected_activities": s["affected_activities"],
                "affected_resources": s["affected_resources"],
                "has_backup": s["has_backup_available"],
                "recovery_difficulty": s["recovery_difficulty"],
                "mean_exposure_across_tests": _stats(resource_impact_acc.get(rid, []))["mean"],
            }
        )

    failure_frequency = sorted(
        [
            {
                "activity_id": aid,
                "name": activity_names[aid],
                "failure_count": count,
                "failure_rate_percent": round1(100.0 * count / total_runs),
            }
            for aid, count in activity_fail_count.items()
        ],
        key=lambda x: (x["failure_count"], x["name"]),
        reverse=True,
    )

    # Compact vulnerability matrix (top resources x top impacted activities)
    top_matrix_resources = [v["resource_id"] for v in vulnerability_ranking[:8]]
    matrix: list[dict[str, Any]] = []
    for rid in top_matrix_resources:
        r_obj = next(r for r in primaries if r.id == rid)
        sim_res = run_simulation(
            event, resources, activities, dependencies,
            SimulationRequest(
                scenario_name=f"Matrix: {r_obj.name}",
                target_resource_ids=[rid],
                severity=severity,
                duration_minutes=duration_minutes,
                activated_backup_ids=[],
            ),
        )
        row_impacts = {
            a["name"]: round2(a["impact"] * 100)
            for a in sim_res["activity_states"]
        }
        matrix.append(
            {
                "resource_id": rid,
                "resource_name": r_obj.name,
                "category": r_obj.category,
                "impact_score": sim_res["impact_score"],
                "activity_impacts": row_impacts,
            }
        )

    critical_dependency_ranking = sorted(
        [
            {
                "resource_id": v["resource_id"],
                "name": v["name"],
                "category": v["category"],
                "priority_rank": PRIORITY_ORDER.get(v["priority"], 2),
                "solo_impact_score": v["solo_impact_score"],
                "mean_exposure_across_tests": v["mean_exposure_across_tests"],
            }
            for v in vulnerability_ranking
        ],
        key=lambda x: (x["solo_impact_score"], -x["priority_rank"]),
        reverse=True,
    )

    impacts = [s["impact_score"] for s in scenarios if s["mode"] != "with_backup"]
    return {
        "event_id": event.id,
        "total_scenarios_run": len(scenarios),
        "configuration": {
            "include_pairwise": include_pairwise,
            "include_backup_failure": include_backup_failure,
            "max_pairs": max_pairs,
            "severity": severity,
            "duration_minutes": duration_minutes,
        },
        "summary": {
            "impact_stats": _stats(impacts),
            "single_failure_count": len(single_results),
            "pairwise_count": sum(1 for s in scenarios if s["mode"] == "pairwise"),
            "with_backup_count": sum(1 for s in scenarios if s["mode"] == "with_backup"),
            "hard_recovery_count": sum(1 for s in single_results if s["recovery_difficulty"] == "hard"),
            "most_vulnerable_resource": vulnerability_ranking[0]["name"] if vulnerability_ranking else None,
            "worst_case_scenario": scenarios_sorted[0]["scenario_name"] if scenarios_sorted else None,
            "worst_case_impact": scenarios_sorted[0]["impact_score"] if scenarios_sorted else 0.0,
        },
        "vulnerability_ranking": vulnerability_ranking,
        "critical_dependency_ranking": critical_dependency_ranking,
        "worst_case_scenarios": scenarios_sorted[:10],
        "failure_frequency": failure_frequency,
        "vulnerability_matrix": matrix,
        "all_scenarios": scenarios_sorted,
        "method": (
            "Systematic deterministic sweep using the EVENTSHIELD simulation engine: tests every primary "
            "resource individually, compares backup-mitigated runs for critical/high resources, and tests "
            "pairwise combinations among the highest-impact resources."
        ),
    }
