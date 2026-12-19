import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Grid3x3,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { getErrorMessage, modelApi, venueApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import type { VenueObject, VenueRoom } from '../types';
import { Button, Field, LoadingState, PageHeader, inputCls } from '../components/common/ui';

type Selection = { kind: 'room'; id: number } | { kind: 'object'; id: number } | null;

const ROOM_TYPES = ['hall', 'seminar', 'lab', 'food', 'registration', 'power', 'network', 'medical', 'corridor', 'stage', 'storage', 'entrance', 'exit', 'other'];
const OBJECT_TYPES = ['stage', 'desk', 'table', 'chair', 'generator', 'server_rack', 'water_tank', 'food_station', 'projector', 'sound_system', 'computer', 'lighting_rig', 'door', 'exit_sign', 'bus', 'first_aid'];

export const VenueStudioPage: React.FC = () => (
  <EventGuard>{(event) => <VenueStudioInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const VenueStudioInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const qc = useQueryClient();
  const push = useAppStore((s) => s.pushNotification);

  const layoutQ = useQuery({ queryKey: ['venue', eventId], queryFn: () => venueApi.layout(eventId) });
  const resourcesQ = useQuery({ queryKey: ['resources', eventId], queryFn: () => modelApi.resources(eventId) });

  const [floorId, setFloorId] = useState<number | null>(null);
  // Local draft overlay on top of the fetched layout; it resets when a newer layout version arrives.
  const [draft, setDraft] = useState<{ version: number; rooms: VenueRoom[]; objects: VenueObject[] } | null>(null);
  const layoutVersion = layoutQ.dataUpdatedAt;
  const rooms = draft?.version === layoutVersion ? draft.rooms : (layoutQ.data?.rooms ?? []);
  const objects = draft?.version === layoutVersion ? draft.objects : (layoutQ.data?.objects ?? []);
  const updateDraft = (
    updater: (base: { rooms: VenueRoom[]; objects: VenueObject[] }) => { rooms: VenueRoom[]; objects: VenueObject[] },
  ) =>
    setDraft((current) => {
      const base =
        current && current.version === layoutVersion
          ? { rooms: current.rooms, objects: current.objects }
          : { rooms: layoutQ.data?.rooms ?? [], objects: layoutQ.data?.objects ?? [] };
      return { version: layoutVersion, ...updater(base) };
    });
  const setRooms = (updater: VenueRoom[] | ((rows: VenueRoom[]) => VenueRoom[])) =>
    updateDraft((base) => ({ ...base, rooms: typeof updater === 'function' ? updater(base.rooms) : updater }));
  const setObjects = (updater: VenueObject[] | ((rows: VenueObject[]) => VenueObject[])) =>
    updateDraft((base) => ({ ...base, objects: typeof updater === 'function' ? updater(base.objects) : updater }));
  const [history, setHistory] = useState<Array<{ rooms: VenueRoom[]; objects: VenueObject[] }>>([]);
  const [future, setFuture] = useState<Array<{ rooms: VenueRoom[]; objects: VenueObject[] }>>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [snap, setSnap] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [newFloorName, setNewFloorName] = useState('');
  const [planBlob, setPlanBlob] = useState<{ floorId: number; filename: string; url: string } | null>(null);
  const dragRef = useRef<{ kind: 'room' | 'object' | 'resize' | 'pan'; id?: number; startX: number; startY: number; origX: number; origY: number; origW?: number; origD?: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const activeFloor = layoutQ.data?.floors.find((f) => f.id === floorId) || layoutQ.data?.floors[0];
  const activeFloorId = activeFloor?.id;
  const planFilename = activeFloor?.floor_plan_filename;
  const planMime = activeFloor?.floor_plan_mime;

  // Fetch floor-plan reference with auth token if present. No synchronous state writes here.
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (!activeFloorId || !planFilename || planMime === 'application/pdf') return;
    const token = useAppStore.getState().token;
    fetch(venueApi.floorPlanUrl(eventId, activeFloorId), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setPlanBlob({ floorId: activeFloorId, filename: planFilename, url: createdUrl });
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeFloorId, planFilename, planMime, eventId]);

  const planBlobUrl =
    planBlob && activeFloor && planBlob.floorId === activeFloor.id && planBlob.filename === activeFloor.floor_plan_filename
      ? planBlob.url
      : null;

  const commitHistory = () => {
    setHistory((h) => [...h.slice(-24), { rooms: structuredClone(rooms), objects: structuredClone(objects) }]);
    setFuture([]);
  };

  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setFuture((f) => [{ rooms, objects }, ...f]);
    setHistory((h) => h.slice(0, -1));
    setRooms(prev.rooms);
    setObjects(prev.objects);
  };

  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setHistory((h) => [...h, { rooms, objects }]);
    setFuture((f) => f.slice(1));
    setRooms(next.rooms);
    setObjects(next.objects);
  };

  const roundSnap = (v: number) => (snap ? Math.round(v) : Math.round(v * 2) / 2);

  const floorRooms = rooms.filter((r) => r.floor_id === activeFloor?.id);
  const floorObjects = objects.filter((o) => o.floor_id === activeFloor?.id);
  const selectedRoom = selection?.kind === 'room' ? rooms.find((r) => r.id === selection.id) : undefined;
  const selectedObj = selection?.kind === 'object' ? objects.find((o) => o.id === selection.id) : undefined;

  const scale = 12; // 1 metre = 12 svg px

  const addFloorMut = useMutation({
    mutationFn: () =>
      venueApi.createFloor(eventId, {
        name: newFloorName.trim() || `Floor ${(layoutQ.data?.floors.length || 0) + 1}`,
        level: layoutQ.data?.floors.length || 0,
        width_m: 64,
        depth_m: 42,
        height_m: 4.5,
      }),
    onSuccess: (fl) => {
      setNewFloorName('');
      qc.invalidateQueries({ queryKey: ['venue', eventId] });
      setFloorId(fl.id);
      push('Floor created', fl.name, 'success');
    },
    onError: (e) => push('Failed', getErrorMessage(e), 'error'),
  });

  const addRoomMut = useMutation({
    mutationFn: () =>
      venueApi.createRoom(eventId, {
        floor_id: activeFloor!.id,
        name: `Room ${floorRooms.length + 1}`,
        room_type: 'seminar',
        x: 6,
        y: 6,
        width: 10,
        depth: 8,
        height: 4.2,
        capacity: 60,
        color: '#718477',
        doors: [{ wall: 'south', offset: 0.5, width: 2 }],
      }),
    onSuccess: (rm) => {
      qc.invalidateQueries({ queryKey: ['venue', eventId] });
      setSelection({ kind: 'room', id: rm.id });
    },
  });

  const addObjMut = useMutation({
    mutationFn: (otype: string) =>
      venueApi.createObject(eventId, {
        floor_id: activeFloor!.id,
        room_id: selectedRoom?.id || null,
        name: otype.replace('_', ' ').toUpperCase(),
        object_type: otype,
        x: selectedRoom ? selectedRoom.x + 2 : 10,
        y: selectedRoom ? selectedRoom.y + 2 : 10,
        width: otype === 'stage' ? 10 : 2.5,
        depth: otype === 'stage' ? 4 : 1.8,
        height: otype === 'generator' || otype === 'water_tank' || otype === 'server_rack' ? 2.4 : 1.2,
      }),
    onSuccess: (obj) => {
      qc.invalidateQueries({ queryKey: ['venue', eventId] });
      setSelection({ kind: 'object', id: obj.id });
    },
  });

  const saveSelected = async () => {
    try {
      if (selectedRoom) {
        await venueApi.updateRoom(eventId, selectedRoom.id, {
          name: selectedRoom.name,
          room_type: selectedRoom.room_type,
          resource_id: selectedRoom.resource_id,
          x: selectedRoom.x,
          y: selectedRoom.y,
          width: selectedRoom.width,
          depth: selectedRoom.depth,
          height: selectedRoom.height,
          rotation: selectedRoom.rotation,
          capacity: selectedRoom.capacity,
          color: selectedRoom.color,
        });
      } else if (selectedObj) {
        await venueApi.updateObject(eventId, selectedObj.id, {
          name: selectedObj.name,
          object_type: selectedObj.object_type,
          resource_id: selectedObj.resource_id,
          x: selectedObj.x,
          y: selectedObj.y,
          width: selectedObj.width,
          depth: selectedObj.depth,
          height: selectedObj.height,
          rotation: selectedObj.rotation,
          quantity: selectedObj.quantity,
        });
      } else {
        await Promise.all([
          ...floorRooms.map((r) => venueApi.updateRoom(eventId, r.id, { x: r.x, y: r.y, width: r.width, depth: r.depth, rotation: r.rotation })),
          ...floorObjects.map((o) => venueApi.updateObject(eventId, o.id, { x: o.x, y: o.y, width: o.width, depth: o.depth, rotation: o.rotation })),
        ]);
      }
      qc.invalidateQueries({ queryKey: ['venue', eventId] });
      push('Layout saved', 'Venue changes persisted to database.', 'success');
    } catch (e) {
      push('Save failed', getErrorMessage(e), 'error');
    }
  };

  const deleteSelected = async () => {
    if (!selection) return;
    try {
      if (selection.kind === 'room') await venueApi.deleteRoom(eventId, selection.id);
      else await venueApi.deleteObject(eventId, selection.id);
      setSelection(null);
      qc.invalidateQueries({ queryKey: ['venue', eventId] });
      push('Removed', 'Element deleted from venue layout.', 'info');
    } catch (e) {
      push('Delete failed', getErrorMessage(e), 'error');
    }
  };

  const uploadPlan = async (file: File) => {
    if (!activeFloor) return;
    try {
      await venueApi.uploadFloorPlan(eventId, activeFloor.id, file);
      qc.invalidateQueries({ queryKey: ['venue', eventId] });
      push('Floor plan uploaded', 'Use the reference underlay to manually trace rooms.', 'success');
    } catch (e) {
      push('Upload failed', getErrorMessage(e), 'error');
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || !svgRef.current) return;
    const dx = (e.clientX - drag.startX) / zoom / scale;
    const dy = (e.clientY - drag.startY) / zoom / scale;
    if (drag.kind === 'pan') {
      setPan({ x: drag.origX + (e.clientX - drag.startX) / zoom, y: drag.origY + (e.clientY - drag.startY) / zoom });
      return;
    }
    if (drag.kind === 'room') {
      setRooms((rs) => rs.map((r) => (r.id === drag.id ? { ...r, x: roundSnap(Math.max(0, drag.origX + dx)), y: roundSnap(Math.max(0, drag.origY + dy)) } : r)));
    } else if (drag.kind === 'resize') {
      setRooms((rs) =>
        rs.map((r) =>
          r.id === drag.id ? { ...r, width: roundSnap(Math.max(3, (drag.origW || 6) + dx)), depth: roundSnap(Math.max(3, (drag.origD || 6) + dy)) } : r
        )
      );
    } else if (drag.kind === 'object') {
      setObjects((os) => os.map((o) => (o.id === drag.id ? { ...o, x: roundSnap(Math.max(0, drag.origX + dx)), y: roundSnap(Math.max(0, drag.origY + dy)) } : o)));
    }
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  if (layoutQ.isLoading) return <LoadingState label="Loading venue blueprint…" />;

  const vw = (activeFloor?.width_m || 64) * scale;
  const vh = (activeFloor?.depth_m || 42) * scale;

  return (
    <div className="space-y-4">
      <PageHeader
        badge="2D Architectural Editor"
        title={`Venue Studio — ${eventName}`}
        subtitle="Drag, resize, rotate, snap to grid, undo/redo and upload a floor-plan reference. Changes feed directly into the 3D Digital Twin."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={undo} disabled={!history.length}><Undo2 className="h-3.5 w-3.5" />Undo</Button>
            <Button variant="secondary" size="sm" onClick={redo} disabled={!future.length}><Redo2 className="h-3.5 w-3.5" />Redo</Button>
            <Button variant="teal" size="sm" onClick={saveSelected}><Save className="h-3.5 w-3.5" />Save Layout</Button>
            <Link to="/app/digital-twin"><Button size="sm"><Box className="h-3.5 w-3.5" />Open 3D Twin</Button></Link>
          </>
        }
      />

      {/* Floor Switcher & Toolbar */}
      <div className="panel-card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          {(layoutQ.data?.floors || []).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => { setFloorId(f.id); setSelection(null); }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                f.id === activeFloor?.id
                  ? 'border-[#C8794D] bg-[#C8794D]/15 text-[#F4F0E8]'
                  : 'border-white/[0.1] bg-[#171918] text-[#A6A398] hover:text-[#F4F0E8]'
              }`}
            >
              L{f.level} · {f.name}
            </button>
          ))}
          <div className="flex items-center gap-1.5">
            <input
              value={newFloorName}
              onChange={(e) => setNewFloorName(e.target.value)}
              placeholder="New floor name"
              className="w-32 rounded-lg border border-white/[0.1] bg-[#171918] px-2 py-1 text-xs text-[#F4F0E8]"
            />
            <Button size="sm" variant="secondary" onClick={() => addFloorMut.mutate()}><Plus className="h-3.5 w-3.5" />Floor</Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeFloor && (
            <Button size="sm" variant="secondary" onClick={() => addRoomMut.mutate()}>
              <Plus className="h-3.5 w-3.5" />Room
            </Button>
          )}
          <Button size="sm" variant={snap ? 'teal' : 'secondary'} onClick={() => setSnap((v) => !v)}>
            <Grid3x3 className="h-3.5 w-3.5" />Snap {snap ? 'ON' : 'OFF'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}><ZoomOut className="h-3.5 w-3.5" /></Button>
          <span className="font-mono text-xs text-[#A6A398] w-11 text-center">{Math.round(zoom * 100)}%</span>
          <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(2.2, z + 0.15))}><ZoomIn className="h-3.5 w-3.5" /></Button>
          {activeFloor && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#262b28] px-2.5 py-1.5 text-xs text-[#F4F0E8] hover:border-[#C8794D]/50">
              <Upload className="h-3.5 w-3.5 text-[#C8794D]" />
              Plan Ref
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.pdf"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && uploadPlan(e.target.files[0])}
              />
            </label>
          )}
        </div>
      </div>

      {/* Editor Canvas + Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="panel-card relative overflow-hidden lg:col-span-9 p-2">
          <div className="mb-2 flex items-center justify-between px-2 text-[11px] font-mono text-[#A6A398]">
            <span>{activeFloor ? `${activeFloor.width_m}m × ${activeFloor.depth_m}m blueprint · drag rooms/objects, drag orange corner to resize` : 'Create a floor to start designing'}</span>
            {activeFloor?.floor_plan_filename && (
              <span className="text-[#C9A45C]">Reference attached (trace manually — no fake auto-conversion)</span>
            )}
          </div>
          <div className="overflow-auto rounded-lg border border-white/[0.08] bg-[#171918] max-h-[600px]">
            <svg
              ref={svgRef}
              viewBox={`${-pan.x} ${-pan.y} ${vw / zoom} ${vh / zoom}`}
              className="w-full h-[560px] select-none cursor-grab active:cursor-grabbing"
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={onPointerUp}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                  setSelection(null);
                  dragRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
                }
              }}
            >
              <defs>
                <pattern id="grid-1m" width={scale} height={scale} patternUnits="userSpaceOnUse">
                  <path d={`M ${scale} 0 L 0 0 0 ${scale}`} fill="none" stroke="rgba(119,129,135,0.12)" strokeWidth="0.6" />
                </pattern>
                <pattern id="grid-5m" width={scale * 5} height={scale * 5} patternUnits="userSpaceOnUse">
                  <rect width={scale * 5} height={scale * 5} fill="url(#grid-1m)" />
                  <path d={`M ${scale * 5} 0 L 0 0 0 ${scale * 5}`} fill="none" stroke="rgba(119,129,135,0.28)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect x={0} y={0} width={vw} height={vh} fill="url(#grid-5m)" stroke="#A6A398" strokeOpacity={0.35} />
              {planBlobUrl && (
                <image href={planBlobUrl} x={0} y={0} width={vw} height={vh} opacity={activeFloor?.floor_plan_opacity ?? 0.35} preserveAspectRatio="xMidYMid meet" />
              )}

              {/* Rooms */}
              {floorRooms.map((r) => {
                const isSel = selection?.kind === 'room' && selection.id === r.id;
                return (
                  <g
                    key={r.id}
                    transform={`translate(${r.x * scale}, ${r.y * scale}) rotate(${r.rotation}, ${(r.width * scale) / 2}, ${(r.depth * scale) / 2})`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      commitHistory();
                      setSelection({ kind: 'room', id: r.id });
                      dragRef.current = { kind: 'room', id: r.id, startX: e.clientX, startY: e.clientY, origX: r.x, origY: r.y };
                    }}
                    className="cursor-move"
                  >
                    <rect
                      width={r.width * scale}
                      height={r.depth * scale}
                      rx={4}
                      fill={r.color || '#718477'}
                      fillOpacity={0.18}
                      stroke={isSel ? '#C8794D' : r.color || '#718477'}
                      strokeWidth={isSel ? 2.6 : 1.5}
                    />
                    <text x={8} y={18} fill="#F4F0E8" fontSize="11" fontWeight="600" fontFamily="Space Grotesk, sans-serif">
                      {r.name}
                    </text>
                    <text x={8} y={32} fill="#9aa5ab" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                      {r.width}×{r.depth}m · {r.capacity} pax
                    </text>
                    {/* Resize handle */}
                    <rect
                      x={r.width * scale - 9}
                      y={r.depth * scale - 9}
                      width={10}
                      height={10}
                      rx={2}
                      fill="#C8794D"
                      className="cursor-nwse-resize"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        commitHistory();
                        setSelection({ kind: 'room', id: r.id });
                        dragRef.current = { kind: 'resize', id: r.id, startX: e.clientX, startY: e.clientY, origX: r.x, origY: r.y, origW: r.width, origD: r.depth };
                      }}
                    />
                  </g>
                );
              })}

              {/* Objects */}
              {floorObjects.map((o) => {
                const isSel = selection?.kind === 'object' && selection.id === o.id;
                const fill =
                  o.object_type === 'generator' ? '#C8794D' :
                  o.object_type === 'server_rack' ? '#718477' :
                  o.object_type === 'water_tank' ? '#718477' :
                  o.object_type === 'first_aid' ? '#B5544B' :
                  o.object_type === 'food_station' ? '#C9A45C' : '#F4F0E8';
                return (
                  <g
                    key={o.id}
                    transform={`translate(${o.x * scale}, ${o.y * scale}) rotate(${o.rotation}, ${(o.width * scale) / 2}, ${(o.depth * scale) / 2})`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      commitHistory();
                      setSelection({ kind: 'object', id: o.id });
                      dragRef.current = { kind: 'object', id: o.id, startX: e.clientX, startY: e.clientY, origX: o.x, origY: o.y };
                    }}
                    className="cursor-move"
                  >
                    <rect
                      width={Math.max(10, o.width * scale)}
                      height={Math.max(10, o.depth * scale)}
                      rx={3}
                      fill={fill}
                      fillOpacity={0.35}
                      stroke={isSel ? '#C8794D' : fill}
                      strokeWidth={isSel ? 2.4 : 1.1}
                    />
                    <text x={3} y={11} fill="#F4F0E8" fontSize="8" fontFamily="JetBrains Mono, monospace">
                      {o.name.slice(0, 12)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right Inspector & Object Palette */}
        <div className="space-y-4 lg:col-span-3">
          <div className="panel-card p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F4F0E8]">Place Objects</h3>
            <div className="grid grid-cols-2 gap-1.5">
              {OBJECT_TYPES.slice(0, 12).map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={!activeFloor}
                  onClick={() => addObjMut.mutate(t)}
                  className="rounded-md border border-white/[0.08] bg-[#171918] px-2 py-1.5 text-left font-mono text-[10px] uppercase text-[#F4F0E8] hover:border-[#C8794D]/60 hover:text-[#C8794D]"
                >
                  + {t.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[#F4F0E8]">
                {selectedRoom ? 'Edit Room' : selectedObj ? 'Edit Object' : 'Inspector'}
              </h3>
              {selection && (
                <button type="button" onClick={deleteSelected} className="text-[#B5544B] hover:opacity-80">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>

            {selectedRoom ? (
              <div className="space-y-2.5 text-xs">
                <Field label="Name">
                  <input className={inputCls} value={selectedRoom.name} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, name: e.target.value } : r)))} />
                </Field>
                <Field label="Room Type">
                  <select className={inputCls} value={selectedRoom.room_type} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, room_type: e.target.value } : r)))}>
                    {ROOM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Linked Resource">
                  <select className={inputCls} value={selectedRoom.resource_id ?? ''} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, resource_id: e.target.value ? Number(e.target.value) : null } : r)))}>
                    <option value="">None</option>
                    {(resourcesQ.data || []).map((res) => <option key={res.id} value={res.id}>{res.name}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Width (m)">
                    <input type="number" className={inputCls} value={selectedRoom.width} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, width: Number(e.target.value) } : r)))} />
                  </Field>
                  <Field label="Depth (m)">
                    <input type="number" className={inputCls} value={selectedRoom.depth} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, depth: Number(e.target.value) } : r)))} />
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Capacity">
                    <input type="number" className={inputCls} value={selectedRoom.capacity} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, capacity: Number(e.target.value) } : r)))} />
                  </Field>
                  <Field label="Rotate (°)">
                    <div className="flex gap-1">
                      <input type="number" className={inputCls} value={selectedRoom.rotation} onChange={(e) => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, rotation: Number(e.target.value) } : r)))} />
                      <Button size="sm" variant="secondary" type="button" onClick={() => setRooms((rs) => rs.map((r) => (r.id === selectedRoom.id ? { ...r, rotation: (r.rotation + 45) % 360 } : r)))}>
                        <RotateCw className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Field>
                </div>
                <Button size="sm" className="w-full" onClick={saveSelected}><Save className="h-3.5 w-3.5" />Save Room</Button>
              </div>
            ) : selectedObj ? (
              <div className="space-y-2.5 text-xs">
                <Field label="Name">
                  <input className={inputCls} value={selectedObj.name} onChange={(e) => setObjects((os) => os.map((o) => (o.id === selectedObj.id ? { ...o, name: e.target.value } : o)))} />
                </Field>
                <Field label="Type">
                  <select className={inputCls} value={selectedObj.object_type} onChange={(e) => setObjects((os) => os.map((o) => (o.id === selectedObj.id ? { ...o, object_type: e.target.value } : o)))}>
                    {OBJECT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
                <Field label="Linked Resource">
                  <select className={inputCls} value={selectedObj.resource_id ?? ''} onChange={(e) => setObjects((os) => os.map((o) => (o.id === selectedObj.id ? { ...o, resource_id: e.target.value ? Number(e.target.value) : null } : o)))}>
                    <option value="">None</option>
                    {(resourcesQ.data || []).map((res) => <option key={res.id} value={res.id}>{res.name}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Quantity">
                    <input type="number" className={inputCls} value={selectedObj.quantity} onChange={(e) => setObjects((os) => os.map((o) => (o.id === selectedObj.id ? { ...o, quantity: Number(e.target.value) } : o)))} />
                  </Field>
                  <Field label="Rotate (°)">
                    <input type="number" className={inputCls} value={selectedObj.rotation} onChange={(e) => setObjects((os) => os.map((o) => (o.id === selectedObj.id ? { ...o, rotation: Number(e.target.value) } : o)))} />
                  </Field>
                </div>
                <Button size="sm" className="w-full" onClick={saveSelected}><Save className="h-3.5 w-3.5" />Save Object</Button>
              </div>
            ) : (
              <p className="text-xs text-[#A6A398]">Click any room or object on the blueprint canvas to inspect, link resources, resize, rotate or delete it.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
