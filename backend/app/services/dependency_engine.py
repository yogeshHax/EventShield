"""ENGINE 1 - Event Dependency Engine.

Models event resources and activities as a directed graph. An edge source -> target
means "target depends on source": when the source fails, the target is affected.
Uses NetworkX for traversal, cycle detection, critical paths and structural analysis.
"""
from __future__ import annotations

from collections import deque
from typing import Any, Iterable

import networkx as nx

from ..utils.calculations import (
    THRESHOLD_DEGRADED,
    THRESHOLD_FAILED,
    THRESHOLD_WARNING,
    clamp,
    node_key,
    priority_weight,
    round2,
)

INFRASTRUCTURE_CATEGORIES = {"electricity", "internet", "water", "rooms", "transportation", "infrastructure"}


def classify_impact(impact: float) -> str:
    """Convert a 0..1 impact value into a visual state."""
    if impact >= THRESHOLD_FAILED:
        return "failed"
    if impact >= THRESHOLD_DEGRADED:
        return "degraded"
    if impact > THRESHOLD_WARNING:
        return "warning"
    return "operational"


def build_graph(resources: Iterable[Any], activities: Iterable[Any], dependencies: Iterable[Any]) -> nx.DiGraph:
    """Create the dependency graph. Node keys are 'resource:<id>' and 'activity:<id>'."""
    graph = nx.DiGraph()
    for resource in resources:
        graph.add_node(
            node_key("resource", resource.id),
            kind="resource",
            node_id=resource.id,
            name=resource.name,
            category=resource.category,
            priority=resource.priority,
            status=resource.status,
            is_backup=bool(resource.is_backup),
            location=resource.location or "Venue",
        )
    for activity in activities:
        graph.add_node(
            node_key("activity", activity.id),
            kind="activity",
            node_id=activity.id,
            name=activity.name,
            category="activity",
            priority=activity.priority,
            status="scheduled",
            is_backup=False,
            location=activity.room or "Venue",
        )
    for dep in dependencies:
        source = node_key(dep.source_type, dep.source_id)
        target = node_key(dep.target_type, dep.target_id)
        if source in graph and target in graph and source != target:
            graph.add_edge(
                source,
                target,
                id=dep.id,
                strength=clamp(float(dep.strength), 0.05, 1.0),
                dependency_type=dep.dependency_type,
                note=dep.note or "",
            )
    return graph


def propagate_impact(graph: nx.DiGraph, initial: dict[str, float]) -> dict[str, float]:
    """Propagate failure impact along directed edges.

    Impact of a downstream node = max over paths of (upstream impact x edge strength).
    The result is deterministic and converges even when cycles exist.
    """
    impact: dict[str, float] = {node: clamp(value) for node, value in initial.items() if value > 0}
    queue: deque[str] = deque(impact.keys())
    max_steps = max(100, graph.number_of_nodes() * max(1, graph.number_of_edges()) * 4)
    steps = 0
    while queue and steps < max_steps:
        steps += 1
        source = queue.popleft()
        source_impact = impact.get(source, 0.0)
        for target in graph.successors(source):
            strength = float(graph[source][target].get("strength", 1.0))
            candidate = clamp(source_impact * strength)
            if candidate > impact.get(target, 0.0) + 1e-9:
                impact[target] = candidate
                queue.append(target)
    return impact


def _graph_payload(graph: nx.DiGraph) -> dict[str, list[dict[str, Any]]]:
    nodes = [
        {**data, "node_id": node_id, "node_db_id": data.get("node_id"), "node_id_num": data.get("node_id")}
        for node_id, data in graph.nodes(data=True)
    ]
    edges = [{"source": source, "target": target, **data} for source, target, data in graph.edges(data=True)]
    return {"nodes": nodes, "edges": edges}


def _find_critical_paths(graph: nx.DiGraph, top_roots: list[str], limit: int = 8) -> list[dict[str, Any]]:
    """Find strongest cascading paths starting from top critical resource nodes."""
    paths: list[dict[str, Any]] = []
    for root in top_roots[:5]:
        if root not in graph:
            continue
        best: dict[str, tuple[float, list[str]]] = {root: (1.0, [root])}
        queue: deque[tuple[str, float, list[str]]] = deque([(root, 1.0, [root])])
        while queue:
            curr, strength, path = queue.popleft()
            if len(path) >= 5:
                continue
            for nxt in graph.successors(curr):
                if nxt in path:
                    continue
                edge_strength = float(graph[curr][nxt].get("strength", 1.0))
                cand_strength = round2(strength * edge_strength)
                prev = best.get(nxt)
                if prev is None or cand_strength > prev[0] + 1e-6:
                    next_path = path + [nxt]
                    best[nxt] = (cand_strength, next_path)
                    queue.append((nxt, cand_strength, next_path))
        for target, (strength, path) in best.items():
            if len(path) >= 3 and graph.nodes[target]["kind"] == "activity":
                paths.append(
                    {
                        "nodes": path,
                        "names": [graph.nodes[n]["name"] for n in path],
                        "strength": strength,
                        "length": len(path),
                        "target_priority": graph.nodes[target]["priority"],
                    }
                )
    paths.sort(key=lambda p: (p["strength"] * priority_weight(p["target_priority"]), p["length"]), reverse=True)
    return paths[:limit]


