import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import axios from 'axios';
import { authApi, getErrorMessage } from '../../services/api';
import { useAppStore } from '../../store/useAppStore';
import { ensureDemoSession } from '../../hooks/useDemoSession';
import { EASE_OUT } from '../../motion';

const BOOT_ASCII = [
  '+--------------------------------------------+',
  '|  EVENTSHIELD / LOCAL DEMO WORKSPACE         |',
  '|                                             |',
  '|  [01] VERIFY SESSION ................... OK |',
  '|  [02] LOAD DEMO EVENT .................. OK |',
  '|  [03] INITIALISE SPATIAL MODEL ..........   |',
  '+--------------------------------------------+',
];

/**
 * Opens the workspace without a sign-in barrier.
 * - Keeps a valid existing account token.
 * - Otherwise creates a real demo session through the backend demo endpoint.
 * - Never redirects to /login.
 */
export const WorkspaceGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [phase, setPhase] = useState<'boot' | 'ready' | 'error'>('boot');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      setPhase('boot');
      setError(null);
      try {
        const token = useAppStore.getState().token;
        if (token) {
          try {
            await authApi.me();
            if (!cancelled) setPhase('ready');
            return;
          } catch (err) {
            const status = axios.isAxiosError(err) ? err.response?.status : undefined;
            if (status && status !== 401 && status !== 403) throw err;
            // Stale or invalid token: replace it with a fresh demo session below.
          }
        }
        await ensureDemoSession(true);
        if (!cancelled) setPhase('ready');
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Cannot reach the EVENTSHIELD API. Make sure the backend is running.'));
          setPhase('error');
        }
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (phase === 'ready') {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.35, ease: EASE_OUT }}
        className="min-h-screen"
      >
        {children}
      </motion.div>
    );
  }

  return (
    <div
      className="blueprint-grid flex min-h-screen flex-col items-center justify-center px-5 py-12 text-[#F4F0E8]"
      data-testid="workspace-boot"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-md">
        <pre className="select-none whitespace-pre font-mono text-[10px] leading-[1.6] text-[#A6A398] sm:text-[11px]">
          {BOOT_ASCII.join('\n')}
        </pre>
        {phase === 'error' ? (
          <div className="mt-6 border-l-2 border-[#B5544B] bg-[#B5544B]/10 px-3 py-2.5 text-xs text-[#e6a29b]" role="alert">
            <p>{error}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-[0.14em]">
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="border border-[#C8794D]/60 px-3 py-1.5 text-[#C8794D] hover:bg-[#C8794D]/15"
              >
                Retry
              </button>
              <Link to="/" className="text-[#A6A398] hover:text-[#F4F0E8]">
                Back to homepage
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-5">
            <div className="font-mono text-[9px] uppercase tracking-[0.24em] text-[#C8794D]">
              Opening demo workspace — no sign-in required
            </div>
            <div className="mt-3 h-[2px] w-full overflow-hidden bg-[#F4F0E8]/10">
              <motion.div
                className="h-full w-1/3 bg-[#C8794D]"
                animate={{ x: ['-100%', '300%'] }}
                transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
