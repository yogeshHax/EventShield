import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, ChevronRight, Flame, Play, Sparkles, Trash2, Wrench } from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { aiApi, getErrorMessage, modelApi, simApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import {
  Button,
  ChartCard,
  DataTable,
  Field,
  LoadingState,
  MetricCard,
  PageHeader,
  RiskIndicator,
  StatusBadge,
  inputCls,
} from '../components/common/ui';
import { formatDateTime } from '../utils/format';

const TIMELINE = [
  'Normal Operation',
  'Failure Triggered',
  'Cascading Impact',
  'Backup Activated',
  'Recovery',
];

export const SimulationLabPage: React.FC = () => (
  <EventGuard>{(event) => <SimulationLabInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const SimulationLabInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const qc = useQueryClient();
  const { activeSimulation, setActiveSimulation, pushNotification } = useAppStore();

  const resQ = useQuery({ queryKey: ['resources', eventId], queryFn: () => modelApi.resources(eventId) });
  const scenQ = useQuery({ queryKey: ['scenarios', eventId], queryFn: () => simApi.scenarios(eventId) });
  const histQ = useQuery({ queryKey: ['simulations', eventId], queryFn: () => simApi.list(eventId) });

  const [name, setName] = useState('Main electricity failure');
  const [targetIds, setTargetIds] = useState<number[]>([]);
  const [backupIds, setBackupIds] = useState<number[]>([]);
  const [severity, setSeverity] = useState(1.0);
  const [duration, setDuration] = useState(120);
  const [startTime, setStartTime] = useState('09:30');
  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const runMut = useMutation({
    mutationFn: () =>
      simApi.run(eventId, {
        scenario_name: name,
        target_resource_ids: targetIds,
        severity,
        start_time: startTime,
        duration_minutes: duration,
        activated_backup_ids: backupIds,
      }),
    onSuccess: (sim) => {
      setActiveSimulation(sim);
      setAiExplain(null);
      qc.invalidateQueries({ queryKey: ['simulations', eventId] });
      qc.invalidateQueries({ queryKey: ['analytics', eventId] });
      pushNotification('Simulation complete', sim.results.summary, sim.results.overall_state === 'recovery' ? 'success' : 'warning');
    },
    onError: (e) => pushNotification('Simulation error', getErrorMessage(e), 'error'),
  });

  const recoverMut = useMutation({
    mutationFn: (simId: number) => simApi.recover(eventId, simId, backupIds),
    onSuccess: (sim) => {
      setActiveSimulation(sim);
      qc.invalidateQueries({ queryKey: ['simulations', eventId] });
      pushNotification('Recovery verified', `Resilience ${sim.resilience_before.toFixed(1)} → ${sim.resilience_after.toFixed(1)}`, 'success');
    },
    onError: (e) => pushNotification('Recovery error', getErrorMessage(e), 'error'),
  });

  const delMut = useMutation({
    mutationFn: (simId: number) => simApi.remove(eventId, simId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['simulations', eventId] }),
  });

  const loadSim = async (simId: number) => {
    const full = await simApi.get(eventId, simId);
    setActiveSimulation(full);
    setTargetIds(full.target_resource_ids);
    setBackupIds(full.activated_backup_ids);
    setSeverity(full.severity);
    setDuration(full.duration_minutes);
    setName(full.scenario_name);
    setAiExplain(null);
  };

  const askAi = async () => {
    if (!activeSimulation) return;
    setAiLoading(true);
    try {
      const res = await aiApi.explainSimulation(eventId, activeSimulation.id);
      setAiExplain(res.explanation || res.message || res.deterministic_summary);
    } finally {
      setAiLoading(false);
    }
  };

  if (resQ.isLoading) return <LoadingState label="Loading simulation lab…" />;

  const primaries = (resQ.data || []).filter((r) => !r.is_backup);
  const backups = (resQ.data || []).filter((r) => r.is_backup);
  const sim = activeSimulation;
  const stage = !sim ? 0 : sim.results.overall_state === 'recovery' ? 4 : sim.activated_backup_ids.length > 0 ? 3 : sim.results.affected_counts.activities > 0 ? 2 : 1;

  const toggle = (list: number[], setList: (v: number[]) => void, id: number) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const etaMinutes = sim
    ? Math.max(0, ...sim.results.recovery_plan.map((r) => r.estimated_recovery_minutes || 0))
    : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        badge="Deterministic Cascade Engine"
        title={`Simulation Lab — ${eventName}`}
        subtitle="Configure outages, trace multi-hop cascades, inspect risk exposure and verify recovery before event day."
        actions={
          sim && (
            <>
              <Link to="/app/digital-twin"><Button variant="teal"><Box className="h-4 w-4" />View in 3D Twin</Button></Link>
              <Link to="/app/recovery"><Button><Wrench className="h-4 w-4" />Recovery Planner</Button></Link>
            </>
          )
        }
      />

      {/* Visual Simulation Timeline */}
      <div className="panel-card flex flex-wrap items-center gap-2 px-4 py-3 overflow-x-auto">
        {TIMELINE.map((label, idx) => (
          <React.Fragment key={label}>
            <div
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider whitespace-nowrap ${
                idx === stage
                  ? idx >= 3
                    ? 'border-[#C8794D]/60 bg-[#C8794D]/18 text-[#F4F0E8]'
                    : idx === 0
                    ? 'border-[#718477]/50 bg-[#718477]/15 text-[#a8bbae]'
                    : 'border-[#B5544B]/55 bg-[#B5544B]/18 text-[#d7938c]'
                  : idx < stage
                  ? 'border-white/[0.1] bg-[#2f3531] text-[#F4F0E8]/85'
                  : 'border-white/[0.06] bg-[#202522] text-[#A6A398]/55'
              }`}
            >
              <span className="font-bold">0{idx + 1}</span>
              {label}
            </div>
            {idx < TIMELINE.length - 1 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A6A398]/40" />}
          </React.Fragment>
        ))}
      </div>

      {/* 3-Column Command Workspace */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* LEFT PANEL: Failure Configuration */}
        <div className="panel-card p-5 space-y-4 xl:col-span-3">
          <h2 className="font-display text-base font-semibold text-[#F4F0E8]">Failure Configuration</h2>

          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#A6A398]">Scenario Preset</div>
            <div className="flex flex-wrap gap-1.5">
              {(scenQ.data || []).slice(0, 6).map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setName(sc.name);
                    setTargetIds(sc.target_resource_ids);
                    setBackupIds(sc.activated_backup_ids);
                    setSeverity(sc.severity);
                    setDuration(sc.duration_minutes);
                  }}
                  className="rounded-md border border-white/[0.08] bg-[#171918] px-2 py-1 text-[10px] text-[#F4F0E8] hover:border-[#C8794D]/55"
                >
                  {sc.name}
                </button>
              ))}
            </div>
          </div>

          <Field label="Scenario Name">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>

          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#A6A398]">Target Resources</div>
            <div className="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-white/[0.08] bg-[#171918] p-2">
              {primaries.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs hover:bg-[#262b28]">
                  <span className="flex items-center gap-2 truncate">
                    <input type="checkbox" className="accent-[#B5544B]" checked={targetIds.includes(r.id)} onChange={() => toggle(targetIds, setTargetIds, r.id)} />
                    <span className="truncate">{r.name}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <Field label={`Severity · ${Math.round(severity * 100)}%`}>
            <input type="range" min="0.1" max="1" step="0.05" value={severity} onChange={(e) => setSeverity(Number(e.target.value))} className="w-full accent-[#C8794D]" />
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label="Duration (min)">
              <input type="number" min={5} max={1440} className={inputCls} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
            </Field>
            <Field label="Start Time">
              <input type="time" className={inputCls} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </Field>
          </div>

          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-[#A6A398]">Backup Availability</div>
            <div className="space-y-1 rounded-lg border border-white/[0.08] bg-[#171918] p-2">
              {backups.map((b) => (
                <label key={b.id} className="flex cursor-pointer items-center justify-between rounded px-2 py-1 text-xs hover:bg-[#262b28]">
                  <span className="flex items-center gap-2 truncate">
                    <input type="checkbox" className="accent-[#718477]" checked={backupIds.includes(b.id)} onChange={() => toggle(backupIds, setBackupIds, b.id)} />
                    <span className="truncate">{b.name}</span>
                  </span>
                  <span className="font-mono text-[9px] text-[#718477]">{b.backup_for}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <Button className="w-full" disabled={targetIds.length === 0 || runMut.isPending} onClick={() => runMut.mutate()}>
              <Play className="h-4 w-4" />
              {runMut.isPending ? 'Simulating…' : 'Run Simulation'}
            </Button>
            {sim && (
              <Button variant="teal" className="w-full" disabled={backupIds.length === 0 || recoverMut.isPending} onClick={() => recoverMut.mutate(sim.id)}>
                <Wrench className="h-4 w-4" /> Re-run with Backups
              </Button>
            )}
          </div>
        </div>

        {/* MAIN PANEL: Simulation Overview, Dependency Impact, Affected Rooms & Activities */}
        <div className="space-y-4 xl:col-span-6">
          {!sim ? (
            <div className="panel-card flex h-full min-h-[420px] flex-col items-center justify-center p-10 text-center">
              <Flame className="mb-3 h-10 w-10 text-[#C8794D]/60" />
              <h3 className="font-display text-lg font-semibold text-[#F4F0E8]">No Active Simulation</h3>
              <p className="mt-1 max-w-sm text-xs text-[#A6A398]">
                Pick a preset or select target primary resources on the left panel to compute cascading impacts and recovery requirements.
              </p>
            </div>
          ) : (
            <>
              <div className="panel-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusBadge label={sim.results.overall_state} tone={sim.results.overall_state} />
                      <h3 className="truncate font-display text-lg font-bold text-[#F4F0E8]">{sim.scenario_name}</h3>
                    </div>
                    <p className="mt-1 text-xs text-[#A6A398]">{sim.results.summary}</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={askAi} disabled={aiLoading}>
                    <Sparkles className="h-3.5 w-3.5 text-[#C8794D]" />
                    {aiLoading ? 'Explaining…' : 'AI Briefing'}
                  </Button>
                </div>
                {aiExplain && (
                  <div className="rounded-xl border border-[#C8794D]/35 bg-[#C8794D]/10 p-3 text-xs leading-relaxed text-[#F4F0E8]">
                    {aiExplain}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MetricCard label="Impact" value={sim.impact_score.toFixed(1)} accent={sim.impact_score > 40 ? '#B5544B' : '#C9A45C'} />
                  <MetricCard label="Resilience" value={sim.resilience_after.toFixed(1)} sub={`From ${sim.resilience_before.toFixed(1)}`} accent="#718477" />
                  <MetricCard label="Affected Acts" value={`${sim.results.affected_counts.activities}/${sim.results.affected_counts.total_activities}`} accent="#C8794D" />
                  <MetricCard label="Rooms Hit" value={sim.results.affected_counts.rooms} accent="#C9A45C" />
                </div>
              </div>

              <ChartCard title="Affected Systems & Activities" subtitle="Propagated impact across dependent sessions">
                <div className="grid gap-2 sm:grid-cols-2">
                  {sim.results.activity_states.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#202522] px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-[#F4F0E8]">{a.name}</div>
                        <div className="text-[10px] text-[#A6A398]">{a.room} · {a.start_time}–{a.end_time}</div>
                      </div>
                      <StatusBadge label={`${a.state} ${Math.round(a.impact * 100)}%`} tone={a.state} />
                    </div>
                  ))}
                </div>
              </ChartCard>

              <ChartCard title="Dependency Cascade Paths" subtitle="Direct edges triggered by this outage">
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {sim.results.cascade.map((c, idx) => (
                    <div key={idx} className="flex items-center justify-between rounded-lg bg-[#202522] px-3 py-2 text-xs">
                      <span className="truncate text-[#F4F0E8]">{c.from} → {c.to}</span>
                      <span className="font-mono text-[10px] text-[#C8794D]">{Math.round(c.strength * 100)}%</span>
                    </div>
                  ))}
                </div>
              </ChartCard>
            </>
          )}
        </div>

        {/* RIGHT PANEL: Risk Assessment, Critical Failures, Recovery Suggestions, ETA */}
        <div className="space-y-4 xl:col-span-3">
          <div className="panel-card p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F4F0E8]">Risk Assessment</h3>
            {sim ? (
              <>
                <RiskIndicator score={sim.impact_score} label="Overall Disruption" />
                <div className="rounded-lg bg-[#171918] p-2.5 text-xs flex justify-between font-mono">
                  <span className="text-[#A6A398]">Est. Recovery ETA</span>
                  <span className="text-[#C8794D] font-semibold">~{etaMinutes} min</span>
                </div>
                {sim.results.duration_analysis?.map((d) => (
                  <div key={d.resource_id} className="rounded-lg bg-[#171918] p-2.5 text-[11px] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#F4F0E8]">{d.resource_name}</span>
                      <StatusBadge label={d.exhaustion_risk} tone={d.exhaustion_risk} dot={false} />
                    </div>
                    <p className="text-[#A6A398]">{d.note}</p>
                  </div>
                ))}
              </>
            ) : (
              <p className="text-xs text-[#A6A398]">Run a scenario to inspect risk score and backup exhaustion windows.</p>
            )}
          </div>

          <div className="panel-card p-4 space-y-2.5">
            <h3 className="font-display text-sm font-semibold text-[#F4F0E8]">Recovery Suggestions</h3>
            {sim && sim.results.recovery_plan.length > 0 ? (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {sim.results.recovery_plan.slice(0, 6).map((r) => (
                  <div key={r.id} className="rounded-lg border border-white/[0.06] bg-[#171918] p-2.5 text-[11px] space-y-1">
                    <StatusBadge label={r.priority} tone={r.priority} dot={false} />
                    <div className="font-medium text-[#F4F0E8]">{r.action}</div>
                    <div className="text-[#A6A398] line-clamp-2">{r.expected_impact}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#A6A398]">No recovery actions queued yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* History Table */}
      <ChartCard title="Simulation History" subtitle="Persisted reproducible runs">
        <DataTable headers={['Scenario', 'Severity / Dur', 'Impact', 'Resilience', 'Timestamp', 'Actions']}>
          {(histQ.data || []).map((h) => (
            <tr key={h.id} className="hover:bg-[#202522]">
              <td className="py-2.5 pr-3 font-medium text-[#F4F0E8]">{h.scenario_name}</td>
              <td className="py-2.5 pr-3 font-mono text-[#A6A398] tabular-nums">{Math.round(h.severity * 100)}% · {h.duration_minutes}m</td>
              <td className="py-2.5 pr-3 font-mono text-[#C8794D] tabular-nums">{h.impact_score.toFixed(1)}</td>
              <td className="py-2.5 pr-3 font-mono text-[#718477] tabular-nums">{h.resilience_before.toFixed(1)} → {h.resilience_after.toFixed(1)}</td>
              <td className="py-2.5 pr-3 text-[#A6A398]">{formatDateTime(h.created_at)}</td>
              <td className="py-2.5 text-right space-x-2">
                <Button size="sm" variant="secondary" onClick={() => loadSim(h.id)}>Load</Button>
                <button type="button" onClick={() => delMut.mutate(h.id)} className="text-[#A6A398] hover:text-[#B5544B] align-middle">
                  <Trash2 className="h-4 w-4 inline" />
                </button>
              </td>
            </tr>
          ))}
        </DataTable>
      </ChartCard>
    </div>
  );
};