def analyze_dependencies(resources: list[Any], activities: list[Any], dependencies: list[Any]) -> dict[str, Any]:
    """Return graph payload plus critical dependency analysis, cycles and cascading paths."""
    graph = build_graph(resources, activities, dependencies)
    activity_nodes = [n for n, d in graph.nodes(data=True) if d["kind"] == "activity"]
    resource_nodes = [n for n, d in graph.nodes(data=True) if d["kind"] == "resource"]
    total_activity_weight = sum(priority_weight(graph.nodes[a]["priority"]) for a in activity_nodes) or 1

    critical_resources: list[dict[str, Any]] = []
    single_points: list[dict[str, Any]] = []

    for node in resource_nodes:
        data = graph.nodes[node]
        if data["is_backup"]:
            continue
        reachable = nx.descendants(graph, node)
        reached_activities = [n for n in reachable if graph.nodes[n]["kind"] == "activity"]
        reached_resources = [n for n in reachable if graph.nodes[n]["kind"] == "resource"]
        affected_weight = sum(priority_weight(graph.nodes[a]["priority"]) for a in reached_activities)
        sole_provider_for = []
        for activity_node in reached_activities:
            same_category_ancestors = {
                anc
                for anc in nx.ancestors(graph, activity_node)
                if graph.nodes[anc]["kind"] == "resource"
                and graph.nodes[anc]["category"] == data["category"]
                and not graph.nodes[anc]["is_backup"]
            }
            if same_category_ancestors == {node}:
                sole_provider_for.append(graph.nodes[activity_node]["name"])
        sole_provider_for = sorted(sole_provider_for)
        exposure = round2(100 * affected_weight / total_activity_weight)
        entry = {
            "resource_id": data["node_id"],
            "node_id": node,
            "name": data["name"],
            "category": data["category"],
            "priority": data["priority"],
            "affected_activity_count": len(reached_activities),
            "affected_resource_count": len(reached_resources),
            "exposure_percent": exposure,
            "score": round2(exposure + len(reached_activities) * 2),
        }
        critical_resources.append(entry)
        if sole_provider_for:
            single_points.append(
                {
                    "resource_id": data["node_id"],
                    "node_id": node,
                    "name": data["name"],
                    "category": data["category"],
                    "priority": data["priority"],
                    "exposure_percent": exposure,
                    "sole_provider_for": sole_provider_for,
                    "reason": (
                        f"No other {data['category']} resource can serve {len(sole_provider_for)} "
                        f"activity(s): {', '.join(sole_provider_for)}."
                    ),
                }
            )

    critical_resources.sort(key=lambda item: (item["exposure_percent"], item["affected_activity_count"]), reverse=True)
    single_points.sort(key=lambda item: (item["exposure_percent"], len(item["sole_provider_for"])), reverse=True)

    critical_edges = []
    for source, target, data in graph.edges(data=True):
        if graph.nodes[source]["kind"] == "resource" and graph.nodes[target]["kind"] == "activity":
            critical_edges.append(
                {
                    "id": data.get("id"),
                    "source": source,
                    "target": target,
                    "source_name": graph.nodes[source]["name"],
                    "target_name": graph.nodes[target]["name"],
                    "strength": round2(data.get("strength", 1.0)),
                    "dependency_type": data.get("dependency_type", "supports"),
                    "note": data.get("note", ""),
                    "activity_weight": priority_weight(graph.nodes[target]["priority"]),
                }
            )
    critical_edges.sort(key=lambda e: (e["strength"] * e["activity_weight"]), reverse=True)
    for edge in critical_edges:
        edge["criticality"] = round2(edge["strength"] * edge["activity_weight"])

    raw_cycles = []
    for idx, cyc in enumerate(nx.simple_cycles(graph)):
        if idx >= 20:
            break
        raw_cycles.append({"nodes": cyc, "names": [graph.nodes[n]["name"] for n in cyc]})

    top_roots = [c["node_id"] for c in critical_resources[:5]]
    critical_paths = _find_critical_paths(graph, top_roots)

    orphan_activities = [graph.nodes[a]["name"] for a in activity_nodes if graph.in_degree(a) == 0]
    unlinked_resources = [
        graph.nodes[r]["name"]
        for r in resource_nodes
        if not graph.nodes[r]["is_backup"] and graph.out_degree(r) == 0
    ]

    return {
        "graph": _graph_payload(graph),
        "counts": {
            "resources": len(resource_nodes),
            "activities": len(activity_nodes),
            "edges": graph.number_of_edges(),
            "cycles": len(raw_cycles),
        },
        "has_cycles": bool(raw_cycles),
        "cycles": raw_cycles,
        "critical_paths": critical_paths,
        "critical_resources": critical_resources,
        "single_points_of_failure": single_points,
        "critical_dependencies": critical_edges[:20],
        "orphan_activities": orphan_activities,
        "unlinked_resources": unlinked_resources,
        "method": (
            "Exposure = weighted share of activities reachable from a resource "
            "(critical=4, high=3, medium=2, low=1). A single point of failure is a primary resource "
            "that is the only resource of its category able to serve at least one reachable activity. "
            "Cycles and multi-hop critical paths are computed with NetworkX."
        ),
    }
