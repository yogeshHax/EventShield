import { authApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';

let bootstrapPromise: Promise<string> | null = null;

/**
 * Guarantee a real backend session for the local demo workspace.
 * - Uses the existing demo account endpoint. No fake auth and no client-side mock data.
 * - Existing accounts/tokens are kept when they work.
 * - `force` discards a stale token and requests a fresh demo session.
 */
export async function ensureDemoSession(force = false): Promise<string> {
  const state = useAppStore.getState();
  if (!force && state.token && state.user) return state.token;
  if (force) state.logout();
  if (!bootstrapPromise) {
    bootstrapPromise = authApi
      .demo()
      .then((res) => {
        useAppStore.getState().setAuth(res.access_token, res.user);
        return res.access_token;
      })
      .finally(() => {
        bootstrapPromise = null;
      });
  }
  return bootstrapPromise;
}
