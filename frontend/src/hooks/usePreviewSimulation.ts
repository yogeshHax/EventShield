import { useCallback, useState } from 'react';
import axios from 'axios';
import { getErrorMessage, simApi } from '../services/api';
import { ensureDemoSession } from './useDemoSession';
import type { Resource, Simulation } from '../types';

interface PreviewPayload {
  scenario_name: string;
  target_resource_ids: number[];
  severity: number;
  duration_minutes: number;
  activated_backup_ids: number[];
}

/**
 * Runs a real deterministic simulation through the backend for the homepage demonstration.
 * The created history row is deleted right after the result is read, so homepage visits do not
 * pollute the event's simulation log. The displayed numbers come from the actual engine response.
 */
export async function runPreviewSimulation(eventId: number, payload: PreviewPayload): Promise<Simulation> {
  const attempt = async () => {
    await ensureDemoSession();
    return simApi.run(eventId, payload);
  };
  let simulation: Simulation;
  try {
    simulation = await attempt();
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 401) {
      await ensureDemoSession(true);
      simulation = await simApi.run(eventId, payload);
    } else {
      throw err;
    }
  }
  // Remove only the preview record; the result is already captured in memory.
  simApi.remove(eventId, simulation.id).catch(() => {});
  return simulation;
}

/** State container for one interactive homepage failure demonstration. */
export function usePreviewSimulation(eventId: number | null) {
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (
      resource: Resource,
      options?: { scenarioName?: string; backupIds?: number[]; eventIdOverride?: number }
    ) => {
      const eid = options?.eventIdOverride ?? eventId;
      if (!eid || running) return;
      setRunning(true);
      setError(null);
      setTargetId(resource.id);
      try {
        const sim = await runPreviewSimulation(eid, {
          scenario_name: options?.scenarioName ?? `Homepage preview — ${resource.name}`,
          target_resource_ids: [resource.id],
          severity: 1.0,
          duration_minutes: 90,
          activated_backup_ids: options?.backupIds ?? [],
        });
        setSimulation(sim);
      } catch (err) {
        setError(getErrorMessage(err, 'The simulation could not run. Check the backend connection.'));
      } finally {
        setRunning(false);
      }
    },
    [eventId, running]
  );

  const reset = useCallback(() => {
    setSimulation(null);
    setTargetId(null);
    setError(null);
  }, []);

  return { simulation, targetId, running, error, run, reset };
}
