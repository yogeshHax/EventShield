import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ShieldAlert, Play } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EventGuard } from '../hooks/useActiveEvent';
import { getErrorMessage, simApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import type { StressTestResult } from '../types';
import { Button, Field, MetricCard, PageHeader, StatusBadge, inputCls } from '../components/common/ui';

export const StressTestPage: React.FC = () => (
  <EventGuard>{(event) => <StressTestInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const StressTestInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const push = useAppStore((s) => s.pushNotification);
  const [includePairwise, setIncludePairwise] = useState(true);
  const [includeBackup, setIncludeBackup] = useState(true);
  const [maxPairs, setMaxPairs] = useState(12);
  const [severity, setSeverity] = useState(1.0);
  const [duration, setDuration] = useState(120);
  const [result, setResult] = useState<StressTestResult | null>(null);

  const runMut = useMutation({
    mutationFn: () =>
      simApi.stressTest(eventId, {
        include_pairwise: includePairwise,
        include_backup_failure: includeBackup,
        max_pairs: maxPairs,
        severity,
        duration_minutes: duration,
      }),
    onSuccess: (data) => {
      setResult(data);
      push('Stress test complete', `Executed ${data.total_scenarios_run} deterministic scenarios.`, 'success');
    },
    onError: (e) => push('Stress test failed', getErrorMessage(e), 'error'),
  });

  const activityNames = result?.vulnerability_matrix[0]
    ? Object.keys(result.vulnerability_matrix[0].activity_impacts)
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Automated Vulnerability Sweep"
        title={`Stress Testing — ${eventName}`}
        subtitle="Systematically evaluate every single resource outage, backup-mitigated run, and pairwise multi-failure combination using the deterministic backend engine."
      />

      <div className="panel-card flex flex-wrap items-end gap-4 p-5">
        <label className="flex items-center gap-2 text-xs text-[#F4F0E8]">
          <input type="checkbox" className="accent-[#C8794D]" checked={includePairwise} onChange={(e) => setIncludePairwise(e.target.checked)} />
          Include pairwise combos
        </label>
        <label className="flex items-center gap-2 text-xs text-[#F4F0E8]">
          <input type="checkbox" className="accent-[#C8794D]" checked={includeBackup} onChange={(e) => setIncludeBackup(e.target.checked)} />
          Compare backup mitigation
        </label>
        <div className="w-28"><Field label="Max Pairs"><input type="number" min={0} max={40} className={inputCls} value={maxPairs} onChange={(e) => setMaxPairs(Number(e.target.value))} /></Field></div>
        <div className="w-28"><Field label="Severity (0-1)"><input type="number" step="0.1" min={0.1} max={1} className={inputCls} value={severity} onChange={(e) => setSeverity(Number(e.target.value))} /></Field></div>
        <div className="w-28"><Field label="Duration (m)"><input type="number" min={5} max={1440} className={inputCls} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></Field></div>
        <Button onClick={() => runMut.mutate()} disabled={runMut.isPending}>
          <Play className="h-4 w-4" />
          {runMut.isPending ? 'Running Sweep…' : 'Run Stress Test'}
        </Button>
      </div>

      {!result ? (
        <div className="panel-card flex flex-col items-center justify-center p-14 text-center">
          <ShieldAlert className="h-10 w-10 text-[#C8794D]/60 mb-3" />
          <h3 className="font-display text-lg font-semibold text-[#F4F0E8]">Ready to stress-test</h3>
          <p className="mt-1 max-w-md text-xs text-[#A6A398]">Click &ldquo;Run Stress Test&rdquo; to compute vulnerability rankings, worst-case combinations, activity failure frequencies and a resource×activity heatmap matrix.</p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Scenarios Executed" value={result.total_scenarios_run} sub={`${result.summary.single_failure_count} single · ${result.summary.pairwise_count} pairwise`} icon={<ShieldAlert className="h-4 w-4" />} />
            <MetricCard label="Worst-Case Impact" value={result.summary.worst_case_impact.toFixed(1)} sub={result.summary.worst_case_scenario || ''} accent="#B5544B" />
            <MetricCard label="Most Vulnerable" value={result.summary.most_vulnerable_resource || '—'} sub={`${result.summary.hard_recovery_count} hard-recovery faults`} accent="#C8794D" />
            <MetricCard label="P90 Impact" value={result.summary.impact_stats.p90.toFixed(1)} sub={`Mean ${result.summary.impact_stats.mean.toFixed(1)}`} accent="#C9A45C" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="panel-card p-5">
              <h2 className="mb-3 font-display text-lg font-semibold text-[#F4F0E8]">Vulnerability Ranking (Solo Impact)</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.vulnerability_ranking.slice(0, 8)} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(119,129,135,0.18)" />
                    <XAxis type="number" domain={[0, 100]} stroke="#A6A398" fontSize={11} />
                    <YAxis type="category" dataKey="name" stroke="#F4F0E8" width={135} fontSize={11} />
                    <Tooltip contentStyle={{ background: '#171918', border: '1px solid rgba(119,129,135,0.4)', borderRadius: 8, color: '#F4F0E8' }} />
                    <Bar dataKey="solo_impact_score" radius={[0, 5, 5, 0]}>
                      {result.vulnerability_ranking.slice(0, 8).map((v, idx) => (
                        <Cell key={idx} fill={v.solo_impact_score >= 50 ? '#B5544B' : v.solo_impact_score >= 20 ? '#C9A45C' : '#718477'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel-card p-5">
              <h2 className="mb-3 font-display text-lg font-semibold text-[#F4F0E8]">Activity Failure Frequency</h2>
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {result.failure_frequency.map((f) => (
                  <div key={f.activity_id} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#F4F0E8] font-medium">{f.name}</span>
                      <span className="font-mono text-[#A6A398]">{f.failure_count} hits ({f.failure_rate_percent}%)</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#171918] overflow-hidden">
                      <div className="h-full rounded-full bg-[#C8794D]" style={{ width: `${Math.min(100, f.failure_rate_percent)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Resource x Activity Vulnerability Heatmap Matrix */}
          {activityNames.length > 0 && (
            <div className="panel-card p-5 overflow-x-auto">
              <h2 className="mb-3 font-display text-lg font-semibold text-[#F4F0E8]">Resource × Activity Vulnerability Matrix (%)</h2>
              <table className="w-full text-left text-[11px] font-mono">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#A6A398]">
                    <th className="py-2 pr-3">Resource</th>
                    {activityNames.map((a) => (
                      <th key={a} className="py-2 px-2 text-center max-w-[90px] truncate">{a.slice(0, 12)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {result.vulnerability_matrix.map((row) => (
                    <tr key={row.resource_id}>
                      <td className="py-2 pr-3 text-[#F4F0E8] whitespace-nowrap">{row.resource_name}</td>
                      {activityNames.map((an) => {
                        const val = row.activity_impacts[an] || 0;
                        const bg = val >= 60 ? 'rgba(217,75,69,0.55)' : val >= 25 ? 'rgba(232,184,77,0.45)' : val > 2 ? 'rgba(242,106,56,0.22)' : 'rgba(95,153,144,0.12)';
                        return (
                          <td key={an} className="py-2 px-2 text-center rounded" style={{ backgroundColor: bg }}>
                            {val.toFixed(0)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Worst-Case Table */}
          <div className="panel-card p-5 overflow-x-auto">
            <h2 className="mb-3 font-display text-lg font-semibold text-[#F4F0E8]">Worst-Case Scenarios</h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.08] font-mono uppercase text-[#A6A398]">
                <tr>
                  <th className="py-2 pr-3">Scenario</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Impact</th>
                  <th className="py-2 pr-3">RS After</th>
                  <th className="py-2 pr-3">Acts Hit</th>
                  <th className="py-2">Recovery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {result.worst_case_scenarios.map((s, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-3 font-medium text-[#F4F0E8]">{s.scenario_name}</td>
                    <td className="py-2 pr-3 font-mono text-[#A6A398]">{s.mode}</td>
                    <td className="py-2 pr-3 font-mono text-[#B5544B]">{s.impact_score.toFixed(1)}</td>
                    <td className="py-2 pr-3 font-mono text-[#718477]">{s.resilience_after.toFixed(1)}</td>
                    <td className="py-2 pr-3 font-mono">{s.affected_activities}</td>
                    <td className="py-2"><StatusBadge label={s.recovery_difficulty} tone={s.recovery_difficulty} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
