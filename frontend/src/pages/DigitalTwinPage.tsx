import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { inspectorVariants, EASE_OUT } from '../motion';
import {
  AlertTriangle,
  Box,
  Cable,
  ChevronRight,
  Flame,
  Layers,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  ShieldCheck,
  Sun,
  Tag,
  Users,
  Wrench,
} from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { modelApi, simApi, venueApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { DigitalTwinScene, type CameraPreset } from '../three/DigitalTwinScene';
import { CircularTypography } from '../components/common/CircularTypography';
import { RiskIndicator, StatusBadge } from '../components/common/ui';
import { formatDate } from '../utils/format';
import type { EventItem } from '../types';

const INFRA_LAYERS = [
  { key: 'electricity', label: 'Electricity', color: '#C8794D' },
  { key: 'internet', label: 'Internet', color: '#718477' },
  { key: 'water', label: 'Water', color: '#6f9aa3' },
  { key: 'food', label: 'Food Stations', color: '#C9A45C' },
  { key: 'equipment', label: 'AV & Equipment', color: '#A6A398' },
  { key: 'emergency', label: 'Emergency', color: '#B5544B' },
];

const TIMELINE_STEPS = ['Nominal', 'Failure', 'Cascade', 'Backup', 'Recovery'];

const CAMERA_PRESETS: Array<{ key: CameraPreset; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'stage', label: 'Stage' },
  { key: 'utilities', label: 'Utilities' },
  { key: 'upper', label: 'Upper' },
  { key: 'top', label: 'Plan' },
];

export const DigitalTwinPage: React.FC = () => (
  <EventGuard>{(event) => <DigitalTwinInner event={event} />}</EventGuard>
);

