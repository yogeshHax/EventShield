# Simulation Engine

1. **Baseline impacts**: Resources marked `failed` start at `1.0`, `degraded` at `0.5`.
2. **Duration-aware backup mitigation**: Activated backups reduce initial loss by `coverage * 0.9 * backup_efficiency_multiplier`. When `duration_minutes` exceeds a category's nominal runtime window (e.g., 240 min for electricity, 180 min for water/food), backup effectiveness degrades and severity amplifies up to `1.35x`.
3. **NetworkX cascade propagation**: Propagates `max(upstream_impact * edge_strength)` across `resource -> resource`, `resource -> activity`, and `activity -> activity` (`precedes`) edges.
4. **Thresholds**: `>= 0.60` failed, `>= 0.25` degraded, `> 0.02` warning.
5. **Scheduling**: Uses backup-mitigated resource impacts, honors `precedes` order, detects baseline & revised room overlaps, capacity violations, equipment conflicts and personnel contention.
6. **Stress Testing**: Sweeps every single primary resource, backup-mitigated comparison runs, and pairwise combinations among the top-impact resources.

> All calculations are illustrative deterministic planning aids, not certified safety predictions.
