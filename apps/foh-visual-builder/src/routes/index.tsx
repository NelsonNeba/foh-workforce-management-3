import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ExternalLink, GripVertical, Monitor, RotateCcw, Save, Smartphone, Tablet } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { toast } from 'sonner';
import { getDayBoardLayout, saveDayBoardLayout } from '../lib/layout.functions';
import { cn } from '@project/components/lib/utils';

const query = { queryKey: ['visual-layout', 'day-board'], queryFn: () => getDayBoardLayout() };
const ORIGINAL = ['approvals', 'stats', 'coverage', 'filters', 'staff', 'legend'] as const;
type BlockId = (typeof ORIGINAL)[number];
const BLOCKS: Record<BlockId, { title: string; description: string; kind: string }> = {
  approvals: { title: 'Approvals inbox', description: 'Pending leave and shift requests', kind: 'REQUESTS' },
  stats: { title: 'Staffing summary', description: 'On duty · gap · managers · hours', kind: '4 LIVE METRICS' },
  coverage: { title: 'Hourly coverage', description: 'Staffing through the day, with gaps called out', kind: 'COVERAGE' },
  filters: { title: 'Team and shift filters', description: 'Filter the staff list by group and shift', kind: 'FILTERS' },
  staff: { title: 'Staff roster', description: 'Today’s shifts, roles, warnings and notes', kind: '20 STAFF' },
  legend: { title: 'Roster rule key', description: 'Rest, weekly cap and consecutive-day markers', kind: 'KEY' },
};
const DEVICE = { phone: 375, tablet: 768, desktop: 1024 } as const;
type Device = keyof typeof DEVICE;

