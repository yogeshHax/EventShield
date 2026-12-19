import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { eventsApi, modelApi, venueApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { ensureDemoSession } from './useDemoSession';
import type { Activity, Dependency, EventItem, Resource, VenueLayout } from '../types';

export interface LandingSnapshot {
  event: EventItem;
  events: EventItem[];
  venue: VenueLayout;
  resources: Resource[];
  activities: Activity[];
  dependencies: Dependency[];
}

async function loadSnapshot(): Promise<LandingSnapshot> {
  const preferredId = useAppStore.getState().activeEventId;
  const events = await eventsApi.list();
  const event =
    events.find((e) => e.id === preferredId) ||
    events.find((e) => e.name === 'TECHFEST 2027') ||
    events[0];
  if (!event) throw new Error('No demo event is available on this backend.');
  const [venue, resources, activities, dependencies] = await Promise.all([
    venueApi.layout(event.id),
    modelApi.resources(event.id),
    modelApi.activities(event.id),
    modelApi.dependencies(event.id),
  ]);
  return { event, events, venue, resources, activities, dependencies };
}

/**
 * Loads the real persisted demo workspace data for the homepage illustration.
 * No static mock venue: every room, resource and activity comes from the API.
 */
export function useLandingSnapshot() {
  const query = useQuery({
    queryKey: ['landing-snapshot'],
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      await ensureDemoSession();
      try {
        return await loadSnapshot();
      } catch (err) {
        if (axios.isAxiosError(err) && err.response?.status === 401) {
          await ensureDemoSession(true);
          return await loadSnapshot();
        }
        throw err;
      }
    },
  });
  return {
    snapshot: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
