import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, PlusCircle, Search, Trash2 } from 'lucide-react';
import { useActiveEvent } from '../hooks/useActiveEvent';
import { eventsApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, EmptyState, LoadingState, PageHeader, StatusBadge, inputCls } from '../components/common/ui';
import { formatDate } from '../utils/format';

export const EventsPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const { events, isLoading, activeEventId } = useActiveEvent();
  const { setActiveEventId, pushNotification } = useAppStore();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const dupMut = useMutation({
    mutationFn: eventsApi.duplicate,
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['events'] });
      setActiveEventId(created.id);
      pushNotification('Event duplicated', `Created "${created.name}".`, 'success');
    },
    onError: (err) => pushNotification('Duplicate failed', getErrorMessage(err), 'error'),
  });

  const delMut = useMutation({
    mutationFn: eventsApi.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['events'] });
      pushNotification('Event deleted', 'Event and associated models removed.', 'info');
    },
    onError: (err) => pushNotification('Delete failed', getErrorMessage(err), 'error'),
  });

  const filtered = events.filter(
    (e) =>
      e.name.toLowerCase().includes(search.toLowerCase()) ||
      e.category.toLowerCase().includes(search.toLowerCase()) ||
      e.venue_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Portfolio"
        title="My Events"
        subtitle="Manage active events, duplicate templates, or open a digital twin command view."
        actions={
          <Link to="/app/events/new">
            <Button>
              <PlusCircle className="h-4 w-4" />
              Create Event
            </Button>
          </Link>
        }
      />

      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A6A398]" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search events by name, category or venue…"
          className={`${inputCls} pl-9`}
        />
      </div>

      {isLoading ? (
        <LoadingState />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching events"
          description="Create a new event with a starter infrastructure template or adjust your search."
          action={<Link to="/app/events/new"><Button>Create Event</Button></Link>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((ev) => (
            <div
              key={ev.id}
              className={`panel-card panel-interactive flex flex-col justify-between p-5 ${
                ev.id === activeEventId ? 'border-[#C8794D]/55' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] uppercase tracking-widest text-[#718477]">{ev.category}</div>
                    <h3 className="mt-0.5 truncate font-display text-lg font-bold text-[#F4F0E8]">{ev.name}</h3>
                  </div>
                  <StatusBadge label={ev.status} tone={ev.status === 'active' ? 'operational' : ev.status === 'draft' ? 'standby' : 'operational'} />
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-[#A6A398]">{ev.description || 'No description provided.'}</p>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-white/[0.08] bg-[#171918] p-2.5 text-center font-mono text-[11px]">
                  <div>
                    <div className="text-[#F4F0E8] font-semibold">{ev.expected_participants}</div>
                    <div className="text-[10px] text-[#A6A398]">Guests</div>
                  </div>
                  <div>
                    <div className="text-[#F4F0E8] font-semibold">{ev.resource_count}</div>
                    <div className="text-[10px] text-[#A6A398]">Resources</div>
                  </div>
                  <div>
                    <div className="text-[#718477] font-semibold">
                      {ev.resilience_score !== null ? ev.resilience_score.toFixed(0) : '—'}
                    </div>
                    <div className="text-[10px] text-[#A6A398]">Score</div>
                  </div>
                </div>
                <div className="mt-3 text-xs text-[#A6A398]">
                  {formatDate(ev.event_date)} · {ev.start_time}–{ev.end_time} · {ev.venue_name || 'TBD'}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                <Button
                  size="sm"
                  onClick={() => {
                    setActiveEventId(ev.id);
                    navigate(`/app/events/${ev.id}`);
                  }}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Manage
                </Button>
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => dupMut.mutate(ev.id)} title="Duplicate">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      if (window.confirm(`Delete "${ev.name}" and all its venue/simulation data?`)) {
                        delMut.mutate(ev.id);
                      }
                    }}
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
