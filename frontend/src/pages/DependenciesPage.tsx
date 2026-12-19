import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Background, Controls, MarkerType, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { AlertTriangle, GitBranch, Plus, Trash2 } from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { getErrorMessage, modelApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { Button, FilterDropdown, LoadingState, MetricCard, PageHeader, SearchInput, StatusBadge, inputCls } from '../components/common/ui';
import { stateColor } from '../utils/format';

export const DependenciesPage: React.FC = () => (
  <EventGuard>{(event) => <DependenciesInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const DependenciesInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const qc = useQueryClient();
  const { activeSimulation, pushNotification } = useAppStore();

  const analysisQ = useQuery({ queryKey: ['dependency-analysis', eventId], queryFn: () => modelApi.dependencyAnalysis(eventId) });
  const resQ = useQuery({ queryKey: ['resources', eventId], queryFn: () => modelApi.resources(eventId) });
  const actQ = useQuery({ queryKey: ['activities', eventId], queryFn: () => modelApi.activities(eventId) });
  const depsQ = useQuery({ queryKey: ['dependencies', eventId], queryFn: () => modelApi.dependencies(eventId) });

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [nodeFilter, setNodeFilter] = useState('all');
  const [highlightCritical, setHighlightCritical] = useState(false);
  const [srcKey, setSrcKey] = useState('');
  const [tgtKey, setTgtKey] = useState('');
  const [depType, setDepType] = useState<'supports' | 'requires' | 'precedes'>('supports');
  const [strength, setStrength] = useState(0.9);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['dependency-analysis', eventId] });
    qc.invalidateQueries({ queryKey: ['dependencies', eventId] });
    qc.invalidateQueries({ queryKey: ['analytics', eventId] });
  };

  const addDep = useMutation({
    mutationFn: () => {
      const [sType, sId] = srcKey.split(':');
      const [tType, tId] = tgtKey.split(':');
      return modelApi.createDependency(eventId, {
        source_type: sType as 'resource' | 'activity',
        source_id: Number(sId),
        target_type: tType as 'resource' | 'activity',
        target_id: Number(tId),
        dependency_type: depType,
        strength,
        note: '',
      });
    },
    onSuccess: () => {
      invalidate();
      pushNotification('Dependency added', 'NetworkX graph recomputed.', 'success');
    },
    onError: (e) => pushNotification('Invalid link', getErrorMessage(e), 'error'),
  });

  const delDep = useMutation({
    mutationFn: (id: number) => modelApi.deleteDependency(eventId, id),
    onSuccess: () => invalidate(),
  });

  const analysis = analysisQ.data;
  const resources = resQ.data || [];
  const activities = actQ.data || [];

  const { nodes, edges } = useMemo(() => {
    if (!analysis) return { nodes: [] as Node[], edges: [] as Edge[] };
    const spofSet = new Set(analysis.single_points_of_failure.map((s) => s.node_id));
    const critPathNodes = new Set(analysis.critical_paths.flatMap((p) => p.nodes));

    const filteredGraphNodes = analysis.graph.nodes.filter((n) => {
      if (nodeFilter === 'resource' && n.kind !== 'resource') return false;
      if (nodeFilter === 'activity' && n.kind !== 'activity') return false;
      if (nodeFilter === 'spof' && !spofSet.has(n.node_id)) return false;
      return true;
    });

    const visibleIds = new Set(filteredGraphNodes.map((n) => n.node_id));
    const colInfra = filteredGraphNodes.filter((n) => n.kind === 'resource' && !n.is_backup && ['electricity', 'internet', 'water', 'rooms', 'transportation', 'infrastructure'].includes(n.category));
    const colOther = filteredGraphNodes.filter((n) => n.kind === 'resource' && !colInfra.includes(n));
    const colActs = filteredGraphNodes.filter((n) => n.kind === 'activity');

    const makeNode = (n: (typeof analysis.graph.nodes)[number], x: number, y: number): Node => {
      const simRes = activeSimulation && n.kind === 'resource' ? activeSimulation.results.resource_states.find((r) => `resource:${r.id}` === n.node_id) : undefined;
      const simAct = activeSimulation && n.kind === 'activity' ? activeSimulation.results.activity_states.find((a) => `activity:${a.id}` === n.node_id) : undefined;
      const st = simRes?.state || simAct?.state || (n.is_backup ? 'standby' : 'operational');
      const matchesSearch = !search || n.name.toLowerCase().includes(search.toLowerCase());
      const inCrit = highlightCritical && critPathNodes.has(n.node_id);
      const borderCol =
        selectedNodeId === n.node_id ? '#C8794D' :
        inCrit ? '#C8794D' :
        activeSimulation ? stateColor(st) :
        spofSet.has(n.node_id) ? '#B5544B' :
        n.kind === 'activity' ? '#718477' : '#A6A398';

      return {
        id: n.node_id,
        position: { x, y },
        data: {
          label: (
            <div className="text-left">
              <div className="font-mono text-[9px] uppercase tracking-wider" style={{ color: borderCol }}>
                {n.is_backup ? 'BACKUP' : spofSet.has(n.node_id) ? 'SPOF' : n.category}
              </div>
              <div className="text-[11px] font-semibold text-[#F4F0E8] truncate max-w-[162px]">{n.name}</div>
            </div>
          ),
        },
        style: {
          background: '#262b28',
          border: `${inCrit || selectedNodeId === n.node_id ? 2.2 : 1.5}px solid ${borderCol}`,
          borderRadius: 10,
          padding: '6px 10px',
          width: 190,
          opacity: matchesSearch && (!highlightCritical || critPathNodes.has(n.node_id)) ? 1 : 0.25,
        },
      };
    };

    const ns: Node[] = [
      ...colInfra.map((n, i) => makeNode(n, 30, i * 82 + 20)),
      ...colOther.map((n, i) => makeNode(n, 320, i * 82 + 20)),
      ...colActs.map((n, i) => makeNode(n, 620, i * 82 + 20)),
    ];

    const es: Edge[] = analysis.graph.edges
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .map((e) => {
        const hitSim = activeSimulation && activeSimulation.results.cascade.some((c) => c.from_key === e.source && c.to_key === e.target);
        const selRel = selectedNodeId && (e.source === selectedNodeId || e.target === selectedNodeId);
        const critRel = highlightCritical && critPathNodes.has(e.source) && critPathNodes.has(e.target);
        const stroke = hitSim ? '#B5544B' : selRel || critRel ? '#C8794D' : '#718477';
        return {
          id: `e-${e.id}`,
          source: e.source,
          target: e.target,
          animated: Boolean(hitSim || selRel || critRel),
          label: `${Math.round(e.strength * 100)}%`,
          labelStyle: { fill: '#F4F0E8', fontSize: 9, fontFamily: 'JetBrains Mono' },
          labelBgStyle: { fill: '#171918', fillOpacity: 0.9 },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
          style: { stroke, strokeWidth: hitSim || selRel || critRel ? 2.4 : 1.2, opacity: (selectedNodeId && !selRel) || (highlightCritical && !critRel) ? 0.18 : 0.85 },
        };
      });
    return { nodes: ns, edges: es };
  }, [analysis, activeSimulation, selectedNodeId, search, nodeFilter, highlightCritical]);

  if (analysisQ.isLoading || !analysis) return <LoadingState label="Computing NetworkX graph…" />;

  const selectedMeta = analysis.graph.nodes.find((n) => n.node_id === selectedNodeId);
  const incoming = (depsQ.data || []).filter((d) => `${d.target_type}:${d.target_id}` === selectedNodeId);
  const outgoing = (depsQ.data || []).filter((d) => `${d.source_type}:${d.source_id}` === selectedNodeId);

  return (
    <div className="space-y-5">
      <PageHeader
        badge="NetworkX · React Flow Workspace"
        title={`Dependency Intelligence — ${eventName}`}
        subtitle="Inspect directed relationships, highlight critical paths, trace active fault propagation and detect SPOFs or cycles."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard index={0} label="Nodes" value={analysis.counts.resources + analysis.counts.activities} sub={`${analysis.counts.resources} resources · ${analysis.counts.activities} acts`} icon={<GitBranch className="h-4 w-4" />} />
        <MetricCard index={1} label="Directed Edges" value={analysis.counts.edges} sub="Weighted propagation links" accent="#718477" />
        <MetricCard index={2} label="Single Points of Failure" value={analysis.single_points_of_failure.length} sub="Sole category providers" accent="#B5544B" icon={<AlertTriangle className="h-4 w-4" />} />
        <MetricCard index={3} label="Cycles Detected" value={analysis.counts.cycles} sub={analysis.has_cycles ? 'Needs review' : 'Acyclic'} accent={analysis.has_cycles ? '#C9A45C' : '#718477'} />
      </div>

      {/* Graph Filter Toolbar */}
      <div className="panel-card flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search node…" className="w-52" />
          <FilterDropdown
            label="Filter nodes"
            value={nodeFilter}
            onChange={setNodeFilter}
            options={[
              { value: 'all', label: 'All Nodes' },
              { value: 'resource', label: 'Resources Only' },
              { value: 'activity', label: 'Activities Only' },
              { value: 'spof', label: 'SPOFs Only' },
            ]}
          />
        </div>
        <Button size="sm" variant={highlightCritical ? 'primary' : 'secondary'} onClick={() => setHighlightCritical((v) => !v)}>
          {highlightCritical ? 'Showing Critical Paths' : 'Highlight Critical Paths'}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="panel-card overflow-hidden lg:col-span-9 h-[580px]">
          <ReactFlow nodes={nodes} edges={edges} fitView onNodeClick={(_, n) => setSelectedNodeId(n.id)} onPaneClick={() => setSelectedNodeId(null)}>
            <Background color="#283438" gap={22} />
            <Controls />
            <MiniMap nodeColor={() => '#718477'} maskColor="rgba(17,23,25,0.78)" />
          </ReactFlow>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <div className="panel-card p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F4F0E8]">Node Inspector</h3>
            {selectedMeta ? (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-display text-base font-bold text-[#F4F0E8]">{selectedMeta.name}</div>
                  <StatusBadge label={selectedMeta.priority} tone={selectedMeta.priority} />
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#A6A398] mb-1">Depends On ({incoming.length})</div>
                  {incoming.map((d) => (
                    <div key={d.id} className="mb-1 flex items-center justify-between rounded bg-[#171918] px-2 py-1">
                      <span className="truncate">{d.source_name}</span>
                      <button type="button" onClick={() => delDep.mutate(d.id)} className="text-[#A6A398] hover:text-[#B5544B]"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#A6A398] mb-1">Supports ({outgoing.length})</div>
                  {outgoing.map((d) => (
                    <div key={d.id} className="mb-1 flex items-center justify-between rounded bg-[#171918] px-2 py-1">
                      <span className="truncate">{d.target_name} ({Math.round(d.strength * 100)}%)</span>
                      <button type="button" onClick={() => delDep.mutate(d.id)} className="text-[#A6A398] hover:text-[#B5544B]"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#A6A398]">Select any node to inspect upstream dependencies and downstream cascade blast radius.</p>
            )}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); if (srcKey && tgtKey) addDep.mutate(); }} className="panel-card p-4 space-y-2.5 text-xs">
            <h3 className="font-display text-sm font-semibold text-[#F4F0E8]">Add Dependency</h3>
            <select className={inputCls} value={srcKey} onChange={(e) => setSrcKey(e.target.value)}>
              <option value="">Source (provider)…</option>
              {resources.map((r) => <option key={`r-${r.id}`} value={`resource:${r.id}`}>[RES] {r.name}</option>)}
              {activities.map((a) => <option key={`a-${a.id}`} value={`activity:${a.id}`}>[ACT] {a.name}</option>)}
            </select>
            <select className={inputCls} value={tgtKey} onChange={(e) => setTgtKey(e.target.value)}>
              <option value="">Target (dependent)…</option>
              {resources.map((r) => <option key={`r-${r.id}`} value={`resource:${r.id}`}>[RES] {r.name}</option>)}
              {activities.map((a) => <option key={`a-${a.id}`} value={`activity:${a.id}`}>[ACT] {a.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select className={inputCls} value={depType} onChange={(e) => setDepType(e.target.value as typeof depType)}>
                <option value="supports">supports</option>
                <option value="requires">requires</option>
                <option value="precedes">precedes</option>
              </select>
              <input type="number" step="0.05" min="0.05" max="1" className={inputCls} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
            </div>
            <Button type="submit" size="sm" className="w-full" disabled={addDep.isPending}><Plus className="h-3.5 w-3.5" />Create Link</Button>
          </form>
        </div>
      </div>
    </div>
  );
};
