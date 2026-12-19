import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EventGuard } from '../hooks/useActiveEvent';
import { analyticsApi, getErrorMessage } from '../services/api';
import { Button, ChartCard, ErrorState, LoadingState, MetricCard, PageHeader, RiskIndicator, StatusBadge } from '../components/common/ui';

export const AnalyticsPage: React.FC = () => (
  <EventGuard>{(event) => <AnalyticsInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const AnalyticsInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['analytics', eventId],
    queryFn: () => analyticsApi.get(eventId),
  });

  if (isLoading) return <LoadingState label="Computing executive analytics…" />;
  if (error || !data) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;

  const rp = data.recovery_performance;
  const simChart = [...data.simulations].reverse().slice(-12).map((s) => ({
    name: s.scenario_name.slice(0, 14),
    impact: s.impact_score,
    resilience: s.resilience_after,
  }));

  const riskPie = [
    { name: 'SPOFs', value: data.dependency.single_points_of_failure.length, color: '#B5544B' },
    { name: 'Shortages', value: data.gaps.totals.items_with_shortage, color: '#C9A45C' },
    { name: 'Cycles', value: data.dependency.counts.cycles, color: '#C8794D' },
    { name: 'Healthy', value: Math.max(1, data.gaps.totals.primary_items - data.gaps.totals.items_with_shortage), color: '#718477' },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Executive Intelligence"
        title={`Analytics — ${eventName}`}
        subtitle="Comprehensive resilience scoring, resource utilisation, risk distribution, scenario comparison and recovery performance."
        actions={
          <Link to="/app/reports">
            <Button>
              <Download className="h-4 w-4" />
              Export PDF Report
            </Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard index={0} label="Resilience Score" value={`${data.resilience.overall}/100`} sub="Illustrative weighted index" accent="#718477" status={data.resilience.label} />
        <MetricCard index={1} label="Resource Coverage" value={`${data.gaps.totals.sufficiency_percent}%`} sub={`${data.gaps.totals.items_with_shortage} shortage(s)`} accent="#C9A45C" />
        <MetricCard index={2} label="Recovery Gain (Avg)" value={`${rp.avg_recovery_gain >= 0 ? '+' : ''}${rp.avg_recovery_gain}`} sub={`${rp.recovered_runs} backup-assisted runs`} accent="#C8794D" />
        <MetricCard index={3} label="Mean Outage Impact" value={data.quick_stats.average_impact.toFixed(1)} sub={`${rp.total_runs} simulations logged`} accent="#B5544B" />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard title="Scenario Comparison: Impact vs Resilience" subtitle="Historical simulation trend across runs" className="lg:col-span-8">
          {simChart.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-xs text-[#A6A398]">Run simulations to populate comparison curves.</div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={simChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="name" stroke="#A6A398" fontSize={10} tickLine={false} />
                  <YAxis stroke="#A6A398" fontSize={11} domain={[0, 100]} tickLine={false} />
                  <Tooltip contentStyle={{ background: '#202522', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F4F0E8' }} />
                  <Legend />
                  <Area type="monotone" dataKey="resilience" name="Resilience After" stroke="#718477" fill="#718477" fillOpacity={0.18} strokeWidth={2} />
                  <Area type="monotone" dataKey="impact" name="Impact Score" stroke="#B5544B" fill="#B5544B" fillOpacity={0.15} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <ChartCard title="Risk Distribution" subtitle="Current vulnerabilities & adequacy" className="lg:col-span-4">
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={riskPie} dataKey="value" innerRadius={48} outerRadius={72} paddingAngle={3} stroke="none">
                  {riskPie.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#202522', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F4F0E8' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {riskPie.map((r) => (
              <div key={r.name} className="flex items-center justify-between rounded-lg bg-[#171918] px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 text-[#A6A398]">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: r.color }} />
                  {r.name}
                </span>
                <span className="font-mono font-semibold text-[#F4F0E8]">{r.value}</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title="Resource Utilisation (%)" subtitle="Available supply vs required demand per category">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.gaps.categories}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="label" stroke="#A6A398" fontSize={10} tickLine={false} />
                <YAxis stroke="#A6A398" fontSize={11} unit="%" tickLine={false} />
                <Tooltip contentStyle={{ background: '#202522', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#F4F0E8' }} />
                <Bar dataKey="utilisation_percent" name="Coverage %" fill="#718477" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard title="Critical Dependency Analysis" subtitle="Highest-exposure single points of failure">
          <div className="space-y-3">
            {data.dependency.critical_resources.slice(0, 5).map((r) => (
              <div key={r.resource_id} className="rounded-xl bg-[#202522] border border-white/[0.06] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F4F0E8]">{r.name}</span>
                  <StatusBadge label={`${r.affected_activity_count} acts`} tone={r.priority} dot={false} />
                </div>
                <RiskIndicator score={r.exposure_percent} label="Weighted Exposure" />
              </div>
            ))}
          </div>
        </ChartCard>
      </div>
    </div>
  );
};
