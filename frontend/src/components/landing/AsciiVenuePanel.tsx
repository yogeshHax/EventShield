import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw } from 'lucide-react';
import { buildAsciiVenue, pickAsciiSize, ASCII_SPECS, type AsciiSize } from './asciiVenue';
import type { LandingSnapshot } from '../../hooks/useLandingSnapshot';
import type { Resource, Simulation, VenueRoom } from '../../types';

const CATEGORY_CODE: Record<string, string> = {
  electricity: 'PWR',
  internet: 'NET',
  water: 'H2O',
  food: 'FOD',
  equipment: 'REG',
  transportation: 'BUS',
  emergency: 'AID',
  staff: 'STF',
  rooms: 'RM',
};

const INFRA_CATEGORIES = ['electricity', 'internet', 'water', 'food', 'equipment', 'transportation', 'emergency'];
const INFRA_ROOM_TYPES = new Set(['power', 'network', 'storage', 'food', 'registration', 'entrance', 'medical']);

interface Props {
  snapshot: LandingSnapshot | null;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  simulation: Simulation | null;
  targetId: number | null;
  running: boolean;
  simError: string | null;
  onSimulate: (resource: Resource) => void;
  onReset: () => void;
}

function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      setWidth((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

function stateColor(state: string | undefined): string {
  switch (state) {
    case 'failed':
      return '#D98C84';
    case 'recovery':
      return '#E09A6E';
    case 'degraded':
    case 'warning':
      return '#D8B56E';
    default:
      return '#C7CEC4';
  }
}

function statusLabel(state: string | undefined): string {
  if (!state || state === 'operational' || state === 'normal') return 'OPERATIONAL';
  return state.toUpperCase();
}

const AsciiVenuePanel: React.FC<Props> = ({
  snapshot,
  loading,
  loadError,
  onRetry,
  simulation,
  targetId,
  running,
  simError,
  onSimulate,
  onReset,
}) => {
  const { ref: measureRef, width } = useContainerWidth<HTMLDivElement>();
  const [floorLevel, setFloorLevel] = useState(0);
  const [hoverRoomId, setHoverRoomId] = useState<number | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [hoverNodeId, setHoverNodeId] = useState<number | null>(null);

  const size: AsciiSize = width ? pickAsciiSize(width) : 'wide';
  const spec = ASCII_SPECS[size];

  const floors = useMemo(
    () => (snapshot ? [...snapshot.venue.floors].sort((a, b) => a.level - b.level) : []),
    [snapshot]
  );
  const floor = floors.find((f) => f.level === floorLevel) ?? floors[0];

  const grid = useMemo(() => {
    if (!snapshot || !floor) return null;
    return buildAsciiVenue(snapshot.venue, floor, snapshot.activities, spec);
  }, [snapshot, floor, spec]);

  const roomById = useMemo(() => {
    const map: Record<number, VenueRoom> = {};
    snapshot?.venue.rooms.forEach((r) => {
      map[r.id] = r;
    });
    return map;
  }, [snapshot]);

  const infraNodes = useMemo(() => {
    if (!snapshot) return [] as Resource[];
    const linkedRoomIds = new Map<number, VenueRoom>();
    snapshot.venue.rooms.forEach((room) => {
      if (room.resource_id) linkedRoomIds.set(room.resource_id, room);
    });
    return snapshot.resources.filter((r) => {
      if (r.is_backup || !INFRA_CATEGORIES.includes(r.category)) return false;
      const room = linkedRoomIds.get(r.id);
      return Boolean(room && INFRA_ROOM_TYPES.has(room.room_type));
    });
  }, [snapshot]);

  const affectedRooms = useMemo(() => {
    const map: Record<string, { state: string; max_impact: number; affected_activities: string[] }> = {};
    simulation?.results.affected_rooms?.forEach((a) => {
      map[a.room] = a;
    });
    return map;
  }, [simulation]);

  const targetResource = useMemo(
    () => snapshot?.resources.find((r) => r.id === targetId) ?? null,
    [snapshot, targetId]
  );

  const roomStatusFor = (room: VenueRoom | undefined): string | undefined => {
    if (!room) return undefined;
    if (simulation) {
      const affected = affectedRooms[room.name];
      if (affected) return affected.state;
      const rs = room.resource_id ? simulation.results.resource_states.find((s) => s.id === room.resource_id) : null;
      if (rs && rs.state !== 'operational' && !rs.backup_active) return rs.state;
    }
    if (room.resource_id) {
      const res = snapshot?.resources.find((r) => r.id === room.resource_id);
      return res?.status;
    }
    return 'operational';
  };

  const roomsOnFloor = useMemo(
    () => (snapshot && floor ? snapshot.venue.rooms.filter((r) => r.floor_id === floor.id) : []),
    [snapshot, floor]
  );

  const focusRoom = useMemo(() => {
    const id = hoverRoomId ?? selectedRoomId;
    return id ? roomById[id] ?? null : null;
  }, [hoverRoomId, selectedRoomId, roomById]);

  const focusNode = useMemo(
    () => infraNodes.find((r) => r.id === hoverNodeId) ?? null,
    [infraNodes, hoverNodeId]
  );

  const dependencyCount = (resourceId: number | null | undefined, roomName?: string) => {
    if (!snapshot) return 0;
    const actIds = new Set(snapshot.activities.filter((a) => a.room === roomName).map((a) => a.id));
    return snapshot.dependencies.filter((d) => {
      if (resourceId && ((d.source_type === 'resource' && d.source_id === resourceId) || (d.target_type === 'resource' && d.target_id === resourceId))) {
        return true;
      }
      if (actIds.size > 0) {
        if (d.source_type === 'activity' && actIds.has(d.source_id)) return true;
        if (d.target_type === 'activity' && actIds.has(d.target_id)) return true;
      }
      return false;
    }).length;
  };

  const nodeRole = (node: Resource) => {
    const deps = dependencyCount(node.id);
    const backup = snapshot?.resources.find((r) => r.is_backup && r.backup_for === node.category);
    const room = snapshot?.venue.rooms.find((r) => r.resource_id === node.id);
    return [
      `${node.name} // ${node.category}`,
      `${node.available_quantity} ${node.unit} available · ${node.required_quantity} ${node.unit} required`,
      room ? `${room.name} · ${deps} dependency links` : `${node.location} · ${deps} dependency links`,
      backup ? `standby backup: ${backup.name}${backup.status !== 'standby' ? ` (${backup.status})` : ''}` : 'no standby backup configured',
    ].join('  ·  ');
  };

  const floorActivities = (room: VenueRoom) =>
    snapshot?.activities.filter((a) => a.room === room.name) ?? [];

  const activeFloorLabel = floor ? `L${floor.level} · ${floor.name.split('(')[0].trim().toUpperCase()}` : 'FLOOR';

  const faultSummary = simulation ? simulation.results : null;
  const backupAction = simulation
    ? simulation.results.recovery_plan?.find((a) => a.resource_available && (a.backup_id || a.category === 'backup'))
    : null;
  const cascadeLines = simulation ? simulation.results.cascade.slice(0, 3) : [];

  const placeholderLines = useMemo(() => {
    const cols = spec.cols;
    const rows = Math.min(spec.rows, 18);
    const inner = cols - 2;
    const out = ['+' + '-'.repeat(inner) + '+'];
    const message = '  LOADING SPATIAL MODEL / CONNECTING TO DEMO WORKSPACE';
    for (let i = 1; i < rows - 1; i++) {
      if (i === 3) out.push('|' + message.slice(0, inner).padEnd(inner) + '|');
      else if (i === 6) out.push('|' + '  +------------------+  +------------------+'.slice(0, inner).padEnd(inner) + '|');
      else if (i === 7) out.push('|' + '  |  ROOMS  /  GRID  |  |  RESOURCES       |'.slice(0, inner).padEnd(inner) + '|');
      else if (i === 8) out.push('|' + '  +------------------+  +------------------+'.slice(0, inner).padEnd(inner) + '|');
      else out.push('|' + ' '.repeat(inner) + '|');
    }
    out.push('+' + '-'.repeat(inner) + '+');
    return out;
  }, [spec]);

  const rowDelay = (index: number) => Math.min(index * 0.018, 0.4);

  return (
    <div
      ref={measureRef}
      className="relative flex min-h-0 flex-col border border-[#F4F0E8]/12 bg-[#141715]"
      data-testid="ascii-venue-panel"
    >
      {/* Panel header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F4F0E8]/10 bg-[#191d1a] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] uppercase tracking-[0.18em] text-[#A6A398] sm:text-[10px]">
          <span className="text-[#F4F0E8]">SPATIAL MODEL</span>
          <span className="text-[#C8794D]">TWIN / 001</span>
          <span className="hidden sm:inline">{snapshot ? snapshot.event.name : 'DEMO WORKSPACE'}</span>
          <span
            className="inline-flex items-center gap-1.5"
            style={{ color: simulation ? '#D98C84' : '#718477' }}
          >
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: simulation ? '#D98C84' : '#718477' }}
            />
            {simulation ? 'FAULT ACTIVE' : running ? 'COMPUTING' : 'NOMINAL'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {floors.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFloorLevel(f.level);
                setSelectedRoomId(null);
                setHoverRoomId(null);
              }}
              aria-pressed={floor?.id === f.id}
              className={`border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] transition-colors ${
                floor?.id === f.id
                  ? 'border-[#C8794D] bg-[#C8794D]/15 text-[#F4F0E8]'
                  : 'border-[#F4F0E8]/10 text-[#A6A398] hover:border-[#F4F0E8]/30 hover:text-[#F4F0E8]'
              }`}
            >
              L{f.level} {f.level === 0 ? 'Ground' : 'Upper'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setSelectedRoomId(null);
              setHoverRoomId(null);
              onReset();
            }}
            disabled={!simulation && !simError}
            className="inline-flex items-center gap-1 border border-[#F4F0E8]/12 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-[#A6A398] transition-colors hover:border-[#C8794D]/60 hover:text-[#F4F0E8] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
      </div>

      {/* ASCII plan */}
      <div className="relative flex-1 overflow-hidden px-2 py-3 sm:px-4">
        <div className="pointer-events-none absolute inset-0 ascii-grid-bg" aria-hidden="true" />
        {loading || !grid || !snapshot || !floor ? (
          <div className="relative" role="status" aria-live="polite">
            {loadError ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 px-4 text-center">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#D98C84]">
                  DEMO WORKSPACE COULD NOT LOAD
                </p>
                <p className="max-w-sm text-xs text-[#A6A398]">{loadError}</p>
                <button
                  type="button"
                  onClick={onRetry}
                  className="border border-[#C8794D]/60 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#C8794D] hover:bg-[#C8794D]/15"
                >
                  Retry connection
                </button>
              </div>
            ) : (
              <div
                className="font-mono text-[#6f766f]"
                style={{ fontSize: spec.fontSize, lineHeight: spec.lineHeight }}
              >
                {placeholderLines.map((line, i) => (
                  <div key={i} className="whitespace-pre animate-pulse">
                    {line}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="relative">
            <motion.div
              key={`${floor.id}-${size}`}
              className="font-mono select-none"
              style={{
                fontSize: spec.fontSize,
                lineHeight: spec.lineHeight,
                letterSpacing: 0,
                overflow: 'hidden',
              }}
              role="img"
              aria-label={`ASCII architectural plan of ${floor.name} for ${snapshot.event.name}: ${roomsOnFloor
                .map((r) => r.name)
                .join(', ')}`}
            >
              {grid.lines.map((line, r) => {
                const nodes: React.ReactNode[] = [];
                let c = 0;
                while (c < line.length) {
                  const id = grid.owner[r][c];
                  let end = c + 1;
                  while (end < line.length && grid.owner[r][end] === id) end += 1;
                  const text = line.slice(c, end);
                  if (id == null) {
                    nodes.push(
                      <span key={c} style={{ color: '#5f665f' }}>
                        {text}
                      </span>
                    );
                  } else {
                    const room = roomById[id];
                    const state = roomStatusFor(room);
                    const affected = simulation && room ? affectedRooms[room.name] : undefined;
                    const isSelected = selectedRoomId === id;
                    const isHovered = hoverRoomId === id;
                    const dimmed = Boolean(simulation) && !affected && !isSelected && !isHovered;
                    let color = stateColor(state);
                    let backgroundColor = 'transparent';
                    if (dimmed) color = '#5c645e';
                    else if (affected) {
                      color = stateColor(affected.state);
                      backgroundColor = affected.state === 'failed' ? 'rgba(181,84,75,0.20)' : affected.state === 'degraded' || affected.state === 'warning' ? 'rgba(201,164,92,0.16)' : 'rgba(200,121,77,0.16)';
                    }
                    if (isHovered && !isSelected) {
                      color = '#F4F0E8';
                      backgroundColor = 'rgba(244,240,232,0.11)';
                    }
                    if (isSelected) {
                      color = '#F4F0E8';
                      backgroundColor = 'rgba(200,121,77,0.30)';
                    }
                    nodes.push(
                      <span
                        key={c}
                        className="cursor-pointer transition-colors duration-300"
                        style={{ color, backgroundColor }}
                        onMouseEnter={() => setHoverRoomId(id)}
                        onMouseLeave={() => setHoverRoomId((prev) => (prev === id ? null : prev))}
                        onClick={() => setSelectedRoomId((prev) => (prev === id ? null : id))}
                      >
                        {text}
                      </span>
                    );
                  }
                  c = end;
                }
                return (
                  <motion.div
                    key={r}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1], delay: rowDelay(r) }}
                    style={{ whiteSpace: 'pre' }}
                  >
                    {nodes}
                  </motion.div>
                );
              })}
            </motion.div>
            <div className="ascii-scan pointer-events-none" aria-hidden="true" />
            {/* Keyboard / screen-reader room selector */}
            <div className="sr-only">
              <span>Select a room to inspect</span>
              {roomsOnFloor.map((rm) => (
                <button
                  key={rm.id}
                  type="button"
                  aria-pressed={selectedRoomId === rm.id}
                  onClick={() => setSelectedRoomId(rm.id)}
                >
                  Select room {rm.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Infrastructure nodes: real resources linked to real rooms */}
      {snapshot && infraNodes.length > 0 && (
        <div className="border-t border-[#F4F0E8]/10 bg-[#171b18] px-3 py-2.5">
          <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[8px] uppercase tracking-[0.2em] text-[#7f8780]">
            <span>Infrastructure nodes · click to inject failure</span>
            <span className="hidden sm:inline">LIVE FROM EVENT MODEL</span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Infrastructure nodes">
            {infraNodes.map((node) => {
              const rs = simulation?.results.resource_states.find((s) => s.id === node.id);
              const isTarget = simulation && simulation.target_resource_ids.includes(node.id);
              const isRunning = running && targetId === node.id;
              const code = CATEGORY_CODE[node.category] || node.category.slice(0, 3).toUpperCase();
              const state = isTarget ? 'failed' : rs && rs.state !== 'operational' && !rs.backup_active ? rs.state : node.status;
              const color = isRunning
                ? '#C8794D'
                : state === 'operational'
                ? '#8FA595'
                : state === 'standby'
                ? '#8D948C'
                : stateColor(state);
              return (
                <button
                  key={node.id}
                  type="button"
                  disabled={running || loading}
                  onClick={() => onSimulate(node)}
                  onMouseEnter={() => setHoverNodeId(node.id)}
                  onMouseLeave={() => setHoverNodeId((prev) => (prev === node.id ? null : prev))}
                  onFocus={() => setHoverNodeId(node.id)}
                  onBlur={() => setHoverNodeId((prev) => (prev === node.id ? null : prev))}
                  title={nodeRole(node)}
                  aria-label={`Inject failure on ${node.name}. ${nodeRole(node)}`}
                  className={`group inline-flex items-center gap-1.5 border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] transition-colors disabled:cursor-wait ${
                    isTarget
                      ? 'border-[#B5544B]/70 bg-[#B5544B]/20 text-[#f0c1bb]'
                      : 'border-[#F4F0E8]/10 bg-[#141715] text-[#A6A398] hover:border-[#C8794D]/60 hover:text-[#F4F0E8]'
                  }`}
                >
                  <span style={{ color }}>[{code}]</span>
                  <span>{isRunning ? 'COMPUTING…' : node.name.replace('Main ', '').toUpperCase()}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Annotation strip */}
      <div className="border-t border-[#F4F0E8]/10 bg-[#101311] px-3 py-3 font-mono text-[10px] leading-relaxed text-[#A6A398] sm:px-4">
        {simError && (
          <div className="mb-2 border border-[#B5544B]/40 bg-[#B5544B]/10 px-2 py-1.5 text-[#e6a29b]" role="alert">
            {simError}
          </div>
        )}
        {simulation && faultSummary ? (
          <div className="space-y-1.5" data-testid="ascii-fault-summary">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[#D98C84]">
                FAULT // {targetResource?.name.toUpperCase() ?? faultSummary.target_names.join(' + ').toUpperCase()}
              </span>
              <span className="text-[#F4F0E8]">IMPACT {simulation.impact_score.toFixed(1)}</span>
              <span className="text-[#F4F0E8]">
                RESILIENCE {simulation.resilience_before.toFixed(1)} → {simulation.resilience_after.toFixed(1)}
              </span>
              <span className="text-[#D8B56E]">
                {faultSummary.affected_counts.activities}/{faultSummary.affected_counts.total_activities} ACTIVITIES · {faultSummary.affected_counts.rooms} ROOMS AFFECTED
              </span>
            </div>
            {cascadeLines.length > 0 && (
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[9px] text-[#8d948c]">
                {cascadeLines.map((edge, i) => (
                  <span key={i}>
                    {edge.from} → {edge.to} <span className="text-[#C8794D]">{Math.round(edge.strength * 100)}%</span>
                  </span>
                ))}
              </div>
            )}
            {backupAction && (
              <div className="text-[9px] text-[#E09A6E]">
                ALTERNATIVE // {backupAction.action}
              </div>
            )}
            <div className="text-[9px] text-[#7f8780]">
              Rooms on the {floor?.level === 0 ? 'ground' : 'upper'} floor show the real engine result. Switch floor to see other affected rooms.
            </div>
          </div>
        ) : focusNode ? (
          <div>
            <span className="text-[#C8794D]">NODE // </span>
            <span className="text-[#F4F0E8]">{nodeRole(focusNode)}</span>
          </div>
        ) : focusRoom ? (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[#F4F0E8]">{focusRoom.name.toUpperCase()}</span>
              <span style={{ color: stateColor(roomStatusFor(focusRoom)) }}>
                ● {statusLabel(roomStatusFor(focusRoom))}
              </span>
              <span>
                X {focusRoom.x.toFixed(1)} / Y {focusRoom.y.toFixed(1)} M · {focusRoom.width.toFixed(1)} × {focusRoom.depth.toFixed(1)} M ·{' '}
                {(focusRoom.width * focusRoom.depth).toFixed(0)} M² · CAP {focusRoom.capacity}
              </span>
              {selectedRoomId === focusRoom.id && <span className="text-[#C8794D]">[PINNED]</span>}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[9px] text-[#8d948c]">
              <span>
                {focusRoom.resource_id
                  ? `LINKED // ${snapshot?.resources.find((r) => r.id === focusRoom.resource_id)?.name ?? '—'}`
                  : 'LINKED // NONE'}
              </span>
              <span>{dependencyCount(focusRoom.resource_id, focusRoom.name)} DEPENDENCY LINKS</span>
              <span>
                SESSIONS //{' '}
                {floorActivities(focusRoom).length > 0
                  ? floorActivities(focusRoom)
                      .map((a) => `${a.name} ${a.start_time}`)
                      .join(' · ')
                  : 'NONE'}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="text-[#C8794D]">READOUT // </span>
              Hover a room to inspect it. Click to pin. Select an infrastructure node to inject a real failure.
            </span>
            <span className="text-[#6f766f]">{activeFloorLabel} · {snapshot ? `${snapshot.event.name} / ${snapshot.venue.rooms.length} ROOMS / ${snapshot.resources.length} RESOURCES` : ''}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default AsciiVenuePanel;
