"""ENGINE 3 - Dynamic Event Scheduling Engine.

Constraint-based, priority-first rescheduling that validates:
- room availability & capacity
- room time overlaps (including baseline conflicts)
- activity 'precedes' dependencies
- shared equipment conflicts
- shared personnel/staff conflicts
Returns original, disrupted and revised schedules with explicit reasons and conflicts.
"""
from __future__ import annotations

import math
from collections import deque
from typing import Any

from ..utils.calculations import (
    PRIORITY_ORDER,
    THRESHOLD_DEGRADED,
    THRESHOLD_FAILED,
    duration_minutes,
    from_minutes,
    priority_weight,
    to_minutes,
)

STEP_MINUTES = 15
MIN_BUFFER_FOR_RESOURCE_RECOVERY = 30
PERSONNEL_CATEGORIES = {"staff", "mentors", "judges", "volunteers"}


def _rooms(resources: list[Any], event: Any, activities: list[Any], resource_impacts: dict[int, float]) -> dict[str, dict[str, Any]]:
    rooms: dict[str, dict[str, Any]] = {}
    for r in resources:
        if r.category == "rooms" and not r.is_backup:
            rooms[r.name] = {
                "name": r.name,
                "capacity": int(r.available_quantity or 0),
                "resource_id": r.id,
                "blocked": resource_impacts.get(r.id, 0.0) >= THRESHOLD_FAILED,
                # Only rooms backed by a configured resource have a trusted capacity.
                "candidate": True,
            }
    for activity in activities:
        if activity.room and activity.room not in rooms:
            # A room name used by an activity but absent from the room inventory has
            # no verified capacity. It can keep its existing activity, but it is
            # never offered as an alternative for relocation.
            rooms[activity.room] = {
                "name": activity.room,
                "capacity": 0,
                "resource_id": None,
                "blocked": False,
                "candidate": False,
            }
    if not rooms:
        name = getattr(event, "venue_name", "") or "Main Hall"
        rooms[name] = {
            "name": name,
            "capacity": int(getattr(event, "venue_capacity", 0) or 0),
            "resource_id": None,
            "blocked": False,
            "candidate": True,
        }
    return rooms


def _overlaps(start: int, end: int, start2: int, end2: int) -> bool:
    return start < end2 and end > start2


def _overlaps_any(start: int, end: int, placed: list[tuple[int, int, int]]) -> bool:
    return any(_overlaps(start, end, p_start, p_end) for p_start, p_end, _ in placed)


