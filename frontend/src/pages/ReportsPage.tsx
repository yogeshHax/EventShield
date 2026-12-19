import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileText, Sparkles } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { EventGuard } from '../hooks/useActiveEvent';
import { aiApi, analyticsApi, getErrorMessage } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/common/ui';

export const ReportsPage: React.FC = () => (
  <EventGuard>{(event) => <ReportsInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const ReportsInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const push = useAppStore((s) => s.pushNotification);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const repQ = useQuery({ queryKey: ['report', eventId], queryFn: () => analyticsApi.report(eventId) });

  if (repQ.isLoading) return <LoadingState label="Preparing executive report…" />;
  if (repQ.error || !repQ.data) return <ErrorState message={getErrorMessage(repQ.error)} />;

  const rep = repQ.data as Record<string, any>;

  const generateAiBrief = async () => {
    setAiLoading(true);
    try {
      const res = await aiApi.executiveSummary(eventId);
      setAiSummary(res.executive_summary || res.message || 'AI summary unavailable (deterministic mode).');
    } finally {
      setAiLoading(false);
    }
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFillColor(21, 25, 27);
    doc.rect(0, 0, 210, 32, 'F');
    doc.setTextColor(240, 237, 229);
    doc.setFontSize(18);
    doc.text('EVENTSHIELD — Resilience Report', 14, 15);
    doc.setFontSize(10);
    doc.setTextColor(242, 106, 56);
    doc.text(`${rep.event.name}  |  Generated ${new Date(rep.generated_at).toLocaleString()}`, 14, 24);

    doc.setTextColor(20, 20, 20);
    doc.setFontSize(12);
    doc.text('1. Event & Resilience Summary', 14, 42);
    autoTable(doc, {
      startY: 46,
      head: [['Field', 'Value']],
      body: [
        ['Event', `${rep.event.name} (${rep.event.category})`],
        ['Date / Window', `${rep.event.event_date}  ${rep.event.start_time}-${rep.event.end_time}`],
        ['Venue', `${rep.event.venue_name} (cap ${rep.event.venue_capacity}, ${rep.venue?.floors || 0} floors)`],
        ['Participants', String(rep.event.expected_participants)],
        ['Resilience Score', `${rep.resilience.overall} / 100 (${rep.resilience.label}) — illustrative metric`],
        ['Shortage Items', String(rep.gaps.totals.items_with_shortage)],
        ['Single Points of Failure', String(rep.dependency.single_points_of_failure.length)],
      ],
      headStyles: { fillColor: [32, 38, 41] },
    });

    if (aiSummary) {
      const y = (doc as any).lastAutoTable.finalY + 10;
      doc.setFontSize(12);
      doc.text('Executive Briefing', 14, y);
      doc.setFontSize(9);
      const lines = doc.splitTextToSize(aiSummary, 180);
      doc.text(lines, 14, y + 6);
    }

    if (rep.gaps.shortage_items?.length > 0) {
      autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + (aiSummary ? 34 : 12),
        head: [['Resource Shortage', 'Available', 'Required', 'Gap', 'Unit']],
        body: rep.gaps.shortage_items.map((i: any) => [i.name, i.available, i.required, i.shortage, i.unit]),
        headStyles: { fillColor: [242, 106, 56] },
      });
    }

    if (rep.dependency.single_points_of_failure?.length > 0) {
      autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 10,
        head: [['SPOF Resource', 'Category', 'Exposure %', 'Reason']],
        body: rep.dependency.single_points_of_failure.map((s: any) => [s.name, s.category, `${s.exposure_percent}%`, s.reason]),
        headStyles: { fillColor: [217, 75, 69] },
      });
    }

    if (rep.simulations?.length > 0) {
      autoTable(doc, {
        startY: (doc as any).lastAutoTable.finalY + 10,
        head: [['Simulation Scenario', 'Severity', 'Duration', 'Impact', 'RS After']],
        body: rep.simulations.slice(0, 8).map((s: any) => [
          s.scenario_name, `${Math.round(s.severity * 100)}%`, `${s.duration_minutes}m`, s.impact_score, s.resilience_after,
        ]),
        headStyles: { fillColor: [95, 153, 144] },
      });
    }

    const pageH = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text(doc.splitTextToSize(rep.disclaimer, 180), 14, pageH - 14);

    doc.save(`${eventName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-resilience-report.pdf`);
    push('PDF exported', 'Report downloaded from browser.', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Executive Export · jsPDF"
        title={`Resilience Report — ${eventName}`}
        subtitle="Preview live backend report telemetry, optionally generate a Gemini briefing, and export a formatted PDF directly in your browser."
        actions={
          <>
            <Button variant="teal" onClick={generateAiBrief} disabled={aiLoading}>
              <Sparkles className="h-4 w-4" />
              {aiLoading ? 'Drafting…' : 'AI Briefing'}
            </Button>
            <Button onClick={exportPdf}>
              <Download className="h-4 w-4" />
              Download PDF Report
            </Button>
          </>
        }
      />

      {aiSummary && (
        <div className="panel-card border-[#C8794D]/40 bg-[#C8794D]/10 p-5 text-sm text-[#F4F0E8]">
          <div className="mb-1 font-mono text-[10px] uppercase tracking-widest text-[#C8794D]">Executive Briefing Status</div>
          {aiSummary}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="panel-card p-5">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Overall Score</div>
          <div className="mt-2 font-display text-4xl font-bold text-[#718477]">{rep.resilience.overall}</div>
          <div className="mt-1"><StatusBadge label={rep.resilience.label} tone="operational" /></div>
        </div>
        <div className="panel-card p-5">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Venue Digital Twin</div>
          <div className="mt-2 font-display text-2xl font-bold text-[#F4F0E8]">{rep.venue?.floors || 0} Floors · {rep.venue?.rooms?.length || 0} Rooms</div>
          <div className="mt-1 text-xs text-[#A6A398]">{rep.venue?.objects_count || 0} placed objects</div>
        </div>
        <div className="panel-card p-5">
          <div className="font-mono text-[10px] uppercase text-[#A6A398]">Critical Exposure</div>
          <div className="mt-2 font-display text-2xl font-bold text-[#B5544B]">{rep.dependency.single_points_of_failure.length} SPOFs</div>
          <div className="mt-1 text-xs text-[#A6A398]">{rep.gaps.totals.items_with_shortage} resource shortage items</div>
        </div>
      </div>

      <div className="panel-card p-5 text-xs text-[#A6A398] flex items-start gap-3">
        <FileText className="h-5 w-5 shrink-0 text-[#718477]" />
        <p>{rep.disclaimer}</p>
      </div>
    </div>
  );
};
