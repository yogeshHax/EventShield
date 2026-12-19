import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Play, ShieldAlert } from 'lucide-react';
import { BrandLogo, Button } from '../components/common/ui';
import { authApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';

export const DemoAccessPage: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setAuth = useAppStore((s) => s.setAuth);
  const navigate = useNavigate();

  const enterDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authApi.demo();
      setAuth(res.access_token, res.user);
      navigate('/app/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not connect to EVENTSHIELD API'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="blueprint-grid min-h-screen bg-[#171918] px-4 py-12">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/">
            <BrandLogo />
          </Link>
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-[#A6A398] hover:text-[#F4F0E8]">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back home
          </Link>
        </div>

        <div className="panel-card p-8 shadow-panel">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#C9A45C]/40 bg-[#C9A45C]/10 px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-[#C9A45C]">
            <ShieldAlert className="h-3.5 w-3.5" />
            Fictional Demonstration Data
          </div>
          <h1 className="font-display text-3xl font-bold text-[#F4F0E8]">TECHFEST 2027 Live Demo</h1>
          <p className="mt-2 text-sm text-[#A6A398]">
            Explore a pre-seeded multi-floor campus event featuring 19 resources, 9 activities, 36 dependency links,
            12 fictional participants, 9 failure presets and a full 2-floor 3D Digital Twin.
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {[
              'Inspect 3D campus venue & infrastructure conduits',
              'Trigger Main Electricity Failure cascade',
              'Activate Backup Generator & verify recovery delta',
              'Run Automated Stress Test vulnerability sweep',
              'Compare Original vs Disrupted vs Revised schedule',
              'Export executive resilience PDF report',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2 rounded-lg border border-white/[0.08] bg-[#171918] p-3 text-xs text-[#F4F0E8]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#718477]" />
                {item}
              </div>
            ))}
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-[#B5544B]/40 bg-[#B5544B]/10 px-3 py-2 text-xs text-[#ff8680]">
              {error}
            </div>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" onClick={enterDemo} disabled={loading}>
              <Play className="h-4 w-4" />
              {loading ? 'Provisioning Demo Session…' : 'Launch TECHFEST 2027 Demo'}
            </Button>
            <Link to="/login">
              <Button variant="secondary" size="lg">Sign in with account</Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
