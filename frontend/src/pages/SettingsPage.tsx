import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Cpu, Sparkles } from 'lucide-react';
import { aiApi, api } from '../services/api';
import { PageHeader, StatusBadge } from '../components/common/ui';

export const SettingsPage: React.FC = () => {
  const healthQ = useQuery({ queryKey: ['health'], queryFn: () => api.get('/health').then((r) => r.data) });
  const aiQ = useQuery({ queryKey: ['ai-status'], queryFn: aiApi.status });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader badge="System Configuration" title="Settings &amp; Engine Status" subtitle="Inspect backend health, deterministic engine status, and optional Gemini AI configuration." />

      <div className="panel-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-lg font-semibold text-[#F4F0E8]">
            <Cpu className="h-5 w-5 text-[#718477]" />
            Deterministic Core API
          </div>
          <StatusBadge label={healthQ.data?.status === 'ok' ? 'online' : 'checking'} tone={healthQ.data?.status === 'ok' ? 'operational' : 'warning'} />
        </div>
        <div className="grid gap-2 sm:grid-cols-3 text-xs font-mono">
          <div className="rounded-lg bg-[#171918] p-3">
            <div className="text-[#A6A398]">Service</div>
            <div className="mt-1 text-[#F4F0E8]">{healthQ.data?.service || '—'}</div>
          </div>
          <div className="rounded-lg bg-[#171918] p-3">
            <div className="text-[#A6A398]">Version</div>
            <div className="mt-1 text-[#F4F0E8]">{healthQ.data?.version || '—'}</div>
          </div>
          <div className="rounded-lg bg-[#171918] p-3">
            <div className="text-[#A6A398]">Engine</div>
            <div className="mt-1 text-[#718477]">{healthQ.data?.engine || 'deterministic'}</div>
          </div>
        </div>
      </div>

      <div className="panel-card p-6 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-display text-lg font-semibold text-[#F4F0E8]">
            <Sparkles className="h-5 w-5 text-[#C8794D]" />
            Gemini AI Integration (Optional)
          </div>
          <StatusBadge
            label={aiQ.data?.ai_available ? 'active' : 'deterministic mode'}
            tone={aiQ.data?.ai_available ? 'operational' : 'warning'}
          />
        </div>
        <p className="text-xs text-[#A6A398]">{aiQ.data?.message || 'Checking AI availability…'}</p>
        <div className="rounded-lg bg-[#171918] p-3 text-xs font-mono text-[#F4F0E8]">
          Env Variable: <span className="text-[#C8794D]">EVENTSHIELD_GEMINI_API_KEY</span> · Model: <span className="text-[#718477]">{aiQ.data?.model || 'gemini-3.5-flash-lite'}</span>
        </div>
      </div>

      <div className="panel-card p-6 space-y-2 text-xs text-[#A6A398]">
        <div className="flex items-center gap-2 text-[#F4F0E8] font-semibold">
          <CheckCircle2 className="h-4 w-4 text-[#718477]" />
          Command-Centre Palette &amp; Responsible Use
        </div>
        <div className="flex flex-wrap gap-2 pt-1 font-mono text-[10px]">
          {['#171918', '#262b28', '#F4F0E8', '#C8794D', '#718477', '#A6A398', '#C9A45C', '#B5544B'].map((hex) => (
            <span key={hex} className="inline-flex items-center gap-1.5 rounded border border-white/[0.1] bg-[#171918] px-2 py-1 text-[#F4F0E8]">
              <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: hex }} />
              {hex}
            </span>
          ))}
        </div>
        <p className="pt-2">
          All resilience scores and simulation outcomes are deterministic planning aids, not certified safety guarantees.
        </p>
      </div>
    </div>
  );
};