export const Route = createFileRoute('/')({
  head: () => ({ meta: [{ title: 'FOH Visual Builder' }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(query),
  component: BuilderPage,
});

function moveItem(items: BlockId[], from: number, to: number) {
  if (to < 0 || to >= items.length || from === to) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function BuilderPage() {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(query);
  const [saved, setSaved] = useState<BlockId[]>(data.blocks as BlockId[]);
  const [draft, setDraft] = useState<BlockId[]>(data.blocks as BlockId[]);
  const [device, setDevice] = useState<Device>('phone');
  const [dragging, setDragging] = useState<BlockId | null>(null);
  const dirty = draft.join('|') !== saved.join('|');
  const save = useMutation({
    mutationFn: () => saveDayBoardLayout({ data: { version: 1, blocks: draft } }),
    onSuccess: async () => {
      setSaved(draft);
      await qc.invalidateQueries({ queryKey: ['visual-layout', 'day-board'] });
      toast.success('Day Board layout saved to D3 FOH');
    },
    onError: error => toast.error(error.message || 'Could not save the layout'),
  });
  const liveUrl = 'https://emg2lpskct.zite.so/daily';
  const orderLabels = useMemo(() => draft.map((id, index) => String(index + 1) + '. ' + BLOCKS[id].title).join(' · '), [draft]);
  function reorder(from: BlockId, to: BlockId) {
    setDraft(current => moveItem(current, current.indexOf(from), current.indexOf(to)));
  }

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-950">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-slate-950 text-xs font-bold text-white">F</div>
            <div className="min-w-0"><div className="truncate text-sm font-semibold">FOH Visual Builder</div><div className="hidden text-[11px] text-slate-500 sm:block">Connected to D3 FOH Roster</div></div>
            <span className="hidden rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 sm:inline-flex">● LIVE CONNECTION</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a href={liveUrl} target="_blank" rel="noreferrer" className="hidden items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 sm:flex">Open app <ExternalLink className="h-3.5 w-3.5" /></a>
            <Button variant="outline" className="h-9 rounded-full" disabled={!dirty || save.isPending} onClick={() => save.mutate()}><Save className="mr-1.5 h-3.5 w-3.5" />{save.isPending ? 'Saving…' : 'Save to D3 FOH'}</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto grid max-w-[1600px] gap-4 p-3 md:p-5 xl:grid-cols-[260px_minmax(0,1fr)_280px]">
        <aside className="order-2 rounded-2xl border border-slate-200 bg-white p-4 xl:order-1">
          <div className="mb-4"><div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Pages</div><button className="mt-3 flex w-full items-center justify-between rounded-xl bg-slate-950 px-3 py-3 text-left text-sm font-medium text-white"><span>☷ &nbsp; Day Board</span><span>⌄</span></button><div className="mt-2 rounded-xl px-3 py-3 text-sm text-slate-400">▦ &nbsp; Schedule <span className="ml-1 text-[10px]">NEXT</span></div><p className="mt-3 text-xs leading-5 text-slate-500">Day Board editing is connected. More screens can be added to this visual canvas.</p></div>
          <div className="border-t border-slate-100 pt-4"><div className="mb-3 flex items-center justify-between"><div><div className="text-sm font-semibold">Canvas sections</div><div className="mt-0.5 text-[11px] text-slate-500">Drag to reorder</div></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] text-slate-500">{draft.length}</span></div>
            <div className="space-y-1.5">{draft.map((id, index) => <div key={id} draggable onDragStart={() => setDragging(id)} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (dragging) reorder(dragging, id); setDragging(null); }} onDragEnd={() => setDragging(null)} className={cn('group flex items-center gap-2 rounded-xl border px-2 py-2.5 transition-colors', dragging === id ? 'border-blue-400 bg-blue-50' : 'border-transparent hover:border-slate-200 hover:bg-slate-50')}><GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400" /><span className="min-w-0 flex-1 truncate text-xs font-medium">{BLOCKS[id].title}</span><button aria-label={'Move ' + BLOCKS[id].title + ' up'} disabled={index === 0} onClick={() => setDraft(moveItem(draft, index, index - 1))} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-25"><ArrowUp className="h-3.5 w-3.5" /></button><button aria-label={'Move ' + BLOCKS[id].title + ' down'} disabled={index === draft.length - 1} onClick={() => setDraft(moveItem(draft, index, index + 1))} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-25"><ArrowDown className="h-3.5 w-3.5" /></button></div>)}</div>
          </div>
          <button onClick={() => setDraft([...ORIGINAL])} disabled={!dirty} className="mt-4 flex items-center gap-2 rounded-full px-2 py-2 text-xs text-slate-500 hover:bg-slate-100 disabled:opacity-40"><RotateCcw className="h-3.5 w-3.5" />Restore original order</button>
        </aside>
        <section className="order-1 min-w-0 rounded-2xl border border-slate-200 bg-[#e9edf2] p-3 md:p-5 xl:order-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><div className="text-sm font-semibold">Page canvas</div><div className="mt-0.5 max-w-full truncate text-[11px] text-slate-500">D3 FOH Roster / Day Board</div></div><div className="flex rounded-full border border-slate-200 bg-white p-1">{(['phone', 'tablet', 'desktop'] as Device[]).map(d => { const Icon = d === 'phone' ? Smartphone : d === 'tablet' ? Tablet : Monitor; return <button key={d} onClick={() => setDevice(d)} aria-pressed={device === d} title={d} className={cn('grid h-8 w-9 place-items-center rounded-full', device === d ? 'bg-slate-950 text-white' : 'text-slate-500 hover:bg-slate-100')}><Icon className="h-4 w-4" /></button>; })}</div></div>
          <div className="mx-auto transition-[width] duration-300" style={{ maxWidth: DEVICE[device] }}><div className={cn('overflow-hidden border border-slate-300 bg-[#f5f6f8] shadow-xl', device === 'phone' ? 'rounded-[26px]' : 'rounded-xl')}><div className="flex h-8 items-center justify-between bg-slate-950 px-3 text-[9px] font-medium text-white"><span>9:41</span><span>One Life · FOH Roster</span><span>•••</span></div><div className="border-b border-white/10 bg-slate-950 px-3 py-2 text-xs font-semibold text-white">Day Board <span className="float-right text-blue-300">◐</span></div><div className="space-y-2 p-3">{draft.map(id => <PreviewBlock key={id} id={id} />)}</div><div className="h-3 bg-slate-950" /></div></div>
          <div className="mt-3 text-center text-[10px] text-slate-500">Preview width {DEVICE[device]}px · {dirty ? 'Unsaved draft' : 'Saved layout'} · Changes apply when saved</div>
        </section>
        <aside className="order-3 rounded-2xl border border-slate-200 bg-white p-4"><div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Properties</div><div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-3"><div className="flex items-center gap-2 text-xs font-semibold text-blue-900"><Check className="h-4 w-4" />Connected app</div><p className="mt-2 text-xs leading-5 text-blue-900/75">D3 FOH reads this saved layout from the shared workspace. Saving here updates the app’s Day Board section order.</p></div><div className="mt-4 text-[11px] font-medium text-slate-500">CURRENT SECTION ORDER</div><p className="mt-2 text-xs leading-5 text-slate-700">{orderLabels}</p><a href={liveUrl} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-2 rounded-full border border-slate-200 px-3 py-2.5 text-xs font-semibold hover:bg-slate-50">Preview live app <ExternalLink className="h-3.5 w-3.5" /></a><p className="mt-3 text-[10px] leading-4 text-slate-400">The canvas shows real supported sections. Data remains live in D3 FOH; preview values are examples.</p></aside>
      </main>
      <footer className="mx-auto max-w-[1600px] px-5 pb-5 text-[10px] text-slate-400">FOH Visual Builder · D3 workspace · saves layout configuration directly to the shared roster app</footer>
    </div>
  );
}

function PreviewBlock({ id }: { id: BlockId }) {
  const meta = BLOCKS[id];
  return <div className="rounded-lg border border-slate-200 bg-white p-2.5"><div className="mb-1 flex items-center justify-between"><div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">{meta.kind}</div><GripVertical className="h-3 w-3 text-slate-300" /></div><div className="text-[11px] font-semibold text-slate-800">{meta.title}</div><div className="mt-1 text-[9px] text-slate-500">{meta.description}</div>{id === 'stats' && <div className="mt-2 grid grid-cols-4 gap-1">{['20', '10', '4', '220'].map((n, i) => <div key={i} className="rounded bg-slate-100 py-1 text-center text-[9px] font-semibold">{n}</div>)}</div>}</div>;
}
