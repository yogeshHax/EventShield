import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus, Trash2 } from 'lucide-react';
import { EventGuard } from '../hooks/useActiveEvent';
import { getErrorMessage, modelApi } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import type { Priority, ResourceCategory, ResourceStatus } from '../types';
import {
  Button,
  ChartCard,
  ConfirmationDialog,
  DataTable,
  Field,
  FilterDropdown,
  LoadingState,
  MetricCard,
  PageHeader,
  ResourceCard,
  SearchInput,
  StatusBadge,
  inputCls,
} from '../components/common/ui';

const CATEGORIES: ResourceCategory[] = [
  'electricity', 'internet', 'water', 'food', 'furniture', 'equipment',
  'staff', 'mentors', 'judges', 'volunteers', 'transportation', 'rooms', 'emergency', 'infrastructure',
];

export const ResourcesPage: React.FC = () => (
  <EventGuard>{(event) => <ResourcesInner eventId={event.id} eventName={event.name} />}</EventGuard>
);

const ResourcesInner: React.FC<{ eventId: number; eventName: string }> = ({ eventId, eventName }) => {
  const qc = useQueryClient();
  const push = useAppStore((s) => s.pushNotification);
  const resQ = useQuery({ queryKey: ['resources', eventId], queryFn: () => modelApi.resources(eventId) });
  const gapsQ = useQuery({ queryKey: ['gaps', eventId], queryFn: () => modelApi.gaps(eventId) });

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [pendingDelete, setPendingDelete] = useState<{ id: number; name: string } | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'equipment' as ResourceCategory,
    unit: 'unit',
    available_quantity: 10,
    required_quantity: 10,
    allocated_quantity: 0,
    priority: 'high' as Priority,
    status: 'operational' as ResourceStatus,
    location: '',
    is_backup: false,
    backup_for: 'electricity' as ResourceCategory,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['resources', eventId] });
    qc.invalidateQueries({ queryKey: ['gaps', eventId] });
    qc.invalidateQueries({ queryKey: ['analytics', eventId] });
    qc.invalidateQueries({ queryKey: ['events'] });
  };

  const addMut = useMutation({
    mutationFn: () => modelApi.createResource(eventId, { ...form, backup_for: form.is_backup ? form.backup_for : null }),
    onSuccess: () => {
      setForm((f) => ({ ...f, name: '', location: '' }));
      invalidate();
      push('Resource added', 'Gap prediction updated.', 'success');
    },
    onError: (e) => push('Error', getErrorMessage(e), 'error'),
  });

  const delMut = useMutation({
    mutationFn: (id: number) => modelApi.deleteResource(eventId, id),
    onSuccess: () => {
      setPendingDelete(null);
      invalidate();
      push('Deleted', 'Resource removed from inventory.', 'info');
    },
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: ResourceStatus }) => modelApi.updateResource(eventId, id, { status }),
    onSuccess: () => invalidate(),
  });

  if (resQ.isLoading || gapsQ.isLoading) return <LoadingState label="Analyzing resource inventory…" />;

  const resources = resQ.data || [];
  const gaps = gapsQ.data!;
  const gapMap = new Map(gaps.items.map((i) => [i.resource_id, i]));

  const filtered = resources.filter((r) => {
    const matchCat = catFilter === 'all' || (catFilter === 'backup' ? r.is_backup : r.category === catFilter);
    const matchQ = r.name.toLowerCase().includes(search.toLowerCase()) || r.location.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        badge="Supply & Capacity Intelligence"
        title={`Resource Manager — ${eventName}`}
        subtitle="Filter, search, track utilisation and backup readiness. Unit totals are strictly grouped per unit."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard index={0} label="Primary Items" value={gaps.totals.primary_items} sub={`${gaps.totals.categories_total} categories`} icon={<Package className="h-4 w-4" />} />
        <MetricCard index={1} label="Mean Coverage" value={`${gaps.totals.sufficiency_percent}%`} sub="Dimensionless avg per category" accent="#718477" />
        <MetricCard index={2} label="Shortage Alerts" value={gaps.totals.items_with_shortage} sub={`${gaps.totals.categories_with_shortage} categories short`} accent={gaps.totals.items_with_shortage > 0 ? '#C9A45C' : '#718477'} />
        <MetricCard index={3} label="Standby Backups" value={gaps.totals.backup_count} sub="Failover ready" accent="#C8794D" />
      </div>

      {/* Unit-safe Totals */}
      <ChartCard title="Unit-Specific Totals" subtitle="Physical units are never mixed together (kW, Mbps, litre, meal, seat, person, kit)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {gaps.unit_totals.map((u) => (
            <div key={u.unit} className="rounded-xl border border-white/[0.08] bg-[#202522] p-3.5 text-xs font-mono tabular-nums">
              <div className="flex items-center justify-between">
                <span className="uppercase font-bold text-[#C8794D]">{u.unit}</span>
                <span className="text-[#718477]">{u.coverage_percent}%</span>
              </div>
              <div className="mt-2 flex justify-between text-[#A6A398]">
                <span>Avail <strong className="text-[#F4F0E8]">{u.available}</strong></span>
                <span>Req <strong className="text-[#F4F0E8]">{u.required}</strong></span>
              </div>
              <div className="mt-1 flex justify-between text-[#A6A398]">
                <span>Alloc <strong className="text-[#F4F0E8]">{u.allocated}</strong></span>
                <span className={u.shortage > 0 ? 'text-[#C9A45C]' : 'text-[#718477]'}>{u.shortage > 0 ? `Gap -${u.shortage}` : 'OK'}</span>
              </div>
            </div>
          ))}
        </div>
      </ChartCard>

      {/* Critical & Shortage Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {resources.filter((r) => (gapMap.get(r.id)?.shortage || 0) > 0 || r.is_backup).slice(0, 4).map((r) => (
          <ResourceCard
            key={r.id}
            name={r.name}
            category={r.category}
            available={r.available_quantity}
            required={gapMap.get(r.id)?.required ?? r.required_quantity}
            unit={r.unit}
            status={r.status}
            isBackup={r.is_backup}
            backupFor={r.backup_for}
            location={r.location}
          />
        ))}
      </div>

      {/* Filter Toolbar + Table */}
      <ChartCard
        title={`Inventory (${filtered.length} of ${resources.length})`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search resource or location…" className="w-52" />
            <FilterDropdown
              label="Filter by category"
              value={catFilter}
              onChange={setCatFilter}
              options={[
                { value: 'all', label: 'All Categories' },
                { value: 'backup', label: 'Backups Only' },
                ...CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
            />
          </div>
        }
      >
        <DataTable headers={['Resource', 'Category', 'Available', 'Required', 'Allocated', 'Gap', 'Status', 'Delete']}>
          {filtered.map((r) => {
            const g = gapMap.get(r.id);
            return (
              <tr key={r.id} className="hover:bg-[#202522]">
                <td className="py-2.5 pr-3">
                  <div className="font-medium text-[#F4F0E8]">
                    {r.name}
                    {r.is_backup && <span className="ml-1.5 rounded bg-[#C8794D]/20 px-1.5 py-0.5 font-mono text-[9px] text-[#C8794D]">BACKUP</span>}
                  </div>
                  <div className="text-[10px] text-[#A6A398]">{r.location || 'Venue'} · {r.priority}</div>
                </td>
                <td className="py-2.5 pr-3 font-mono text-[#A6A398]">{r.category}</td>
                <td className="py-2.5 pr-3 font-mono text-[#F4F0E8] tabular-nums">{r.available_quantity} {r.unit}</td>
                <td className="py-2.5 pr-3 font-mono text-[#A6A398] tabular-nums">{r.is_backup ? '—' : `${g?.required ?? r.required_quantity} ${r.unit}`}</td>
                <td className="py-2.5 pr-3 font-mono text-[#A6A398] tabular-nums">{r.allocated_quantity} {r.unit}</td>
                <td className="py-2.5 pr-3">
                  {r.is_backup ? (
                    <StatusBadge label={`for ${r.backup_for}`} tone="recovery" dot={false} />
                  ) : g && g.shortage > 0 ? (
                    <StatusBadge label={`-${g.shortage} ${r.unit}`} tone="shortage" />
                  ) : (
                    <StatusBadge label="OK" tone="operational" />
                  )}
                </td>
                <td className="py-2.5 pr-3">
                  <select
                    value={r.status}
                    onChange={(e) => statusMut.mutate({ id: r.id, status: e.target.value as ResourceStatus })}
                    className="rounded-md border border-white/[0.1] bg-[#171918] px-2 py-1 text-[11px] text-[#F4F0E8]"
                  >
                    {['operational', 'standby', 'degraded', 'failed'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td className="py-2.5 text-right">
                  <button type="button" onClick={() => setPendingDelete({ id: r.id, name: r.name })} className="text-[#A6A398] hover:text-[#B5544B]" aria-label={`Delete ${r.name}`}>
                    <Trash2 className="h-4 w-4 inline" />
                  </button>
                </td>
              </tr>
            );
          })}
        </DataTable>
      </ChartCard>

      {/* Add Resource */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (form.name.trim().length >= 2) addMut.mutate();
        }}
        className="panel-card p-5 space-y-4"
      >
        <h2 className="font-display text-base font-semibold text-[#F4F0E8]">Add Resource or Backup</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Name"><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Portable Generator 2" /></Field>
          <Field label="Category">
            <select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as ResourceCategory })}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Unit"><input className={inputCls} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
          <Field label="Location"><input className={inputCls} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
          <Field label="Available"><input type="number" className={inputCls} value={form.available_quantity} onChange={(e) => setForm({ ...form, available_quantity: Number(e.target.value) })} /></Field>
          <Field label="Required"><input type="number" className={inputCls} value={form.required_quantity} onChange={(e) => setForm({ ...form, required_quantity: Number(e.target.value) })} /></Field>
          <Field label="Allocated"><input type="number" className={inputCls} value={form.allocated_quantity} onChange={(e) => setForm({ ...form, allocated_quantity: Number(e.target.value) })} /></Field>
          <Field label="Priority">
            <select className={inputCls} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}>
              {['critical', 'high', 'medium', 'low'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-[#F4F0E8]">
              <input type="checkbox" className="accent-[#C8794D]" checked={form.is_backup} onChange={(e) => setForm({ ...form, is_backup: e.target.checked })} />
              Standby backup
            </label>
            {form.is_backup && (
              <select className="rounded-lg border border-white/[0.1] bg-[#171918] px-2.5 py-1 text-xs text-[#F4F0E8]" value={form.backup_for} onChange={(e) => setForm({ ...form, backup_for: e.target.value as ResourceCategory })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>Covers: {c}</option>)}
              </select>
            )}
          </div>
          <Button type="submit" disabled={addMut.isPending}><Plus className="h-4 w-4" />Add Resource</Button>
        </div>
      </form>

      <ConfirmationDialog
        open={Boolean(pendingDelete)}
        title="Delete resource?"
        description={`Remove "${pendingDelete?.name}" and its dependency links? This cannot be undone.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && delMut.mutate(pendingDelete.id)}
      />
    </div>
  );
};