const DigitalTwinInner: React.FC<{ event: EventItem }> = ({ event }) => {
  const eventId = event.id;
  const { activeSimulation, setActiveSimulation, pushNotification } = useAppStore();
  const [floorMode, setFloorMode] = useState<number | 'all'>('all');
  const [showConduits, setShowConduits] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showCrowd, setShowCrowd] = useState(true);
  const [nightMode, setNightMode] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [hiddenCategories, setHiddenCategories] = useState<string[]>([]);
  const [resetSignal, setResetSignal] = useState(0);
  const [selected, setSelected] = useState<{ kind: 'room' | 'object'; id: number } | null>(null);

  const venueQ = useQuery({ queryKey: ['venue', eventId], queryFn: () => venueApi.layout(eventId) });
  const resQ = useQuery({ queryKey: ['resources', eventId], queryFn: () => modelApi.resources(eventId) });
  const actQ = useQuery({ queryKey: ['activities', eventId], queryFn: () => modelApi.activities(eventId) });
  const pplQ = useQuery({ queryKey: ['participants', eventId], queryFn: () => venueApi.participants(eventId) });
  const depQ = useQuery({ queryKey: ['dependencies', eventId], queryFn: () => modelApi.dependencies(eventId) });
  const gapsQ = useQuery({ queryKey: ['gaps', eventId], queryFn: () => modelApi.gaps(eventId) });

  const quickFailMut = useMutation({
    mutationFn: (payload: { name: string; targetIds: number[]; backups?: number[] }) =>
      simApi.run(eventId, {
        scenario_name: payload.name,
        target_resource_ids: payload.targetIds,
        severity: 1.0,
        duration_minutes: 120,
        activated_backup_ids: payload.backups || [],
      }),
    onSuccess: (sim) => {
      setActiveSimulation(sim);
      pushNotification('Simulation applied to 3D venue', sim.results.summary, sim.results.overall_state === 'recovery' ? 'success' : 'warning');
    },
    onError: () => pushNotification('Simulation failed', 'Could not run the failure scenario.', 'error'),
  });

  const layout = venueQ.data;
  const resources = resQ.data || [];
  const activities = actQ.data || [];
  const participants = pplQ.data || [];
  const dependencies = depQ.data || [];

  if (venueQ.isLoading || resQ.isLoading || depQ.isLoading || !layout) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, ease: EASE_OUT }}
        className="flex h-full items-center justify-center bg-[#171918]"
        role="status"
      >
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#718477]/25 border-t-[#C8794D]" />
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.24em] text-[#A6A398]">
            Initialising 3D venue model
          </p>
        </div>
      </motion.div>
    );
  }

  const powerRes = resources.find((r) => r.category === 'electricity' && !r.is_backup);
  const genRes = resources.find((r) => r.category === 'electricity' && r.is_backup);
  const netRes = resources.find((r) => r.category === 'internet' && !r.is_backup);
  const waterRes = resources.find((r) => r.category === 'water' && !r.is_backup);

  const selectedRoom = selected?.kind === 'room' ? layout.rooms.find((r) => r.id === selected.id) : null;
  const selectedObj = selected?.kind === 'object' ? layout.objects.find((o) => o.id === selected.id) : null;
  const linkedResource = resources.find((r) => r.id === (selectedRoom?.resource_id ?? selectedObj?.resource_id));
  const simResState =
    activeSimulation && linkedResource
      ? activeSimulation.results.resource_states.find((s) => s.id === linkedResource.id)
      : null;
  const simRoomState =
    activeSimulation && selectedRoom
      ? activeSimulation.results.affected_rooms?.find((r) => r.room === selectedRoom.name)
      : null;
  const connectedDeps = linkedResource
    ? dependencies.filter(
        (d) =>
          (d.source_type === 'resource' && d.source_id === linkedResource.id) ||
          (d.target_type === 'resource' && d.target_id === linkedResource.id)
      )
    : [];

  const timelineStage = !activeSimulation
    ? 0
    : activeSimulation.results.overall_state === 'recovery'
    ? 4
    : activeSimulation.activated_backup_ids.length > 0
    ? 3
    : activeSimulation.results.affected_counts.activities > 0
    ? 2
    : 1;

  const toggleLayer = (key: string) =>
    setHiddenCategories((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const waterPct =
    waterRes && waterRes.required_quantity > 0
      ? Math.round((waterRes.available_quantity / waterRes.required_quantity) * 100)
      : 0;
  const shortages = gapsQ.data?.totals.items_with_shortage ?? 0;
  const backups = resources.filter((r) => r.is_backup).length;
  const liveRooms = layout.rooms.filter((r) => r.room_type !== 'corridor');

  return (
    <div className="flex h-[calc(100vh-4rem)] min-h-[560px] bg-[#171918]">
      {/* LEFT — warm cream operational workspace */}
      <aside className="cream-grain hidden w-[300px] shrink-0 flex-col overflow-y-auto border-r border-[#171918]/15 p-5 text-[#171918] lg:flex xl:w-[320px]">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-[#171918]/50">Active Event</span>
          <StatusBadge label={event.status} tone={event.status === 'active' ? 'operational' : 'standby'} />
        </div>
        <h1 className="mt-2 font-display text-[30px] leading-[1.02] text-[#171918]">{event.name}</h1>
        <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#171918]/55">
          {event.category} · {formatDate(event.event_date)}
        </p>

        {/* Operational readout */}
        <div className="mt-5 grid grid-cols-2 border border-[#171918]/15 bg-[#F1EEE6]/60">
          {[
            { label: 'Participants', value: event.expected_participants.toLocaleString() },
            { label: 'Venue', value: event.venue_name || 'TBD' },
            { label: 'Rooms', value: liveRooms.length },
            { label: 'Floors', value: layout.floors.length },
            { label: 'Resources', value: resources.length },
            { label: 'Backups', value: backups },
            { label: 'Activities', value: activities.length },
            { label: 'Shortages', value: shortages, alert: shortages > 0 },
          ].map((s, i) => (
            <div key={s.label} className={`px-3 py-2.5 ${i % 2 === 0 ? 'border-r border-[#171918]/10' : ''} ${i < 6 ? 'border-b border-[#171918]/10' : ''}`}>
              <div className="font-mono text-[8px] uppercase tracking-[0.18em] text-[#171918]/45">{s.label}</div>
              <div className={`mt-1 truncate font-display text-[20px] leading-none tabular-nums ${s.alert ? 'text-[#B5544B]' : 'text-[#171918]'}`}>
                {s.value}
              </div>
            </div>
          ))}
        </div>

        {activeSimulation && (
          <div className="mt-4 border border-[#C8794D]/60 bg-[#C8794D]/10 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[8px] uppercase tracking-[0.2em] text-[#8a4f2c]">Live Scenario</span>
              <StatusBadge label={activeSimulation.results.overall_state} tone={activeSimulation.results.overall_state} />
            </div>
            <div className="mt-1 truncate text-[12px] font-semibold text-[#171918]">{activeSimulation.scenario_name}</div>
            <div className="mt-2 flex gap-4 font-mono text-[10px] text-[#171918]/70">
              <span>Impact <b className="text-[#171918]">{activeSimulation.impact_score.toFixed(0)}</b></span>
              <span>Resilience <b className="text-[#171918]">{activeSimulation.resilience_after.toFixed(0)}</b></span>
            </div>
          </div>
        )}

        {/* Floors */}
        <div className="mt-5">
          <div className="mb-2 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.22em] text-[#171918]/50">
            <Layers className="h-3.5 w-3.5 text-[#C8794D]" /> Building Levels
          </div>
          <div className="space-y-1">
            {[{ id: 'all' as const, label: 'All Floors (Exploded)' }, ...layout.floors.map((f) => ({ id: f.id, label: `L${f.level} · ${f.name}` }))].map((f) => (
              <button
                key={String(f.id)}
                type="button"
                onClick={() => setFloorMode(f.id as number | 'all')}
                className={`flex w-full items-center justify-between border px-2.5 py-1.5 text-left text-[11.5px] transition-colors ${
                  floorMode === f.id
                    ? 'border-[#171918] bg-[#171918] text-[#F1EEE6]'
                    : 'border-[#171918]/12 text-[#171918]/70 hover:border-[#171918]/30 hover:text-[#171918]'
                }`}
              >
                {f.label}
                {floorMode === f.id && <span className="h-1.5 w-1.5 bg-[#C8794D]" />}
              </button>
            ))}
          </div>
        </div>

        {/* Layers */}
        <div className="mt-5">
          <div className="mb-2 font-mono text-[9px] uppercase tracking-[0.22em] text-[#171918]/50">Infrastructure Layers</div>
          <div className="grid grid-cols-2 gap-1">
            {INFRA_LAYERS.map((layer) => {
              const visible = !hiddenCategories.includes(layer.key);
              return (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => toggleLayer(layer.key)}
                  className={`flex items-center justify-between border px-2 py-1.5 text-[10.5px] transition-colors ${
                    visible ? 'border-[#171918]/15 bg-[#F1EEE6] text-[#171918]' : 'border-[#171918]/8 text-[#171918]/35'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: visible ? layer.color : '#c7c2b5' }} />
                    <span className="truncate">{layer.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Rooms */}
        <div className="mt-5">
          <div className="mb-2 font-mono text-[9px] uppercase tracking-[0.22em] text-[#171918]/50">Rooms · {liveRooms.length}</div>
          <div className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
            {liveRooms.map((rm) => {
              const active = selected?.kind === 'room' && selected.id === rm.id;
              const st = activeSimulation?.results.affected_rooms?.find((a) => a.room === rm.name)?.state || 'operational';
              return (
                <button
                  key={rm.id}
                  type="button"
                  onClick={() => {
                    setSelected({ kind: 'room', id: rm.id });
                    setInspectorOpen(true);
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-[11.5px] transition-colors ${
                    active ? 'bg-[#171918] text-[#F1EEE6]' : 'text-[#171918]/75 hover:bg-[#171918]/[0.07]'
                  }`}
                >
                  <span className="truncate">{rm.name}</span>
                  <span className="shrink-0 font-mono text-[9px] opacity-60">{rm.capacity} pax</span>
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        st === 'failed' ? '#B5544B' : st === 'recovery' ? '#C8794D' : st === 'degraded' || st === 'warning' ? '#C9A45C' : '#718477',
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-auto pt-5">
          <Link
            to="/app/venue-studio"
            className="flex items-center justify-between border border-[#171918]/20 px-3 py-2 text-[11px] font-medium text-[#171918] transition-colors hover:bg-[#171918] hover:text-[#F1EEE6]"
          >
            Open 2D Venue Editor
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </aside>

      {/* RIGHT — dark spatial simulation environment */}
      <section className="relative flex min-w-0 flex-1 flex-col bg-[#171918]">
        {/* Viewport toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F4F0E8]/8 bg-[#1b1f1d] px-3 py-2">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 hidden font-mono text-[9px] uppercase tracking-[0.22em] text-[#A6A398] sm:inline">Camera</span>
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setCameraPreset(p.key);
                  setResetSignal((n) => n + 1);
                  if (p.key === 'upper' && layout.floors[1]) setFloorMode('all');
                }}
                className={`border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors ${
                  cameraPreset === p.key
                    ? 'border-[#C8794D] bg-[#C8794D]/15 text-[#F4F0E8]'
                    : 'border-[#F4F0E8]/10 text-[#A6A398] hover:border-[#F4F0E8]/25 hover:text-[#F4F0E8]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <ToggleChip active={showConduits} onClick={() => setShowConduits((v) => !v)} icon={<Cable className="h-3.5 w-3.5" />} label="Conduits" />
            <ToggleChip active={showCrowd} onClick={() => setShowCrowd((v) => !v)} icon={<Users className="h-3.5 w-3.5" />} label="Crowd" />
            <ToggleChip active={showLabels} onClick={() => setShowLabels((v) => !v)} icon={<Tag className="h-3.5 w-3.5" />} label="Labels" />
            <ToggleChip active={nightMode} onClick={() => setNightMode((v) => !v)} icon={nightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />} label="" />
            <button
              type="button"
              onClick={() => {
                setCameraPreset('overview');
                setResetSignal((n) => n + 1);
              }}
              title="Reset camera"
              className="border border-[#F4F0E8]/10 p-1.5 text-[#A6A398] hover:border-[#F4F0E8]/25 hover:text-[#F4F0E8]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              title="Toggle inspector"
              className="border border-[#F4F0E8]/10 p-1.5 text-[#A6A398] hover:border-[#F4F0E8]/25 hover:text-[#F4F0E8]"
            >
              {inspectorOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* 3D canvas + overlays */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <CircularTypography
              className="spin-slow max-w-none"
              size={820}
              tone="light"
              opacity={activeSimulation ? 0.1 : 0.075}
              text={
                activeSimulation
                  ? 'SYSTEM STATUS · SPATIAL DEPENDENCIES · RECOVERY ACTIVE · '
                  : 'EVENT INFRASTRUCTURE · SPATIAL DEPENDENCIES · OPERATIONAL RESILIENCE · '
              }
            />
          </div>

          <DigitalTwinScene
            layout={layout}
            resources={resources}
            activities={activities}
            participants={participants}
            dependencies={dependencies}
            simulation={activeSimulation}
            activeFloorId={floorMode}
            showConduits={showConduits}
            showLabels={showLabels}
            showCrowd={showCrowd}
            nightMode={nightMode}
            hiddenCategories={hiddenCategories}
            selected={selected}
            onSelect={(sel) => {
              setSelected(sel);
              if (sel) setInspectorOpen(true);
            }}
            resetSignal={resetSignal}
            cameraPreset={cameraPreset}
          />

          {/* Corner plate: model identity */}
          <div className="pointer-events-none absolute left-4 top-4 hidden sm:block">
            <div className="font-mono text-[9px] uppercase tracking-[0.24em] text-[#A6A398]">Spatial Model</div>
            <div className="font-display text-[22px] leading-tight text-[#F4F0E8]">{event.venue_name || event.name}</div>
          </div>

          {/* Legend */}
          <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap gap-3 border border-[#F4F0E8]/10 bg-[#171918]/85 px-3 py-1.5 font-mono text-[8px] uppercase tracking-[0.14em] text-[#F4F0E8] backdrop-blur">
            {[
              ['Operational', '#718477'],
              ['Warning', '#C9A45C'],
              ['Critical', '#B5544B'],
              ['Backup', '#C8794D'],
            ].map(([lbl, col]) => (
              <span key={lbl} className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: col }} />
                {lbl}
              </span>
            ))}
          </div>

          {/* Telemetry */}
          <div className="pointer-events-none absolute bottom-4 right-4 hidden items-center gap-3 border border-[#F4F0E8]/10 bg-[#171918]/85 px-3 py-1.5 font-mono text-[9px] backdrop-blur sm:flex">
            <span className="text-[#C8794D]">{powerRes?.available_quantity ?? 0} kW</span>
            <span className="text-[#718477]">{netRes?.available_quantity ?? 0} Mbps</span>
            <span className="text-[#6f9aa3]">Tank {waterPct}%</span>
            <span className="text-[#A6A398]/60">{layout.rooms.length} rooms · {layout.objects.length} objects</span>
          </div>

          {/* Inspector overlay */}
          <AnimatePresence>
            {inspectorOpen && (
            <motion.aside
              key="inspector"
              variants={inspectorVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="absolute right-3 top-3 bottom-3 z-20 flex w-[286px] max-w-[82%] flex-col overflow-y-auto border border-[#F4F0E8]/12 bg-[#1b1f1d]/95 p-4 text-[#F4F0E8] shadow-elevated backdrop-blur"
            >
              <div className="flex items-center justify-between border-b border-[#F4F0E8]/10 pb-2.5">
                <span className="font-mono text-[9px] uppercase tracking-[0.22em] text-[#A6A398]">Inspector</span>
                <button type="button" onClick={() => setInspectorOpen(false)} className="text-[#A6A398] hover:text-[#F4F0E8]">
                  <PanelRightClose className="h-3.5 w-3.5" />
                </button>
              </div>

              <motion.div
                key={selected ? `${selected.kind}-${selected.id}` : 'empty'}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
              >
              {selectedRoom ? (
                <div className="mt-3 space-y-3 text-xs">
                  <div>
                    <div className="font-display text-[24px] leading-tight text-[#F4F0E8]">{selectedRoom.name}</div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <StatusBadge label={simRoomState?.state || simResState?.state || 'operational'} tone={simRoomState?.state || simResState?.state || 'operational'} />
                      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#A6A398]">{selectedRoom.room_type}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-px bg-[#F4F0E8]/10">
                    {[
                      ['Capacity', `${selectedRoom.capacity}`],
                      ['Footprint', `${selectedRoom.width}×${selectedRoom.depth} m`],
                      ['Height', `${selectedRoom.height} m`],
                      ['Area', `${(selectedRoom.width * selectedRoom.depth).toFixed(0)} m²`],
                    ].map(([k, v]) => (
                      <div key={k} className="bg-[#171918] p-2.5">
                        <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-[#A6A398]">{k}</div>
                        <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#F4F0E8]">{v}</div>
                      </div>
                    ))}
                  </div>
                  {linkedResource && (
                    <div className="border border-[#F4F0E8]/10 p-2.5">
                      <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-[#A6A398]">Linked Resource</div>
                      <div className="mt-0.5 text-[12px] font-medium text-[#F4F0E8]">{linkedResource.name}</div>
                      <div className="font-mono text-[10px] text-[#A6A398]">{linkedResource.available_quantity} {linkedResource.unit} available</div>
                    </div>
                  )}
                  {simRoomState && (
                    <div className="border border-[#F4F0E8]/10 p-2.5">
                      <RiskIndicator score={simRoomState.max_impact * 100} label="Simulation Impact" />
                    </div>
                  )}
                  {simRoomState?.affected_activities && simRoomState.affected_activities.length > 0 && (
                    <div className="border border-[#B5544B]/40 bg-[#B5544B]/10 p-2.5">
                      <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-[#d7938c]">Affected Sessions</div>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-[#F4F0E8]">
                        {simRoomState.affected_activities.map((a) => (
                          <li key={a}>— {a}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {linkedResource && !linkedResource.is_backup && (
                    <button
                      type="button"
                      onClick={() => quickFailMut.mutate({ name: `Fault: ${linkedResource.name}`, targetIds: [linkedResource.id] })}
                      disabled={quickFailMut.isPending}
                      className="flex w-full items-center justify-center gap-2 border border-[#B5544B]/60 bg-[#B5544B]/15 px-3 py-2 text-[11px] font-medium text-[#d7938c] hover:bg-[#B5544B]/25"
                    >
                      <Flame className="h-3.5 w-3.5" /> Simulate Failure
                    </button>
                  )}
                </div>
              ) : selectedObj ? (
                <div className="mt-3 space-y-3 text-xs">
                  <div>
                    <div className="font-display text-[24px] leading-tight text-[#F4F0E8]">{selectedObj.name}</div>
                    <div className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-[#718477]">
                      {selectedObj.object_type.replace('_', ' ')}
                    </div>
                  </div>
                  <StatusBadge label={simResState?.state || linkedResource?.status || 'operational'} tone={simResState?.state || linkedResource?.status || 'operational'} />
                  <div className="grid grid-cols-2 gap-px bg-[#F4F0E8]/10">
                    {[
                      ['Footprint', `${selectedObj.width}×${selectedObj.depth} m`],
                      ['Height', `${selectedObj.height} m`],
                      ['Quantity', `${selectedObj.quantity}`],
                      ['Rotation', `${selectedObj.rotation}°`],
                    ].map(([k, v]) => (
                      <div key={k} className="bg-[#171918] p-2.5">
                        <div className="font-mono text-[8px] uppercase tracking-[0.16em] text-[#A6A398]">{k}</div>
                        <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#F4F0E8]">{v}</div>
                      </div>
                    ))}
                  </div>
                  {linkedResource && (
                    <div className="border border-[#F4F0E8]/10 p-2.5 space-y-1 font-mono text-[10px]">
                      <div className="flex justify-between"><span className="text-[#A6A398]">Linked</span><span className="ml-2 truncate text-[#F4F0E8]">{linkedResource.name}</span></div>
                      <div className="flex justify-between"><span className="text-[#A6A398]">Available</span><span className="text-[#F4F0E8]">{linkedResource.available_quantity} {linkedResource.unit}</span></div>
                      {simResState && <RiskIndicator score={simResState.impact * 100} label="Fault Impact" />}
                    </div>
                  )}
                  {linkedResource && !linkedResource.is_backup && (
                    <button
                      type="button"
                      onClick={() => quickFailMut.mutate({ name: `Fault: ${linkedResource.name}`, targetIds: [linkedResource.id] })}
                      disabled={quickFailMut.isPending}
                      className="flex w-full items-center justify-center gap-2 border border-[#B5544B]/60 bg-[#B5544B]/15 px-3 py-2 text-[11px] font-medium text-[#d7938c] hover:bg-[#B5544B]/25"
                    >
                      <Flame className="h-3.5 w-3.5" /> Disable Resource
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-4 border border-dashed border-[#F4F0E8]/15 p-5 text-center text-[11px] leading-relaxed text-[#A6A398]">
                  <Box className="mx-auto mb-2 h-5 w-5 text-[#718477]" />
                  Select a room or object in the 3D model to inspect its dimensions, status and dependencies.
                </div>
              )}

              {connectedDeps.length > 0 && (
                <div className="mt-4 space-y-1.5 border-t border-[#F4F0E8]/10 pt-3">
                  <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#A6A398]">
                    Dependencies · {connectedDeps.length}
                  </div>
                  {connectedDeps.map((d) => (
                    <div key={d.id} className="border border-[#F4F0E8]/8 bg-[#171918] px-2 py-1.5 text-[10px]">
                      <div className="truncate text-[#F4F0E8]">{d.source_name} → {d.target_name}</div>
                      <div className="font-mono text-[9px] text-[#718477]">{Math.round(d.strength * 100)}% · {d.dependency_type}</div>
                    </div>
                  ))}
                </div>
              )}
              </motion.div>
            </motion.aside>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom simulation timeline + triggers */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F4F0E8]/8 bg-[#1b1f1d] px-3 py-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {TIMELINE_STEPS.map((step, idx) => (
              <React.Fragment key={step}>
                <span
                  aria-current={idx === timelineStage ? 'step' : undefined}
                  className={`whitespace-nowrap border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors duration-300 ${
                    idx === timelineStage
                      ? idx >= 3
                        ? 'border-[#C8794D]/70 bg-[#C8794D]/18 text-[#F4F0E8]'
                        : idx === 0
                        ? 'border-[#718477]/60 bg-[#718477]/15 text-[#a8bbae]'
                        : 'border-[#B5544B]/60 bg-[#B5544B]/18 text-[#d7938c]'
                      : idx < timelineStage
                      ? 'border-[#F4F0E8]/12 bg-[#262b28] text-[#F4F0E8]/75'
                      : 'border-[#F4F0E8]/8 text-[#A6A398]/45'
                  }`}
                >
                  {step}
                </span>
                {idx < TIMELINE_STEPS.length - 1 && <ChevronRight className="h-3 w-3 shrink-0 text-[#A6A398]/35" />}
              </React.Fragment>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {powerRes && (
              <button
                type="button"
                onClick={() => quickFailMut.mutate({ name: 'Main electricity failure', targetIds: [powerRes.id] })}
                disabled={quickFailMut.isPending}
                className="inline-flex items-center gap-1.5 border border-[#B5544B]/55 bg-[#B5544B]/15 px-2.5 py-1 text-[10.5px] font-medium text-[#d7938c] hover:bg-[#B5544B]/25"
              >
                <Flame className="h-3.5 w-3.5" /> Fail Power
              </button>
            )}
            {powerRes && genRes && (
              <button
                type="button"
                onClick={() => quickFailMut.mutate({ name: 'Power failure + generator recovery', targetIds: [powerRes.id], backups: [genRes.id] })}
                disabled={quickFailMut.isPending}
                className="inline-flex items-center gap-1.5 border border-[#718477]/55 bg-[#718477]/15 px-2.5 py-1 text-[10.5px] font-medium text-[#a8bbae] hover:bg-[#718477]/25"
              >
                <Wrench className="h-3.5 w-3.5" /> Activate Backup
              </button>
            )}
            {netRes && (
              <button
                type="button"
                onClick={() => quickFailMut.mutate({ name: 'Internet outage', targetIds: [netRes.id] })}
                disabled={quickFailMut.isPending}
                className="border border-[#F4F0E8]/12 bg-[#2f3531] px-2.5 py-1 text-[10.5px] text-[#F4F0E8] hover:bg-[#3a423c]"
              >
                Drop Internet
              </button>
            )}
            {activeSimulation && (
              <button
                type="button"
                onClick={() => setActiveSimulation(null)}
                className="inline-flex items-center gap-1.5 px-2 py-1 text-[10.5px] text-[#A6A398] hover:text-[#F4F0E8]"
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Restore
              </button>
            )}
            <Link to="/app/simulations" className="hidden items-center gap-1 font-mono text-[9px] uppercase tracking-[0.16em] text-[#C8794D] hover:underline md:inline-flex">
              <AlertTriangle className="h-3 w-3" /> Full Simulator
            </Link>
          </div>
        </footer>
      </section>
    </div>
  );
};

const ToggleChip: React.FC<{ active: boolean; onClick: () => void; icon: React.ReactNode; label: string }> = ({
  active,
  onClick,
  icon,
  label,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={label || 'Toggle'}
    className={`inline-flex items-center gap-1.5 border px-2 py-1 text-[9px] font-mono uppercase tracking-[0.12em] transition-colors ${
      active
        ? 'border-[#718477]/60 bg-[#718477]/15 text-[#a8bbae]'
        : 'border-[#F4F0E8]/10 text-[#A6A398] hover:border-[#F4F0E8]/25 hover:text-[#F4F0E8]'
    }`}
  >
    {icon}
    <span className="hidden xl:inline">{label}</span>
  </button>
);