def detect_schedule_conflicts(
    schedule_entries: list[dict[str, Any]],
    rooms: dict[str, dict[str, Any]],
    resources: list[Any],
    dependencies: list[Any],
) -> list[dict[str, Any]]:
    """Detect room, capacity, precedes, equipment, and personnel conflicts."""
    conflicts: list[dict[str, Any]] = []
    by_act = {e["activity_id"]: e for e in schedule_entries}
    by_res = {r.id: r for r in resources}

    # Room overlaps and capacity checks
    for i, a in enumerate(schedule_entries):
        a_start = to_minutes(a["start_time"])
        a_end = to_minutes(a["end_time"])
        room = rooms.get(a["room"])
        if room and room["capacity"] > 0 and int(a.get("expected_attendance", 0) or 0) > room["capacity"]:
            conflicts.append(
                {
                    "type": "capacity",
                    "severity": "high",
                    "activity_ids": [a["activity_id"]],
                    "message": f"'{a['name']}' expects {a['expected_attendance']} attendees, exceeding '{a['room']}' capacity ({room['capacity']}).",
                }
            )
        for b in schedule_entries[i + 1:]:
            if a["room"] == b["room"] and _overlaps(a_start, a_end, to_minutes(b["start_time"]), to_minutes(b["end_time"])):
                conflicts.append(
                    {
                        "type": "room_overlap",
                        "severity": "critical",
                        "activity_ids": [a["activity_id"], b["activity_id"]],
                        "message": f"Room conflict in '{a['room']}': '{a['name']}' ({a['start_time']}-{a['end_time']}) overlaps '{b['name']}' ({b['start_time']}-{b['end_time']}).",
                    }
                )

    # Precedes dependency checks
    for dep in dependencies:
        if dep.source_type == "activity" and dep.target_type == "activity" and dep.dependency_type == "precedes":
            pred = by_act.get(dep.source_id)
            succ = by_act.get(dep.target_id)
            if pred and succ and to_minutes(succ["start_time"]) < to_minutes(pred["end_time"]):
                conflicts.append(
                    {
                        "type": "precedes_violation",
                        "severity": "high",
                        "activity_ids": [pred["activity_id"], succ["activity_id"]],
                        "message": f"Dependency conflict: '{succ['name']}' starts ({succ['start_time']}) before predecessor '{pred['name']}' ends ({pred['end_time']}).",
                    }
                )

    # Shared single-unit equipment & personnel conflicts
    act_res: dict[int, list[int]] = {}
    for dep in dependencies:
        if dep.source_type == "resource" and dep.target_type == "activity" and dep.source_id in by_res:
            act_res.setdefault(dep.target_id, []).append(dep.source_id)

    for rid, res in by_res.items():
        if res.is_backup:
            continue
        if res.category != "equipment" and res.category not in PERSONNEL_CATEGORIES:
            continue
        capacity_units = max(1, int(res.available_quantity or 1))
        users = [by_act[aid] for aid, rids in act_res.items() if rid in rids and aid in by_act]
        if len(users) <= capacity_units:
            continue
        for entry in users:
            s1, e1 = to_minutes(entry["start_time"]), to_minutes(entry["end_time"])
            overlapping = [
                other for other in users
                if other["activity_id"] != entry["activity_id"]
                and _overlaps(s1, e1, to_minutes(other["start_time"]), to_minutes(other["end_time"]))
            ]
            if len(overlapping) + 1 > capacity_units:
                ctype = "equipment_conflict" if res.category == "equipment" else "personnel_conflict"
                ids = sorted([entry["activity_id"], *(o["activity_id"] for o in overlapping)])
                key_msg = f"{ctype}:{rid}:{','.join(map(str, ids))}"
                if not any(c.get("_key") == key_msg for c in conflicts):
                    conflicts.append(
                        {
                            "_key": key_msg,
                            "type": ctype,
                            "severity": "medium",
                            "resource_id": rid,
                            "activity_ids": ids,
                            "message": (
                                f"{'Equipment' if res.category == 'equipment' else 'Personnel'} contention for '{res.name}' "
                                f"({capacity_units} {res.unit} available across {len(overlapping) + 1} overlapping activities)."
                            ),
                        }
                    )

    for c in conflicts:
        c.pop("_key", None)
    return conflicts


def _predecessor_map(dependencies: list[Any], activity_ids: set[int]) -> dict[int, list[int]]:
    preds: dict[int, list[int]] = {aid: [] for aid in activity_ids}
    for dep in dependencies:
        if (
            dep.source_type == "activity"
            and dep.target_type == "activity"
            and dep.dependency_type == "precedes"
            and dep.source_id in activity_ids
            and dep.target_id in activity_ids
        ):
            preds.setdefault(dep.target_id, []).append(dep.source_id)
    return preds


def _topo_priority_sort(activities: list[Any], preds: dict[int, list[int]]) -> list[Any]:
    """Sort activities honoring precedes links first, then priority & start time."""
    by_id = {a.id: a for a in activities}
    in_deg = {a.id: sum(1 for p in preds.get(a.id, []) if p in by_id) for a in activities}
    succs: dict[int, list[int]] = {a.id: [] for a in activities}
    for aid, plist in preds.items():
        if aid not in by_id:
            continue
        for p in plist:
            if p in by_id:
                succs[p].append(aid)

    ready = sorted(
        [a for a in activities if in_deg[a.id] == 0],
        key=lambda a: (PRIORITY_ORDER.get(a.priority, 2), to_minutes(a.start_time), a.id),
    )
    order: list[Any] = []
    q = deque(ready)
    seen: set[int] = set()
    while q:
        curr = q.popleft()
        if curr.id in seen:
            continue
        seen.add(curr.id)
        order.append(curr)
        next_batch = []
        for s_id in succs.get(curr.id, []):
            in_deg[s_id] -= 1
            if in_deg[s_id] == 0:
                next_batch.append(by_id[s_id])
        next_batch.sort(key=lambda a: (PRIORITY_ORDER.get(a.priority, 2), to_minutes(a.start_time), a.id))
        q.extend(next_batch)

    # Append any cycle participants safely
    for a in sorted(activities, key=lambda x: (PRIORITY_ORDER.get(x.priority, 2), to_minutes(x.start_time), x.id)):
        if a.id not in seen:
            order.append(a)
    return order


