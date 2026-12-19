import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, Plus, Trash2 } from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { getErrorMessage, modelApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import type { Priority } from '../types';
import { Button, Field, LoadingState, PageHeader, StatusBadge, inputCls } from '../components/common/ui';

export const ScheduleOptimiserPage: React.FC = () => (
  <EventGuard>{(event) => <ScheduleInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const ScheduleInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const qc = useQueryClient();
  const { activeSimulation, pushNotification } = useAppStore();
  const [view, setView] = useState<'revised' | 'disrupted' | 'original'>('revised');

  const schedQ = useQuery({ queryKey: ['schedule', eventId], queryFn: () => modelApi.schedule(eventId) });
  const actsQ = useQuery({ queryKey: ['activities', eventId], queryFn: () => modelApi.activities(eventId) });

  const [form, setForm] = useState({
    name: '',
    room: 'Main Auditorium',
    start_time: '10:00',
    end_time: '11:00',
    priority: 'high' as Priority,
    expected_attendance: 100,
  });

  const addAct = useMutation({
    mutationFn: () => modelApi.createActivity(eventId, form),
    onSuccess: () => {
      setForm((f) => ({ ...f, name: '' }));
      qc.invalidateQueries({ queryKey: ['schedule', eventId] });
      qc.invalidateQueries({ queryKey: ['activities', eventId] });
      pushNotification('Activity added', 'Schedule conflict check updated.', 'success');
    },
    onError: (e) => pushNotification('Error', getErrorMessage(e), 'error'),
  });

  const delAct = useMutation({
    mutationFn: (id: number) => modelApi.deleteActivity(eventId, id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', eventId] });
      qc.invalidateQueries({ queryKey: ['activities', eventId] });
    },
  });

  if (schedQ.isLoading) return <LoadingState label="Validating schedule constraints…" />;

  const schedule = activeSimulation?.results.schedule || schedQ.data!;
  const rows = view === 'original' ? schedule.original : view === 'disrupted' ? schedule.disrupted : schedule.revised;

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Constraint-Based Scheduler"
        title={`Schedule Optimiser — ${eventName}`}
        subtitle="Compare Original, Disrupted, and Recovered schedules. Validates room capacity, overlaps, 'precedes' dependencies, equipment and staff conflicts."
      />

      {/* Conflicts Alert */}
      {(schedule.original_conflicts.length > 0 || schedule.revised_conflicts.length > 0) && (
        <div className="panel-card border-[#C9A45C]/40 bg-[#C9A45C]/10 p-4 space-y-2">
          <div className="flex items-center gap-2 font-mono text-xs uppercase text-[#C9A45C]">
            <AlertTriangle className="h-4 w-4" />
            Detected Conflicts ({schedule.original_conflicts.length} baseline · {schedule.revised_conflicts.length} revised)
          </div>
          {[...schedule.original_conflicts, ...schedule.revised_conflicts].slice(0, 6).map((c, i) => (
            <div key={i} className="text-xs text-[#F4F0E8]">• [{c.type}] {c.message}</div>
          ))}
        </div>
      )}

      {/* View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-white/[0.1] bg-[#262b28] p-1">
          {(['original', 'disrupted', 'revised'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setView(tab)}
              className={`rounded-md px-3 py-1.5 font-mono text-xs uppercase transition-colors ${
                view === tab ? 'bg-[#C8794D] text-[#171918] font-semibold' : 'text-[#A6A398] hover:text-[#F4F0E8]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="flex gap-2 font-mono text-[11px] text-[#A6A398]">
          <StatusBadge label={`Relocated: ${schedule.counts.relocate}`} tone="recovery" dot={false} />
          <StatusBadge label={`Rescheduled: ${schedule.counts.reschedule}`} tone="warning" dot={false} />
          <StatusBadge label={`Unresolved: ${schedule.counts.unresolved}`} tone={schedule.counts.unresolved > 0 ? 'failed' : 'operational'} dot={false} />
        </div>
      </div>

      {/* Timetable */}
      <div className="panel-card overflow-x-auto p-5">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/[0.08] font-mono uppercase text-[#A6A398]">
            <tr>
              <th className="py-2 pr-3">Time</th>
              <th className="py-2 pr-3">Activity</th>
              <th className="py-2 pr-3">Room</th>
              <th className="py-2 pr-3">Attendance</th>
              <th className="py-2 pr-3">Priority</th>
              <th className="py-2 pr-3">State / Change</th>
              <th className="py-2 text-right">Remove</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {rows.map((r) => (
              <tr key={`${r.activity_id}-${view}`} className="hover:bg-[#171918]/60">
                <td className="py-2.5 pr-3 font-mono text-[#718477] whitespace-nowrap">{r.start_time} – {r.end_time}</td>
                <td className="py-2.5 pr-3 font-medium text-[#F4F0E8]">{r.name}</td>
                <td className="py-2.5 pr-3 text-[#F4F0E8]/90">{r.room}</td>
                <td className="py-2.5 pr-3 font-mono text-[#A6A398]">{r.expected_attendance}</td>
                <td className="py-2.5 pr-3"><StatusBadge label={r.priority} tone={r.priority} dot={false} /></td>
                <td className="py-2.5 pr-3">
                  <StatusBadge
                    label={r.change_type || r.state || 'scheduled'}
                    tone={
                      r.change_type === 'relocate' ? 'recovery' :
                      r.change_type === 'reschedule' ? 'warning' :
                      r.change_type === 'unresolved' || r.state === 'blocked' ? 'failed' :
                      r.state === 'degraded' ? 'warning' : 'operational'
                    }
                  />
                </td>
                <td className="py-2.5 text-right">
                  {actsQ.data?.some((a) => a.id === r.activity_id) && (
                    <button type="button" onClick={() => delAct.mutate(r.activity_id)} className="text-[#A6A398] hover:text-[#B5544B]">
                      <Trash2 className="h-4 w-4 inline" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Change Reasons */}
      {schedule.changes.some((c) => c.change_type !== 'unchanged') && (
        <div className="panel-card p-5 space-y-2.5">
          <h2 className="font-display text-lg font-semibold text-[#F4F0E8] flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#C8794D]" />
            Schedule Adjustment Reasons
          </h2>
          {schedule.changes.filter((c) => c.change_type !== 'unchanged').map((c) => (
            <div key={c.activity_id} className="rounded-lg border border-white/[0.08] bg-[#171918] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#F4F0E8]">{c.name}</span>
                <StatusBadge label={`${c.change_type} (+${c.delay_minutes}m)`} tone={c.change_type === 'unresolved' ? 'failed' : 'recovery'} />
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#A6A398]">
                {c.original.room} ({c.original.start_time}) → <span className="text-[#718477]">{c.revised.room} ({c.revised.start_time}–{c.revised.end_time})</span>
              </div>
              <p className="mt-1 text-[#A6A398]">{c.reason}</p>
            </div>
          ))}
        </div>
      )}

      {/* Add Activity */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (form.name.trim().length >= 2) addAct.mutate();
        }}
        className="panel-card p-5 space-y-3"
      >
        <h2 className="font-display text-lg font-semibold text-[#F4F0E8]">Add Activity</h2>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Panel Discussion" /></Field>
          <Field label="Room"><input className={inputCls} value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} /></Field>
          <Field label="Start"><input type="time" className={inputCls} value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} /></Field>
          <Field label="End"><input type="time" className={inputCls} value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} /></Field>
          <Field label="Attendance"><input type="number" className={inputCls} value={form.expected_attendance} onChange={(e) => setForm({ ...form, expected_attendance: Number(e.target.value) })} /></Field>
          <div className="flex items-end"><Button type="submit" className="w-full"><Plus className="h-4 w-4" />Add</Button></div>
        </div>
      </form>
    </div>
  );
};
