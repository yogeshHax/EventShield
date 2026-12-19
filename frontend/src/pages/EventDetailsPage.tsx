import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, CheckCircle2, Flame, Layers, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { eventsApi, getErrorMessage, modelApi, venueApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import type { EventItem } from '../types';
import {
  Button,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
  inputCls,
} from '../components/common/ui';

export const EventDetailsPage: React.FC = () => {
  const { eventId } = useParams();
  const id = Number(eventId);
  const qc = useQueryClient();
  const { pushNotification, setActiveEventId } = useAppStore();

  React.useEffect(() => {
    if (Number.isFinite(id) && id > 0) setActiveEventId(id);
  }, [id, setActiveEventId]);

  const evQ = useQuery({ queryKey: ['event', id], queryFn: () => eventsApi.get(id) });
  const peopleQ = useQuery({ queryKey: ['participants', id], queryFn: () => venueApi.participants(id) });
  const actsQ = useQuery({ queryKey: ['activities', id], queryFn: () => modelApi.activities(id) });

  const [editOpen, setEditOpen] = useState(false);
  const [pName, setPName] = useState('');
  const [pEmail, setPEmail] = useState('');
  const [pRole, setPRole] = useState<'attendee' | 'mentor' | 'judge' | 'staff' | 'volunteer' | 'organiser' | 'speaker'>('attendee');
  const [pTeam, setPTeam] = useState('');
  const [pRoom, setPRoom] = useState('');

  const addPerson = useMutation({
    mutationFn: () =>
      venueApi.createParticipant(id, {
        name: pName,
        email: pEmail,
        role: pRole,
        team_name: pTeam,
        assigned_room: pRoom,
      }),
    onSuccess: () => {
      setPName(''); setPEmail(''); setPTeam(''); setPRoom('');
      qc.invalidateQueries({ queryKey: ['participants', id] });
      qc.invalidateQueries({ queryKey: ['events'] });
      pushNotification('Participant added', 'Roster updated.', 'success');
    },
    onError: (err) => pushNotification('Error', getErrorMessage(err), 'error'),
  });

  const toggleCheckin = useMutation({
    mutationFn: ({ pid, checked }: { pid: number; checked: boolean }) =>
      venueApi.updateParticipant(id, pid, { checked_in: checked }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['participants', id] }),
  });

  const delPerson = useMutation({
    mutationFn: (pid: number) => venueApi.deleteParticipant(id, pid),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['participants', id] }),
  });

  if (evQ.isLoading) return <LoadingState />;
  if (evQ.error || !evQ.data) return <ErrorState message={getErrorMessage(evQ.error)} />;
  const ev = evQ.data;
  const people = peopleQ.data || [];
  const roleCounts = people.reduce<Record<string, number>>((acc, p) => {
    acc[p.role] = (acc[p.role] || 0) + 1;
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <PageHeader
        badge={`${ev.category} · ${ev.status.toUpperCase()}`}
        title={ev.name}
        subtitle={ev.description}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" />Edit Event</Button>
            <Link to="/app/venue-studio"><Button variant="secondary"><Layers className="h-4 w-4" />Venue Studio</Button></Link>
            <Link to="/app/digital-twin"><Button variant="teal"><Box className="h-4 w-4" />3D Twin</Button></Link>
            <Link to="/app/simulations"><Button><Flame className="h-4 w-4" />Simulate</Button></Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel-card p-4">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Schedule Window</div>
          <div className="mt-1 font-display text-lg font-bold text-[#F4F0E8]">{ev.event_date}</div>
          <div className="text-xs text-[#A6A398]">{ev.start_time} – {ev.end_time}</div>
        </div>
        <div className="panel-card p-4">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Venue Capacity</div>
          <div className="mt-1 font-display text-lg font-bold text-[#F4F0E8]">{ev.venue_capacity} seats</div>
          <div className="text-xs text-[#A6A398]">{ev.venue_name} · {ev.rooms_count} rooms</div>
        </div>
        <div className="panel-card p-4">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Expected Attendance</div>
          <div className="mt-1 font-display text-lg font-bold text-[#F4F0E8]">{ev.expected_participants}</div>
          <div className="text-xs text-[#A6A398]">{people.length} roster entries</div>
        </div>
        <div className="panel-card p-4">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Resilience Score</div>
          <div className="mt-1 font-display text-lg font-bold text-[#718477]">
            {ev.resilience_score !== null ? `${ev.resilience_score.toFixed(1)} / 100` : '—'}
          </div>
          <div className="text-xs text-[#A6A398]">{ev.resource_count} resources · {ev.activity_count} activities</div>
        </div>
      </div>

      {/* Participants Management */}
      <div className="panel-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#C8794D]" />
            <h2 className="font-display text-lg font-semibold text-[#F4F0E8]">Participant &amp; Crew Roster</h2>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(roleCounts).map(([role, count]) => (
              <StatusBadge key={role} label={`${role}: ${count}`} tone="operational" dot={false} />
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pName.trim().length >= 2) addPerson.mutate();
          }}
          className="grid gap-2.5 sm:grid-cols-6"
        >
          <input className={inputCls} placeholder="Full name *" value={pName} onChange={(e) => setPName(e.target.value)} />
          <input className={inputCls} placeholder="Email" value={pEmail} onChange={(e) => setPEmail(e.target.value)} />
          <select className={inputCls} value={pRole} onChange={(e) => setPRole(e.target.value as typeof pRole)}>
            {['attendee', 'mentor', 'judge', 'staff', 'volunteer', 'organiser', 'speaker'].map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <input className={inputCls} placeholder="Team / Crew" value={pTeam} onChange={(e) => setPTeam(e.target.value)} />
          <input className={inputCls} placeholder="Assigned Room" value={pRoom} onChange={(e) => setPRoom(e.target.value)} />
          <Button type="submit" disabled={addPerson.isPending}>
            <Plus className="h-4 w-4" />
            Add
          </Button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.08] font-mono uppercase text-[#A6A398]">
              <tr>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Team</th>
                <th className="py-2 pr-3">Room</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {people.map((p) => (
                <tr key={p.id} className="hover:bg-[#171918]/60">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-[#F4F0E8]">{p.name}</div>
                    <div className="text-[11px] text-[#A6A398]">{p.email}</div>
                  </td>
                  <td className="py-2.5 pr-3"><StatusBadge label={p.role} tone="standby" dot={false} /></td>
                  <td className="py-2.5 pr-3 text-[#A6A398]">{p.team_name || '—'}</td>
                  <td className="py-2.5 pr-3 text-[#A6A398]">{p.assigned_room || '—'}</td>
                  <td className="py-2.5 pr-3">
                    <button
                      type="button"
                      onClick={() => toggleCheckin.mutate({ pid: p.id, checked: !p.checked_in })}
                      className="inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className={`h-4 w-4 ${p.checked_in ? 'text-[#718477]' : 'text-[#A6A398]/40'}`} />
                      <span className={p.checked_in ? 'text-[#718477]' : 'text-[#A6A398]'}>
                        {p.checked_in ? 'Checked in' : 'Pending'}
                      </span>
                    </button>
                  </td>
                  <td className="py-2.5 text-right">
                    <button type="button" onClick={() => delPerson.mutate(p.id)} className="text-[#A6A398] hover:text-[#B5544B]">
                      <Trash2 className="h-4 w-4 inline" />
                    </button>
                  </td>
                </tr>
              ))}
              {people.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[#A6A398]">No participants added yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Scheduled Sessions summary */}
      <div className="panel-card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#F4F0E8]">Activities ({actsQ.data?.length || 0})</h2>
          <Link to="/app/schedule" className="text-xs text-[#C8794D] hover:underline">Open Schedule Optimiser</Link>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {(actsQ.data || []).map((a) => (
            <div key={a.id} className="rounded-lg border border-white/[0.08] bg-[#171918] p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="font-medium text-[#F4F0E8]">{a.name}</span>
                <StatusBadge label={a.priority} tone={a.priority} dot={false} />
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#718477]">{a.start_time} – {a.end_time}</div>
              <div className="mt-0.5 text-[#A6A398]">{a.room} · {a.expected_attendance} pax</div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={editOpen} title="Edit Event" onClose={() => setEditOpen(false)}>
        {editOpen && <EditEventForm key={`${ev.id}-${ev.updated_at}`} event={ev} onClose={() => setEditOpen(false)} />}
      </Modal>
    </div>
  );
};

const EVENT_CATEGORIES = ['Hackathon', 'Technical Festival', 'Conference', 'Workshop', 'Summit', 'Concert', 'Exhibition', 'Sports'];
const EVENT_STATUSES: EventItem['status'][] = ['draft', 'planned', 'active', 'completed', 'archived'];

const EditEventForm: React.FC<{ event: EventItem; onClose: () => void }> = ({ event, onClose }) => {
  const qc = useQueryClient();
  const pushNotification = useAppStore((s) => s.pushNotification);
  const [form, setForm] = useState({
    name: event.name,
    category: event.category,
    status: event.status,
    description: event.description || '',
    event_date: event.event_date,
    end_date: event.end_date || '',
    start_time: event.start_time,
    end_time: event.end_time,
    expected_participants: String(event.expected_participants),
    venue_name: event.venue_name || '',
    venue_capacity: String(event.venue_capacity),
    rooms_count: String(event.rooms_count),
    organiser_name: event.organiser_name || '',
    organiser_email: event.organiser_email || '',
    organiser_phone: event.organiser_phone || '',
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((current) => ({ ...current, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) {
      setError('Event name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await eventsApi.update(event.id, {
        name: form.name.trim(),
        category: form.category,
        status: form.status,
        description: form.description,
        event_date: form.event_date,
        end_date: form.end_date || null,
        start_time: form.start_time,
        end_time: form.end_time,
        expected_participants: Number(form.expected_participants),
        venue_name: form.venue_name.trim(),
        venue_capacity: Number(form.venue_capacity),
        rooms_count: Number(form.rooms_count),
        organiser_name: form.organiser_name,
        organiser_email: form.organiser_email,
        organiser_phone: form.organiser_phone,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['event', event.id] }),
        qc.invalidateQueries({ queryKey: ['events'] }),
      ]);
      pushNotification('Event updated', `${form.name.trim()} saved.`, 'success');
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const categories = EVENT_CATEGORIES.includes(event.category) ? EVENT_CATEGORIES : [event.category, ...EVENT_CATEGORIES];

  return (
    <form onSubmit={submit} className="max-h-[72vh] space-y-3.5 overflow-y-auto pr-1">
      {error && (
        <div className="rounded-lg border border-[#B5544B]/40 bg-[#B5544B]/10 px-3 py-2 text-xs text-[#ff8680]">{error}</div>
      )}
      <Field label="Event Name">
        <input className={inputCls} value={form.name} onChange={set('name')} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category">
          <select className={inputCls} value={form.category} onChange={set('category')}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select className={inputCls} value={form.status} onChange={set('status')}>
            {EVENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Description">
        <textarea rows={2} className={inputCls} value={form.description} onChange={set('description')} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Start Date"><input type="date" className={inputCls} value={form.event_date} onChange={set('event_date')} /></Field>
        <Field label="End Date"><input type="date" className={inputCls} value={form.end_date} onChange={set('end_date')} /></Field>
        <Field label="Start Time"><input type="time" className={inputCls} value={form.start_time} onChange={set('start_time')} /></Field>
        <Field label="End Time"><input type="time" className={inputCls} value={form.end_time} onChange={set('end_time')} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Venue Name"><input className={inputCls} value={form.venue_name} onChange={set('venue_name')} /></Field>
        <Field label="Participants"><input type="number" min={1} className={inputCls} value={form.expected_participants} onChange={set('expected_participants')} /></Field>
        <Field label="Venue Capacity"><input type="number" min={1} className={inputCls} value={form.venue_capacity} onChange={set('venue_capacity')} /></Field>
        <Field label="Rooms"><input type="number" min={1} max={200} className={inputCls} value={form.rooms_count} onChange={set('rooms_count')} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Organiser Name"><input className={inputCls} value={form.organiser_name} onChange={set('organiser_name')} /></Field>
        <Field label="Organiser Email"><input type="email" className={inputCls} value={form.organiser_email} onChange={set('organiser_email')} /></Field>
        <Field label="Organiser Phone"><input className={inputCls} value={form.organiser_phone} onChange={set('organiser_phone')} /></Field>
      </div>
      <div className="flex justify-end gap-2 border-t border-[#F4F0E8]/10 pt-3">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</Button>
      </div>
    </form>
  );
};