def _fits(
    room_name: str,
    start: int,
    end: int,
    activity: Any,
    rooms: dict[str, dict[str, Any]],
    placed: dict[str, list[tuple[int, int, int]]],
    equip_placed: dict[int, list[tuple[int, int, int]]],
    act_exclusive_equip: dict[int, list[tuple[int, int]]],
) -> bool:
    room = rooms.get(room_name)
    if room is None or room["blocked"]:
        return False
    if room["capacity"] > 0 and int(activity.expected_attendance or 0) > room["capacity"]:
        return False
    if _overlaps_any(start, end, placed.setdefault(room_name, [])):
        return False
    for rid, qty in act_exclusive_equip.get(activity.id, []):
        overlapping = sum(1 for p_s, p_e, _ in equip_placed.get(rid, []) if _overlaps(start, end, p_s, p_e))
        if overlapping + 1 > qty:
            return False
    return True


def _place(
    room_name: str,
    start: int,
    end: int,
    activity_id: int,
    placed: dict[str, list[tuple[int, int, int]]],
    equip_placed: dict[int, list[tuple[int, int, int]]],
    act_exclusive_equip: dict[int, list[tuple[int, int]]],
) -> None:
    placed.setdefault(room_name, []).append((start, end, activity_id))
    for rid, _ in act_exclusive_equip.get(activity_id, []):
        equip_placed.setdefault(rid, []).append((start, end, activity_id))


