import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Box,
  Calendar,
  CalendarClock,
  Flame,
  GitBranch,
  MapPin,
  Package,
  Users,
  Wrench,
} from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { analyticsApi, getErrorMessage, modelApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, ChartCard, ErrorState, LoadingState, MetricCard, RiskIndicator, StatusBadge } from '../components/common/ui';
import { CircularTypography } from '../components/common/CircularTypography';
import { formatDate, formatDateTime, stateColor } from '../utils/format';
import type { EventItem } from '../types';

export const DashboardPage: React.FC = () => (
  <EventGuard>{(event) => <DashboardInner event={event} />}</EventGuard>
);

const DashboardInner: React.FC<{ event: EventItem }> = ({ event }) => {
  const activeSim = useAppStore((s) => s.activeSimulation);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['analytics', event.id],
    queryFn: () => analyticsApi.get(event.id),
  });
  const resourcesQ = useQuery({
    queryKey: ['resources', event.id],
    queryFn: () => modelApi.resources(event.id),
  });

  if (isLoading) return <LoadingState label="Synchronising event telemetry…" />;
  if (error || !data) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;

  const score = data.resilience;
  const resources = resourcesQ.data || [];
  const infraResources = resources.filter(
    (r) => !r.is_backup && ['electricity', 'internet', 'water', 'rooms', 'transportation', 'emergency'].includes(r.category)
  );
  const activeRisksCount = data.dependency.single_points_of_failure.length + data.gaps.totals.items_with_shortage;
  const shortageItems = data.gaps.shortage_items.slice(0, 5);
  const scoreColor = score.overall >= 70 ? '#718477' : score.overall >= 50 ? '#C9A45C' : '#B5544B';

  return (
    <div className="space-y-8">
      {/* Editorial event masthead: cream identity block against the dark workspace */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="grid gap-px overflow-hidden border border-[#F4F0E8]/10 bg-[#F4F0E8]/10 lg:grid-cols-12"
      >
        <div className="cream-grain relative overflow-hidden p-6 text-[#171918] lg:col-span-8 lg:p-9">
          <div className="pointer-events-none absolute -right-24 -top-24 opacity-[0.07]">
            <CircularTypography tone="dark" rings={4} size={420} opacity={1} text="EVENTSHIELD · OPERATIONAL RESILIENCE · " />
          </div>
          <div className="relative">
            <div className="flex flex-wrap items-center gap-3">
              <span className="border border-[#171918]/25 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.2em]">{event.status}</span>
              <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#171918]/55">
                {event.category} · Event Overview
              </span>
            </div>
            <h1 className="mt-4 max-w-2xl font-display text-[40px] leading-[0.98] text-[#171918] sm:text-[54px]">
              {event.name}
            </h1>
            <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-[#171918]/65">
              {event.description || 'Operational overview of venue readiness, resource coverage and resilience exposure.'}
            </p>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[#171918]/70">
              <span className="inline-flex items-center gap-2"><Calendar className="h-3.5 w-3.5" />{formatDate(event.event_date)} · {event.start_time}–{event.end_time}</span>
              <span className="inline-flex items-center gap-2"><MapPin className="h-3.5 w-3.5" />{event.venue_name || 'Venue TBD'}</span>
              <span className="inline-flex items-center gap-2"><Users className="h-3.5 w-3.5" />{event.expected_participants.toLocaleString()} participants</span>
            </div>
            <div className="mt-7 flex flex-wrap gap-2">
              <Link to="/app/digital-twin">
                <span className="inline-flex items-center gap-2 bg-[#171918] px-4 py-2.5 text-[12px] font-semibold text-[#F1EEE6] transition-colors hover:bg-[#262b28]">
                  <Box className="h-4 w-4 text-[#C8794D]" /> Open Venue Workspace
                </span>
              </Link>
              <Link to="/app/simulations">
                <span className="inline-flex items-center gap-2 border border-[#171918]/25 px-4 py-2.5 text-[12px] font-semibold text-[#171918] transition-colors hover:bg-[#171918]/10">
                  <Flame className="h-4 w-4" /> What-If Simulator
                </span>
              </Link>
            </div>
          </div>
        </div>

        {/* Resilience index */}
        <div className="flex flex-col justify-between bg-[#1b1f1d] p-6 lg:col-span-4 lg:p-8">
          <div className="flex items-start justify-between">
            <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-[#A6A398]">Resilience Index</span>
            <StatusBadge label={score.label} tone={score.overall >= 70 ? 'operational' : score.overall >= 50 ? 'warning' : 'failed'} />
          </div>
          <div className="my-6">
            <div className="font-display text-[88px] leading-none tabular-nums" style={{ color: scoreColor }}>
              {score.overall.toFixed(1)}
            </div>
            <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.2em] text-[#A6A398]">of 100 · weighted index</div>
          </div>
          <div className="space-y-2.5">
            {Object.entries(score.components).slice(0, 4).map(([key, comp]) => (
              <div key={key}>
                <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em]">
                  <span className="text-[#A6A398]">{comp.label}</span>
                  <span className="tabular-nums text-[#F4F0E8]">{comp.score.toFixed(0)}</span>
                </div>
                <div className="mt-1 h-[2px] bg-[#F4F0E8]/10">
                  <div className="h-full" style={{ width: `${Math.min(100, comp.score)}%`, backgroundColor: scoreColor }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.section>

      {activeSim && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[#C8794D]/50 bg-[#C8794D]/10 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <StatusBadge label={`ACTIVE SIM · ${activeSim.results.overall_state}`} tone={activeSim.results.overall_state} />
              <span className="truncate font-mono text-[11px] text-[#F4F0E8]">{activeSim.scenario_name}</span>
            </div>
            <p className="mt-1 text-[12px] text-[#F4F0E8]/80">{activeSim.results.summary}</p>
          </div>
          <div className="flex gap-2">
            <Link to="/app/digital-twin"><Button size="sm" variant="teal">View in 3D</Button></Link>
            <Link to="/app/recovery"><Button size="sm">Recovery Plan</Button></Link>
          </div>
        </div>
      )}

      {/* Operational metrics */}
      <div className="grid gap-px bg-[#F4F0E8]/10 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Venue Readiness', value: `${data.quick_stats.venue_rooms}`, sub: `${data.quick_stats.floors} floors · ${data.quick_stats.venue_objects} objects`, accent: '#718477', icon: <Box className="h-4 w-4" /> },
          { label: 'Resource Coverage', value: `${data.gaps.totals.sufficiency_percent}%`, sub: `${data.gaps.totals.items_with_shortage} shortage item(s)`, accent: data.gaps.totals.items_with_shortage > 0 ? '#C9A45C' : '#718477', icon: <Package className="h-4 w-4" /> },
          { label: 'Critical Issues', value: activeRisksCount, sub: `${data.dependency.single_points_of_failure.length} single points of failure`, accent: activeRisksCount > 0 ? '#B5544B' : '#718477', icon: <AlertTriangle className="h-4 w-4" /> },
          { label: 'Dependencies', value: data.quick_stats.dependencies, sub: `${data.dependency.critical_paths.length} critical paths`, accent: '#C8794D', icon: <GitBranch className="h-4 w-4" /> },
        ].map((m, i) => (
          <MetricCard key={m.label} index={i} {...m} />
        ))}
      </div>

      {/* Main editorial columns */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Resource coverage bars */}
        <ChartCard
          title="Resource Coverage by Category"
          subtitle="Available versus required coverage and allocated share"
          className="lg:col-span-7"
          action={<Link to="/app/resources" className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8794D] hover:underline">Manage <ArrowUpRight className="h-3.5 w-3.5" /></Link>}
        >
          <div className="space-y-4">
            {data.gaps.categories.slice(0, 9).map((c) => (
              <div key={c.category}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[12px] font-medium text-[#F4F0E8]">{c.label}</span>
                  <span className="font-mono text-[10px] tabular-nums text-[#A6A398]">
                    {c.available}/{c.required} {c.unit} · <span className={c.shortage > 0 ? 'text-[#B5544B]' : 'text-[#718477]'}>{c.shortage > 0 ? `short ${c.shortage}` : 'covered'}</span>
                  </span>
                </div>
                <div className="relative mt-2 h-1.5 bg-[#171918]">
                  <div className="absolute inset-y-0 left-0 bg-[#718477]" style={{ width: `${Math.min(100, c.utilisation_percent)}%` }} />
                  <div className="absolute inset-y-0 left-0 bg-[#C8794D]" style={{ width: `${Math.min(100, c.allocation_utilisation_percent)}%`, opacity: 0.7 }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-4 font-mono text-[9px] uppercase tracking-[0.14em] text-[#A6A398]">
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-3 bg-[#718477]" /> Availability</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-3 bg-[#C8794D]" /> Allocated</span>
          </div>
        </ChartCard>

        {/* Critical issues */}
        <div className="space-y-6 lg:col-span-5">
          <ChartCard
            title="Critical Issues"
            subtitle="Shortages and single points of failure"
            action={<Link to="/app/dependencies" className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8794D] hover:underline">Graph →</Link>}
          >
            <div className="space-y-2.5">
              {shortageItems.map((s) => (
                <div key={s.resource_id} className="flex items-center justify-between gap-3 border-l-2 border-[#C9A45C] bg-[#181c1a] px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium text-[#F4F0E8]">{s.name}</div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#A6A398]">{s.category_label} · {s.suggested_action}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[#C9A45C]">-{s.shortage} {s.unit}</span>
                </div>
              ))}
              {data.dependency.single_points_of_failure.slice(0, 3).map((s) => (
                <div key={s.resource_id} className="space-y-1.5 border-l-2 border-[#B5544B] bg-[#181c1a] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#F4F0E8]">{s.name}</span>
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#A6A398]">SPOF</span>
                  </div>
                  <RiskIndicator score={s.exposure_percent} label="Cascade exposure" />
                </div>
              ))}
              {shortageItems.length === 0 && data.dependency.single_points_of_failure.length === 0 && (
                <p className="py-4 text-center text-[12px] text-[#A6A398]">No critical shortages or single points of failure.</p>
              )}
            </div>
          </ChartCard>

          <ChartCard
            title="Upcoming Activities"
            subtitle="Scheduled sessions with attendance"
            action={<Link to="/app/schedule" className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8794D] hover:underline"><CalendarClock className="h-3.5 w-3.5" />Schedule</Link>}
          >
            <div className="space-y-1">
              {data.activities.slice(0, 5).map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 border-b border-[#F4F0E8]/[0.06] py-2 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium text-[#F4F0E8]">{a.name}</div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#A6A398]">{a.room} · {a.expected_attendance} pax</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono text-[10px] tabular-nums text-[#718477]">{a.start_time}–{a.end_time}</div>
                    <StatusBadge label={a.priority} tone={a.priority} dot={false} />
                  </div>
                </div>
              ))}
            </div>
          </ChartCard>
        </div>
      </div>

      {/* Infrastructure + recent runs */}
      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard title="Infrastructure Readiness" subtitle="Primary utility and venue nodes with live simulation state" className="lg:col-span-7">
          <div className="grid gap-px bg-[#F4F0E8]/10 sm:grid-cols-2">
            {infraResources.slice(0, 8).map((r) => {
              const simState = activeSim?.results.resource_states.find((s) => s.id === r.id);
              const statusLabel = simState?.is_target ? 'failed' : simState?.backup_active ? 'recovery' : simState?.state || r.status;
              const pct = r.required_quantity > 0 ? Math.min(100, Math.round((r.available_quantity / r.required_quantity) * 100)) : 100;
              return (
                <div key={r.id} className="bg-[#1e2320] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] font-medium text-[#F4F0E8]">{r.name}</span>
                    <StatusBadge label={statusLabel} tone={statusLabel} />
                  </div>
                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] tabular-nums text-[#A6A398]">
                    <span className="uppercase tracking-[0.14em]">{r.category}</span>
                    <span>{r.available_quantity} {r.unit}</span>
                  </div>
                  <div className="mt-2 h-[2px] bg-[#171918]">
                    <div className="h-full bg-[#718477]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </ChartCard>

        <ChartCard
          title="Recent Simulations"
          subtitle="Deterministic failure and recovery runs"
          className="lg:col-span-5"
          action={<Link to="/app/simulations" className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8794D] hover:underline"><Wrench className="h-3.5 w-3.5" />Open</Link>}
        >
          {data.simulations.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center border border-dashed border-[#F4F0E8]/12 p-4 text-center">
              <p className="text-[12px] text-[#A6A398]">No simulations run yet.</p>
              <Link to="/app/simulations" className="mt-3"><Button size="sm"><Flame className="h-3.5 w-3.5" />Run First Failure Test</Button></Link>
            </div>
          ) : (
            <div className="space-y-1">
              {data.simulations.slice(0, 5).map((sim) => (
                <div key={sim.id} className="flex items-center justify-between gap-3 border-b border-[#F4F0E8]/[0.06] py-2.5 last:border-0">
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium text-[#F4F0E8]">{sim.scenario_name}</div>
                    <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-[#A6A398]">{formatDateTime(sim.created_at)} · {sim.affected_activities} affected</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] tabular-nums">
                    <span style={{ color: stateColor(sim.impact_score > 40 ? 'failed' : sim.impact_score > 15 ? 'warning' : 'operational') }}>
                      IMP {sim.impact_score.toFixed(0)}
                    </span>
                    <span className="text-[#718477]">RS {sim.resilience_after.toFixed(1)}</span>
                    <Link to="/app/simulations" className="text-[#A6A398] hover:text-[#F4F0E8]"><ArrowRight className="h-3.5 w-3.5" /></Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ChartCard>
      </div>
    </div>
  );
};
