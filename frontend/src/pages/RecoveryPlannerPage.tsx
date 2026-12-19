import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Flame, ShieldCheck, Wrench } from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { getErrorMessage, modelApi, simApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, ChartCard, Field, PageHeader, RiskIndicator, StatusBadge, inputCls } from '../components/common/ui';
import { formatDateTime } from '../utils/format';

export const RecoveryPlannerPage: React.FC = () => (
  <EventGuard>{(event) => <RecoveryInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const RecoveryInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const qc = useQueryClient();
  const { activeSimulation, setActiveSimulation, pushNotification } = useAppStore();
  const resQ = useQuery({ queryKey: ['resources', eventId], queryFn: () => modelApi.resources(eventId) });
  const plansQ = useQuery({ queryKey: ['recovery-plans', eventId], queryFn: () => simApi.recoveryPlans(eventId) });

  const [planName, setPlanName] = useState('Failover Recovery Plan');
  const [selectedBackups, setSelectedBackups] = useState<number[]>([]);

  const backups = (resQ.data || []).filter((r) => r.is_backup);

  const createPlanMut = useMutation({
    mutationFn: () =>
      simApi.createRecoveryPlan(eventId, {
        simulation_id: activeSimulation?.id,
        name: planName,
        activated_backup_ids: selectedBackups,
      }),
    onSuccess: (plan) => {
      qc.invalidateQueries({ queryKey: ['recovery-plans', eventId] });
      pushNotification('Plan validated', `Status: ${plan.validation_summary.valid ? 'Ready to apply' : 'Constraint issues'}`, 'success');
    },
    onError: (e) => pushNotification('Plan error', getErrorMessage(e), 'error'),
  });

  const invalidateAll = () => {
    for (const key of ['recovery-plans', 'resources', 'analytics', 'activities', 'schedule', 'dependency-analysis', 'venue', 'events']) {
      qc.invalidateQueries({ queryKey: [key, eventId] });
    }
    qc.invalidateQueries({ queryKey: ['events'] });
  };

  const applyPlanMut = useMutation({
    mutationFn: (planId: number) => simApi.applyRecoveryPlan(eventId, planId),
    onSuccess: async (plan) => {
      invalidateAll();
      if (activeSimulation) {
        const recovered = await simApi.recover(eventId, activeSimulation.id, plan.activated_backup_ids);
        setActiveSimulation(recovered);
      }
      pushNotification('Recovery applied', 'Backups activated and validated schedule changes saved.', 'success');
    },
    onError: (e) => pushNotification('Apply failed', getErrorMessage(e), 'error'),
  });

  const restorePlanMut = useMutation({
    mutationFn: (planId: number) => simApi.restoreRecoveryPlan(eventId, planId),
    onSuccess: () => {
      invalidateAll();
      pushNotification('Original restored', 'Schedule, rooms and backup states returned to the baseline.', 'info');
    },
    onError: (e) => pushNotification('Restore failed', getErrorMessage(e), 'error'),
  });

  const toggleBackup = (id: number) =>
    setSelectedBackups((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const sim = activeSimulation;

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Validated Failover Workspace"
        title={`Recovery Planner — ${eventName}`}
        subtitle="Compare disrupted vs recovered event states side-by-side, validate available backup capacity, and apply actionable recovery plans."
        actions={
          <Link to="/app/simulations">
            <Button variant="secondary"><Flame className="h-4 w-4" />Simulation Lab</Button>
          </Link>
        }
      />

      {/* Side-by-side Original vs Recovered comparison */}
      {sim && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="panel-card border-[#B5544B]/35 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#d7938c]">Original / Unmitigated State</span>
              <StatusBadge label="Unmitigated" tone="failed" />
            </div>
            <div className="font-display text-3xl font-bold text-[#F4F0E8] tabular-nums">
              {sim.results.resilience.without_backups?.overall.toFixed(1) ?? sim.resilience_before.toFixed(1)}
              <span className="ml-2 text-xs font-mono text-[#A6A398]">/ 100 resilience</span>
            </div>
            <RiskIndicator score={sim.impact_score} label="Scenario Impact" />
            <p className="text-xs text-[#A6A398]">Targets: {sim.results.target_names.join(', ')}</p>
          </div>

          <div className="panel-card border-[#718477]/45 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#a8bbae]">Recovered / Active State</span>
              <StatusBadge label={sim.results.overall_state} tone={sim.results.overall_state} />
            </div>
            <div className="flex items-baseline gap-2 font-display text-3xl font-bold text-[#718477] tabular-nums">
              {sim.resilience_after.toFixed(1)}
              <span className="inline-flex items-center gap-1 font-mono text-xs text-[#C8794D]">
                <ArrowRight className="h-3.5 w-3.5" />
                {sim.activated_backup_ids.length} backup(s) active
              </span>
            </div>
            <RiskIndicator score={Math.max(0, 100 - sim.resilience_after)} label="Residual Risk" />
            <p className="text-xs text-[#A6A398]">Schedule: {sim.results.schedule.counts.relocate} relocated · {sim.results.schedule.counts.reschedule} shifted · {sim.results.schedule.counts.unresolved} unresolved</p>
          </div>
        </div>
      )}

      {sim ? (
        <ChartCard title={`Recommended Actions — ${sim.scenario_name}`} subtitle="Rule-based actions with constraints, resource availability and ETAs">
          <div className="space-y-3">
            {sim.results.recovery_plan.map((rec) => (
              <div key={rec.id} className="rounded-xl border border-white/[0.08] bg-[#202522] p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label={rec.priority} tone={rec.priority} />
                      <StatusBadge label={rec.status} tone={rec.status === 'active' ? 'operational' : rec.status === 'unresolved' ? 'failed' : 'warning'} dot={false} />
                      {rec.estimated_recovery_minutes !== undefined && (
                        <span className="font-mono text-[10px] text-[#A6A398]">ETA ~{rec.estimated_recovery_minutes} min</span>
                      )}
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#F4F0E8]">{rec.action}</h3>
                    <p className="text-[#A6A398]"><strong className="text-[#F4F0E8]/85">Issue:</strong> {rec.problem}</p>
                    <p className="text-[#718477]"><strong>Impact:</strong> {rec.expected_impact}</p>
                    {rec.constraints && rec.constraints.length > 0 && (
                      <div className="text-[11px] text-[#C9A45C]">Constraints: {rec.constraints.join(' · ')}</div>
                    )}
                  </div>
                  {rec.backup_id && rec.status !== 'active' && (
                    <Button
                      size="sm"
                      variant={selectedBackups.includes(rec.backup_id) ? 'teal' : 'primary'}
                      onClick={() => toggleBackup(rec.backup_id!)}
                    >
                      {selectedBackups.includes(rec.backup_id) ? 'Selected' : 'Select Backup'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </ChartCard>
      ) : (
        <div className="panel-card p-10 text-center">
          <Wrench className="mx-auto mb-2 h-8 w-8 text-[#C8794D]/60" />
          <h3 className="font-display text-lg font-semibold text-[#F4F0E8]">No active simulation loaded</h3>
          <p className="mt-1 text-xs text-[#A6A398]">Run a failure scenario in the Simulation Lab to generate targeted recovery actions.</p>
        </div>
      )}

      {/* Build & Validate */}
      <ChartCard title="Build & Validate Recovery Plan" subtitle="Select standby backups — unavailable/failed units are blocked">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan Name">
            <input className={inputCls} value={planName} onChange={(e) => setPlanName(e.target.value)} />
          </Field>
          <div className="space-y-1.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#A6A398]">Available Backups</div>
            <div className="space-y-1.5 rounded-lg border border-white/[0.08] bg-[#171918] p-2.5">
              {backups.map((b) => (
                <label key={b.id} className="flex cursor-pointer items-center justify-between text-xs">
                  <span className="flex items-center gap-2">
                    <input type="checkbox" className="accent-[#718477]" disabled={b.status === 'failed'} checked={selectedBackups.includes(b.id)} onChange={() => toggleBackup(b.id)} />
                    <span className={b.status === 'failed' ? 'line-through text-[#A6A398]' : 'text-[#F4F0E8]'}>{b.name}</span>
                  </span>
                  <StatusBadge label={b.status} tone={b.status} dot={false} />
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4">
          <Button onClick={() => createPlanMut.mutate()} disabled={createPlanMut.isPending}>
            <ShieldCheck className="h-4 w-4" /> Validate &amp; Save Plan
          </Button>
        </div>
      </ChartCard>

      {/* Saved Plans */}
      <ChartCard title="Saved Recovery Plans">
        {(plansQ.data || []).length === 0 ? (
          <p className="text-xs text-[#A6A398]">No saved recovery plans yet.</p>
        ) : (
          <div className="space-y-2.5">
            {(plansQ.data || []).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#202522] p-4 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-sm font-semibold text-[#F4F0E8]">{p.name}</span>
                    <StatusBadge label={p.status} tone={p.status === 'applied' ? 'applied' : p.status === 'restored' ? 'standby' : 'warning'} />
                  </div>
                  <div className="mt-1 text-[#A6A398] font-mono text-[11px]">
                    {formatDateTime(p.created_at)} · RS {p.resilience_before.toFixed(1)} → <span className="text-[#718477]">{p.resilience_after.toFixed(1)}</span>
                  </div>
                </div>
                {p.status === 'draft' ? (
                  <Button size="sm" variant="teal" onClick={() => applyPlanMut.mutate(p.id)} disabled={applyPlanMut.isPending}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Apply Plan
                  </Button>
                ) : p.status === 'applied' ? (
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase text-[#718477]">APPLIED</span>
                    <Button size="sm" variant="secondary" onClick={() => restorePlanMut.mutate(p.id)} disabled={restorePlanMut.isPending}>
                      Restore Original
                    </Button>
                  </div>
                ) : (
                  <span className="font-mono text-[10px] uppercase text-[#A6A398]">RESTORED</span>
                )}
              </div>
            ))}
          </div>
        )}
      </ChartCard>
    </div>
  );
};
