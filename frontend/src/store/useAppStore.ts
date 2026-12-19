import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Simulation, User } from '../types';

interface AppState {
  token: string | null;
  user: User | null;
  activeEventId: number | null;
  activeSimulation: Simulation | null;
  /** Ephemeral overlay flag for the homepage-to-workspace transition. */
  entering: boolean;
  notifications: Array<{ id: string; title: string; message: string; level: 'info' | 'warning' | 'error' | 'success' }>;
  setAuth: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: () => void;
  setActiveEventId: (id: number | null) => void;
  setEntering: (entering: boolean) => void;
  setActiveSimulation: (sim: Simulation | null) => void;
  pushNotification: (title: string, message: string, level?: 'info' | 'warning' | 'error' | 'success') => void;
  dismissNotification: (id: string) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      activeEventId: null,
      activeSimulation: null,
      entering: false,
      notifications: [],
      setAuth: (token, user) => set({ token, user }),
      setUser: (user) => set({ user }),
      logout: () => set({ token: null, user: null, activeEventId: null, activeSimulation: null }),
      setActiveEventId: (activeEventId) => set({ activeEventId, activeSimulation: null }),
      setEntering: (entering) => set({ entering }),
      setActiveSimulation: (activeSimulation) => set({ activeSimulation }),
      pushNotification: (title, message, level = 'info') =>
        set((s) => ({
          notifications: [
            { id: `${Date.now()}-${Math.random()}`, title, message, level },
            ...s.notifications.slice(0, 4),
          ],
        })),
      dismissNotification: (id) =>
        set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
    }),
    {
      name: 'eventshield-session',
      partialize: (s) => ({ token: s.token, user: s.user, activeEventId: s.activeEventId }),
    }
  )
);
