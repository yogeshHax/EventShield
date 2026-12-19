import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { eventsApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, EmptyState, LoadingState } from '../components/common/ui';
import type { EventItem } from '../types';

export function useActiveEvent() {
  const { activeEventId, setActiveEventId } = useAppStore();
  const query = useQuery({
    queryKey: ['events'],
    queryFn: eventsApi.list,
  });

  const events = React.useMemo(() => query.data ?? [], [query.data]);
  const activeEvent: EventItem | undefined =
    events.find((e) => e.id === activeEventId) || events[0];

  React.useEffect(() => {
    if (events.length > 0 && (!activeEventId || !events.some((e) => e.id === activeEventId))) {
      setActiveEventId(events[0].id);
    }
  }, [events, activeEventId, setActiveEventId]);

  return { ...query, events, activeEvent, activeEventId: activeEvent?.id ?? null };
}

export const EventGuard: React.FC<{ children: (event: EventItem) => React.ReactNode }> = ({ children }) => {
  const { activeEvent, isLoading } = useActiveEvent();
  if (isLoading) return <LoadingState label="Loading active event…" />;
  if (!activeEvent) {
    return (
      <EmptyState
        title="No events configured"
        description="Create your first event to model venues, resources, dependencies and failure simulations."
        action={
          <Link to="/app/events/new">
            <Button>Create Event</Button>
          </Link>
        }
      />
    );
  }
  return <>{children(activeEvent)}</>;
};
