import axios from 'axios';
import { useAppStore } from '../store/useAppStore';
import type {
  Activity,
  AIStatus,
  AnalyticsPayload,
  AuthResponse,
  Dependency,
  DependencyAnalysis,
  EventItem,
  Floor,
  GapsPayload,
  Participant,
  RecoveryPlan,
  ResilienceScore,
  Resource,
  Scenario,
  SchedulePayload,
  Simulation,
  SimulationSummary,
  StressTestResult,
  User,
  VenueLayout,
  VenueObject,
  VenueRoom,
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL.replace(/\/$/, '')}/api` : '/api';

export const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = useAppStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && useAppStore.getState().token) {
      useAppStore.getState().logout();
    }
    return Promise.reject(err);
  }
);

export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
    return err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

// Auth
export const authApi = {
  login: (email: string, password: string) => api.post<AuthResponse>('/auth/login', { email, password }).then((r) => r.data),
  register: (payload: { name: string; email: string; organisation: string; password: string }) =>
    api.post<AuthResponse>('/auth/register', payload).then((r) => r.data),
  demo: () => api.post<AuthResponse>('/auth/demo').then((r) => r.data),
  me: () => api.get<User>('/auth/me').then((r) => r.data),
  updateMe: (payload: { name?: string; organisation?: string; current_password?: string; new_password?: string }) =>
    api.patch<User>('/auth/me', payload).then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
};

// Events
export const eventsApi = {
  list: () => api.get<EventItem[]>('/events').then((r) => r.data),
  get: (id: number) => api.get<EventItem>(`/events/${id}`).then((r) => r.data),
  create: (payload: Partial<EventItem> & { starter_template?: boolean }) =>
    api.post<EventItem>('/events', payload).then((r) => r.data),
  update: (id: number, payload: Partial<EventItem>) => api.patch<EventItem>(`/events/${id}`, payload).then((r) => r.data),
  duplicate: (id: number) => api.post<EventItem>(`/events/${id}/duplicate`).then((r) => r.data),
  remove: (id: number) => api.delete(`/events/${id}`),
};

// Model (Resources, Activities, Dependencies, Analysis)
export const modelApi = {
  resources: (eventId: number) => api.get<Resource[]>(`/events/${eventId}/resources`).then((r) => r.data),
  createResource: (eventId: number, payload: Partial<Resource>) =>
    api.post<Resource>(`/events/${eventId}/resources`, payload).then((r) => r.data),
  updateResource: (eventId: number, id: number, payload: Partial<Resource>) =>
    api.patch<Resource>(`/events/${eventId}/resources/${id}`, payload).then((r) => r.data),
  deleteResource: (eventId: number, id: number) => api.delete(`/events/${eventId}/resources/${id}`),

  activities: (eventId: number) => api.get<Activity[]>(`/events/${eventId}/activities`).then((r) => r.data),
  createActivity: (eventId: number, payload: Partial<Activity>) =>
    api.post<Activity>(`/events/${eventId}/activities`, payload).then((r) => r.data),
  updateActivity: (eventId: number, id: number, payload: Partial<Activity>) =>
    api.patch<Activity>(`/events/${eventId}/activities/${id}`, payload).then((r) => r.data),
  deleteActivity: (eventId: number, id: number) => api.delete(`/events/${eventId}/activities/${id}`),

  dependencies: (eventId: number) => api.get<Dependency[]>(`/events/${eventId}/dependencies`).then((r) => r.data),
  createDependency: (eventId: number, payload: Omit<Dependency, 'id' | 'event_id' | 'source_name' | 'target_name'>) =>
    api.post<Dependency>(`/events/${eventId}/dependencies`, payload).then((r) => r.data),
  deleteDependency: (eventId: number, id: number) => api.delete(`/events/${eventId}/dependencies/${id}`),

  dependencyAnalysis: (eventId: number) =>
    api.get<DependencyAnalysis>(`/events/${eventId}/dependency-analysis`).then((r) => r.data),
  gaps: (eventId: number) => api.get<GapsPayload>(`/events/${eventId}/gaps`).then((r) => r.data),
  resilience: (eventId: number) => api.get<ResilienceScore>(`/events/${eventId}/resilience`).then((r) => r.data),
  schedule: (eventId: number) => api.get<SchedulePayload>(`/events/${eventId}/schedule`).then((r) => r.data),
};

// Venue & Participants
export const venueApi = {
  layout: (eventId: number) => api.get<VenueLayout>(`/events/${eventId}/venue`).then((r) => r.data),
  createFloor: (eventId: number, payload: Partial<Floor>) =>
    api.post<Floor>(`/events/${eventId}/floors`, payload).then((r) => r.data),
  updateFloor: (eventId: number, id: number, payload: Partial<Floor>) =>
    api.patch<Floor>(`/events/${eventId}/floors/${id}`, payload).then((r) => r.data),
  deleteFloor: (eventId: number, id: number) => api.delete(`/events/${eventId}/floors/${id}`),
  uploadFloorPlan: (eventId: number, floorId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<Floor>(`/events/${eventId}/floors/${floorId}/floor-plan`, fd).then((r) => r.data);
  },
  floorPlanUrl: (eventId: number, floorId: number) => `${API_BASE}/events/${eventId}/floors/${floorId}/floor-plan`,

  createRoom: (eventId: number, payload: Partial<VenueRoom>) =>
    api.post<VenueRoom>(`/events/${eventId}/venue-rooms`, payload).then((r) => r.data),
  updateRoom: (eventId: number, id: number, payload: Partial<VenueRoom>) =>
    api.patch<VenueRoom>(`/events/${eventId}/venue-rooms/${id}`, payload).then((r) => r.data),
  deleteRoom: (eventId: number, id: number) => api.delete(`/events/${eventId}/venue-rooms/${id}`),

  createObject: (eventId: number, payload: Partial<VenueObject>) =>
    api.post<VenueObject>(`/events/${eventId}/venue-objects`, payload).then((r) => r.data),
  updateObject: (eventId: number, id: number, payload: Partial<VenueObject>) =>
    api.patch<VenueObject>(`/events/${eventId}/venue-objects/${id}`, payload).then((r) => r.data),
  deleteObject: (eventId: number, id: number) => api.delete(`/events/${eventId}/venue-objects/${id}`),

  participants: (eventId: number) => api.get<Participant[]>(`/events/${eventId}/participants`).then((r) => r.data),
  createParticipant: (eventId: number, payload: Partial<Participant>) =>
    api.post<Participant>(`/events/${eventId}/participants`, payload).then((r) => r.data),
  updateParticipant: (eventId: number, id: number, payload: Partial<Participant>) =>
    api.patch<Participant>(`/events/${eventId}/participants/${id}`, payload).then((r) => r.data),
  deleteParticipant: (eventId: number, id: number) => api.delete(`/events/${eventId}/participants/${id}`),
};

// Simulations, Scenarios, Stress Test & Recovery Plans
export const simApi = {
  scenarios: (eventId: number) => api.get<Scenario[]>(`/events/${eventId}/scenarios`).then((r) => r.data),
  createScenario: (eventId: number, payload: Partial<Scenario>) =>
    api.post<Scenario>(`/events/${eventId}/scenarios`, payload).then((r) => r.data),
  deleteScenario: (eventId: number, id: number) => api.delete(`/events/${eventId}/scenarios/${id}`),

  list: (eventId: number) => api.get<SimulationSummary[]>(`/events/${eventId}/simulations`).then((r) => r.data),
  get: (eventId: number, simId: number) => api.get<Simulation>(`/events/${eventId}/simulations/${simId}`).then((r) => r.data),
  run: (
    eventId: number,
    payload: {
      scenario_name: string;
      target_resource_ids: number[];
      severity: number;
      start_time?: string;
      duration_minutes: number;
      activated_backup_ids: number[];
    }
  ) => api.post<Simulation>(`/events/${eventId}/simulations`, payload).then((r) => r.data),
  recover: (eventId: number, simId: number, activated_backup_ids: number[]) =>
    api.post<Simulation>(`/events/${eventId}/simulations/${simId}/recover`, { activated_backup_ids }).then((r) => r.data),
  compare: (eventId: number, simulation_ids: number[]) =>
    api.post<{ rows: Array<Record<string, unknown>>; lowest_impact_simulation_id: number | null; method: string }>(
      `/events/${eventId}/simulations/compare`,
      { simulation_ids }
    ).then((r) => r.data),
  remove: (eventId: number, simId: number) => api.delete(`/events/${eventId}/simulations/${simId}`),

  stressTest: (
    eventId: number,
    payload: {
      include_pairwise: boolean;
      include_backup_failure: boolean;
      max_pairs: number;
      severity: number;
      duration_minutes: number;
      persist_worst_n?: number;
    }
  ) => api.post<StressTestResult>(`/events/${eventId}/stress-test`, payload).then((r) => r.data),

  recoveryPlans: (eventId: number) => api.get<RecoveryPlan[]>(`/events/${eventId}/recovery-plans`).then((r) => r.data),
  createRecoveryPlan: (
    eventId: number,
    payload: { simulation_id?: number; name: string; activated_backup_ids: number[]; notes?: string }
  ) => api.post<RecoveryPlan>(`/events/${eventId}/recovery-plans`, payload).then((r) => r.data),
  applyRecoveryPlan: (eventId: number, planId: number) =>
    api.post<RecoveryPlan>(`/events/${eventId}/recovery-plans/${planId}/apply`).then((r) => r.data),
  restoreRecoveryPlan: (eventId: number, planId: number) =>
    api.post<RecoveryPlan>(`/events/${eventId}/recovery-plans/${planId}/restore`).then((r) => r.data),
};

// Analytics & Reports
export const analyticsApi = {
  get: (eventId: number) => api.get<AnalyticsPayload>(`/events/${eventId}/analytics`).then((r) => r.data),
  report: (eventId: number) => api.get<Record<string, unknown>>(`/events/${eventId}/report`).then((r) => r.data),
};

// AI (Optional Gemini)
export const aiApi = {
  status: () => api.get<AIStatus>('/ai/status').then((r) => r.data),
  parseEvent: (prompt: string) =>
    api.post<{ ai_available: boolean; mode: string; message?: string; draft: Record<string, unknown> | null }>('/ai/parse-event', {
      prompt,
    }).then((r) => r.data),
  explainSimulation: (eventId: number, simId: number) =>
    api.post<{ ai_available: boolean; mode: string; message?: string; explanation: string | null; deterministic_summary: string }>(
      `/events/${eventId}/ai/explain-simulation/${simId}`
    ).then((r) => r.data),
  suggestScenarios: (eventId: number) =>
    api.post<{ ai_available: boolean; mode: string; message?: string; scenarios: Array<Record<string, unknown>> }>(
      `/events/${eventId}/ai/suggest-scenarios`
    ).then((r) => r.data),
  executiveSummary: (eventId: number) =>
    api.post<{ ai_available: boolean; mode: string; message?: string; executive_summary: string | null }>(
      `/events/${eventId}/ai/executive-summary`
    ).then((r) => r.data),
};