def build_schedule(
    event: Any,
    activities: list[Any],
    resources: list[Any],
    dependencies: list[Any],
    activity_impacts: dict[int, float],
    resource_impacts: dict[int, float],
    activated_backup_ids: list[int] | None = None,
) -> dict[str, Any]:
    """Return original, disrupted, and revised schedules with conflict detection & reasons."""
    activated = set(activated_backup_ids or [])
    backup_categories = {
        r.backup_for
        for r in resources
        if r.is_backup and r.id in activated and r.backup_for and r.status != "failed"
    }
    rooms = _rooms(resources, event, activities, resource_impacts)
    window_start = to_minutes(getattr(event, "start_time", "08:00") or "08:00")
    window_end = to_minutes(getattr(event, "end_time", "22:00") or "22:00")
    if window_end <= window_start:
        window_end = window_start + 12 * 60

    by_res = {r.id: r for r in resources}
    activity_dep_categories: dict[int, set[str]] = {}
    act_exclusive_equip: dict[int, list[tuple[int, int]]] = {}
    for dep in dependencies:
        if dep.target_type == "activity" and dep.source_type == "resource" and dep.source_id in by_res:
            res = by_res[dep.source_id]
            activity_dep_categories.setdefault(dep.target_id, set()).add(res.category)
            if (res.category == "equipment" or res.category in PERSONNEL_CATEGORIES) and not res.is_backup and res.available_quantity >= 1:
                # Only units that survive the simulated impact may be shared between overlapping activities.
                usable_ratio = max(0.0, 1.0 - float(resource_impacts.get(res.id, 0.0)))
                # A partly working unit is still usable by one session; a failed unit (0 left) is not.
                usable_units = math.ceil(round(res.available_quantity * usable_ratio, 6))
                act_exclusive_equip.setdefault(dep.target_id, []).append((res.id, usable_units))

    activity_ids = {a.id for a in activities}
    preds = _predecessor_map(dependencies, activity_ids)

    def is_affected(activity: Any) -> bool:
        if rooms.get(activity.room, {}).get("blocked"):
            return True
        return activity_impacts.get(activity.id, 0.0) >= THRESHOLD_DEGRADED

    original: list[dict[str, Any]] = []
    disrupted: list[dict[str, Any]] = []
    for a in activities:
        base = {
            "activity_id": a.id,
            "name": a.name,
            "priority": a.priority,
            "room": a.room,
            "start_time": a.start_time,
            "end_time": a.end_time,
            "expected_attendance": a.expected_attendance,
        }
        original.append(base)
        imp = activity_impacts.get(a.id, 0.0)
        d_state = "blocked" if rooms.get(a.room, {}).get("blocked") or imp >= THRESHOLD_FAILED else (
            "degraded" if imp >= THRESHOLD_DEGRADED else "operational"
        )
        disrupted.append({**base, "state": d_state, "impact": imp})

    original_conflicts = detect_schedule_conflicts(original, {k: {**v, "blocked": False} for k, v in rooms.items()}, resources, dependencies)

    placed: dict[str, list[tuple[int, int, int]]] = {name: [] for name in rooms}
    equip_placed: dict[int, list[tuple[int, int, int]]] = {}
    placed_times: dict[int, tuple[int, int]] = {}
    changes: dict[int, dict[str, Any]] = {}
    revised: list[dict[str, Any]] = []

    # A successor of an affected predecessor must also be re-checked, otherwise moving the
    # predecessor later would silently break the 'precedes' order.
    affected_ids = {a.id for a in activities if is_affected(a)}
    changed_flag = True
    while changed_flag:
        changed_flag = False
        for dep in dependencies:
            if (
                dep.source_type == "activity"
                and dep.target_type == "activity"
                and dep.dependency_type == "precedes"
                and dep.source_id in affected_ids
                and dep.target_id in activity_ids
                and dep.target_id not in affected_ids
            ):
                affected_ids.add(dep.target_id)
                changed_flag = True

    unaffected = [a for a in activities if a.id not in affected_ids]
    affected = _topo_priority_sort([a for a in activities if a.id in affected_ids], preds)

    def record(activity: Any, new_room: str, new_start: int, new_end: int, change_type: str, reason: str) -> None:
        delay = new_start - to_minutes(activity.start_time)
        placed_times[activity.id] = (new_start, new_end)
        changes[activity.id] = {
            "activity_id": activity.id,
            "name": activity.name,
            "priority": activity.priority,
            "change_type": change_type,
            "original": {"room": activity.room, "start_time": activity.start_time, "end_time": activity.end_time},
            "revised": {"room": new_room, "start_time": from_minutes(new_start), "end_time": from_minutes(new_end)},
            "delay_minutes": delay,
            "reason": reason,
        }
        revised.append(
            {
                "activity_id": activity.id,
                "name": activity.name,
                "priority": activity.priority,
                "room": new_room,
                "start_time": from_minutes(new_start),
                "end_time": from_minutes(new_end),
                "expected_attendance": activity.expected_attendance,
                "change_type": change_type,
            }
        )

    for a in unaffected:
        start = to_minutes(a.start_time)
        end = max(to_minutes(a.end_time), start + 5)
        _place(a.room, start, end, a.id, placed, equip_placed, act_exclusive_equip)
        impacted = activity_impacts.get(a.id, 0.0)
        note = ""
        if activated and impacted > 0.02:
            covered = activity_dep_categories.get(a.id, set()) & backup_categories
            if covered:
                note = f" Backup coverage ({', '.join(sorted(covered))}) keeps this activity on the original plan."
        record(a, a.room, start, end, "unchanged", "No conflict with unavailable rooms or resources." + note)

    def candidate_rooms(activity: Any, exclude: str | None = None) -> list[str]:
        options = [
            r for r in rooms.values()
            if r.get("candidate", True)
            and not r["blocked"]
            and r["name"] != exclude
            and (r["capacity"] <= 0 or r["capacity"] >= int(activity.expected_attendance or 0))
        ]
        options.sort(key=lambda r: (r["name"] != activity.room, r["capacity"] if r["capacity"] > 0 else 10**9, r["name"]))
        return [r["name"] for r in options]

    for a in affected:
        start = to_minutes(a.start_time)
        duration = max(STEP_MINUTES, duration_minutes(a.start_time, a.end_time))
        impact = activity_impacts.get(a.id, 0.0)
        room_blocked = rooms.get(a.room, {}).get("blocked", False)
        dep_cats = activity_dep_categories.get(a.id, set())
        covered_cats = dep_cats & backup_categories
        pred_min_start = max((placed_times[p][1] for p in preds.get(a.id, []) if p in placed_times), default=window_start)

        # Attempt 1: same time (if precedes satisfied), alternative room. Only a blocked room
        # justifies moving rooms; resource outages covered by backups stay in the same room.
        relocated = False
        if start >= pred_min_start and room_blocked:
            for room_name in candidate_rooms(a, exclude=a.room):
                if room_name != a.room and _fits(room_name, start, start + duration, a, rooms, placed, equip_placed, act_exclusive_equip):
                    _place(room_name, start, start + duration, a.id, placed, equip_placed, act_exclusive_equip)
                    reason = (
                        f"Room '{a.room}' is unavailable. Moved to '{room_name}' at the same time; "
                        f"capacity {rooms[room_name]['capacity']} fits {a.expected_attendance} attendees."
                    )
                    record(a, room_name, start, start + duration, "relocate", reason)
                    relocated = True
                    break
        if relocated:
            continue

        # Attempt 2: shift to earliest feasible slot respecting buffer & precedes dependencies.
        buffer_minutes = MIN_BUFFER_FOR_RESOURCE_RECOVERY if impact >= THRESHOLD_FAILED and not room_blocked else 0
        earliest = max(window_start, start + buffer_minutes, pred_min_start)
        placed_ok = False
        slot = earliest
        while slot + duration <= window_end and not placed_ok:
            for room_name in candidate_rooms(a):
                if _fits(room_name, slot, slot + duration, a, rooms, placed, equip_placed, act_exclusive_equip):
                    _place(room_name, slot, slot + duration, a.id, placed, equip_placed, act_exclusive_equip)
                    delay = slot - start
                    if slot == start and room_name == a.room and buffer_minutes == 0 and not room_blocked:
                        # The original room and time are feasible: this is not a real schedule change.
                        if covered_cats:
                            kept_reason = f"Backup coverage ({', '.join(sorted(covered_cats))}) keeps this activity in its original room and time."
                        elif impact >= THRESHOLD_DEGRADED:
                            kept_reason = (
                                f"Kept in the original room and time; resource impact ({round(impact * 100)}%) is below the "
                                f"failure threshold, so the session runs in degraded mode."
                            )
                        else:
                            kept_reason = "Kept in the original room and time."
                        record(a, room_name, slot, slot + duration, "unchanged", kept_reason)
                        placed_ok = True
                        break
                    if room_blocked:
                        reason = (
                            f"Room '{a.room}' is unavailable and no alternative room was free at {a.start_time}. "
                            f"Rescheduled to '{room_name}' at {from_minutes(slot)} (delay {delay} min)."
                        )
                    elif pred_min_start > start + buffer_minutes:
                        reason = (
                            f"Delayed to {from_minutes(slot)} in '{room_name}' to satisfy predecessor activity order "
                            f"(delay {delay} min)."
                        )
                    else:
                        reason = (
                            f"A required resource is down (impact {round(impact * 100)}%). "
                            f"Shifted to {from_minutes(slot)} in '{room_name}' to allow "
                            f"{buffer_minutes} min for backup activation (delay {delay} min)."
                        )
                    record(a, room_name, slot, slot + duration, "reschedule", reason)
                    placed_ok = True
                    break
            if placed_ok:
                break
            slot += STEP_MINUTES

        if not placed_ok:
            reason = (
                f"No feasible room or time slot was found inside the event window "
                f"({from_minutes(window_start)}-{from_minutes(window_end)}). Manual decision required."
            )
            placed_times[a.id] = (to_minutes(a.start_time), to_minutes(a.end_time))
            changes[a.id] = {
                "activity_id": a.id,
                "name": a.name,
                "priority": a.priority,
                "change_type": "unresolved",
                "original": {"room": a.room, "start_time": a.start_time, "end_time": a.end_time},
                "revised": {"room": a.room, "start_time": a.start_time, "end_time": a.end_time},
                "delay_minutes": 0,
                "reason": reason,
            }
            revised.append(
                {
                    "activity_id": a.id,
                    "name": a.name,
                    "priority": a.priority,
                    "room": a.room,
                    "start_time": a.start_time,
                    "end_time": a.end_time,
                    "expected_attendance": a.expected_attendance,
                    "change_type": "unresolved",
                }
            )

    revised.sort(key=lambda item: (item["start_time"], item["room"], item["activity_id"]))
    # Unresolved sessions need a manual decision; they are not part of the proposed plan,
    # so they must not be reported as conflicts inside that plan.
    scheduled_revised = [item for item in revised if item.get("change_type") != "unresolved"]
    revised_conflicts = detect_schedule_conflicts(scheduled_revised, rooms, resources, dependencies)
    change_list = [changes[a.id] for a in sorted(activities, key=lambda x: (to_minutes(x.start_time), x.id)) if a.id in changes]

    counts = {"relocate": 0, "reschedule": 0, "unchanged": 0, "unresolved": 0}
    for c in change_list:
        counts[c["change_type"]] = counts.get(c["change_type"], 0) + 1

    return {
        "original": sorted(original, key=lambda item: (item["start_time"], item["room"], item["activity_id"])),
        "disrupted": sorted(disrupted, key=lambda item: (item["start_time"], item["room"], item["activity_id"])),
        "revised": revised,
        "changes": change_list,
        "counts": counts,
        "original_conflicts": original_conflicts,
        "revised_conflicts": revised_conflicts,
        "room_status": [
            {"name": r["name"], "capacity": r["capacity"], "blocked": r["blocked"], "resource_id": r["resource_id"]}
            for r in sorted(rooms.values(), key=lambda x: x["name"])
        ],
        "window": {"start_time": from_minutes(window_start), "end_time": from_minutes(window_end)},
        "method": (
            "Affected activities are ordered by 'precedes' dependencies, priority (critical first) and original "
            "start time. The engine checks room capacity, room overlaps, equipment/personnel conflicts, and "
            "enforces a 30-minute recovery buffer on resource outages."
        ),
    }
