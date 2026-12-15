import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { cn } from '@project/components/lib/utils';
import { FileCheck2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@project/components/ui/dialog';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { Switch } from '@project/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@project/components/ui/alert-dialog';
import {
  RouteError,
  PageHeader,
  PageSkeleton,
  Pill,
  RouteMonthNav,
  SearchInput,
  Segmented,
  SortableHeader,
  Stat,
  Toolbar,
  type SortState,
} from '../../components/bits';
import { monthQuery, useMonthRota, useRosterMutation, visualLayoutQuery } from '../../lib/queries';
import {
  unclassifiedRuns,
  monthDays,
  monthEnd,
  monthLabel,
  monthStart,
  shortDate,
  sortStaff,
  todayIso,
  type Rota,
} from '../../lib/rota';
import { deleteSick, saveSick } from '../../lib/roster.functions';
import { EVIDENCE, SICK_STATUSES, type SickEp } from '../../lib/types';
import { sumDaysByStatus } from '../../lib/leave';
import { bradford, sickDaysUsed, sickSpells, sickTierForDay } from '../../lib/sick-tier';
import { AwayBlocks } from '../../components/away-blocks';

export const Route = createFileRoute('/_app/sick')({
  validateSearch: z.object({
    view: z.enum(['blocks', 'sickness']).optional(),
    month: z.string().optional(),
    status: z.string().optional(),
    evidence: z.string().optional(),
    q: z.string().optional(),
  }),
  loaderDeps: ({ search }) => ({ ym: search.month ?? todayIso().slice(0, 7) }),
  loader: ({ context, deps }) => context.queryClient.query(monthQuery(deps.ym)),
  head: () => ({ meta: [{ title: 'Absence Log · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: SickPage,
});

type Draft = {
  id?: string;
  staffId: string;
  fromDate: string;
  toDate: string;
  status: (typeof SICK_STATUSES)[number];
  evidence: (typeof EVIDENCE)[number];
  note: string;
  markSchedule: boolean;
};
type SickSortKey = 'name' | 'fromDate' | 'toDate' | 'totalDays' | 'status' | 'evidence';

function SickPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const ym = search.month ?? todayIso().slice(0, 7);
  const view = search.view === 'blocks' ? 'blocks' : 'sickness';
  const statusFilter = search.status ?? 'All';
  const evidenceFilter = search.evidence ?? 'All';
  const q = search.q ?? '';
  const [sort, setSort] = useState<SortState<SickSortKey>>(null);

  const { rota, data } = useMonthRota(ym);
  const { data: visualLayout } = useQuery(visualLayoutQuery('absence-log'));
  const visualBlocks = visualLayout?.blocks ?? ['summary', 'year', 'alerts', 'filters', 'episodes'];
  const [draft, setDraft] = useState<Draft | null>(null);
  const eps = useMemo(
    () => data.sick.filter(e => e.fromDate <= monthEnd(ym) && e.toDate >= monthStart(ym)),
    [data.sick, ym],
  );
  const name = (id: string) => data.staff.find(s => s.id === id)?.name ?? 'Unknown';
  const runs = unclassifiedRuns(rota, monthDays(ym));
  const unclassifiedDays = runs.reduce((a, r) => a + monthDays(ym).filter(d => d >= r.from && d <= r.to).length, 0);
  const remove = useRosterMutation((id: string) => deleteSick({ data: { id } }), 'Episode removed');
  const count = (st: string) => sumDaysByStatus(eps, st);
  // Article 31 works on the leave YEAR, not the month: whoever has left the 15 full-pay days is heading into
  // half pay, which is a fact the person and their manager should see before the next absence.
  // Spells, not only days: three separate absences matter more than one long one, and Bradford (spells^2
  // x days) is the weighting managers actually act on. 100 is the usual trigger.
  const yearRows = useMemo(() => {
    const year = ym.slice(0, 4);
    const ids = new Set(data.sick.filter(e => e.toDate.startsWith(year) || e.fromDate.startsWith(year)).map(e => e.staffId));
    return [...ids]
      .map(id => {
        const days = sickDaysUsed(data.sick, id, year);
        const spells = sickSpells(data.sick, id, year);
        return { id, name: name(id), days, spells, bradford: bradford(spells, days) };
      })
      .sort((a, b) => b.bradford - a.bradford);
  }, [data.sick, ym]);

  const bands = useMemo(() => {
    const seen = new Map<string, { used: number; tier: string }>();
    for (const e of eps) {
      if (seen.has(e.staffId)) continue;
      const used = sickDaysUsed(data.sick, e.staffId, e.toDate.slice(0, 4));
      seen.set(e.staffId, { used, tier: sickTierForDay(used) });
    }
    return [...seen.entries()].filter(([, x]) => x.used > 15).map(([id, x]) => ({ name: name(id), ...x }));
  }, [eps, data.sick]);
  const open = (e?: SickEp) =>
    setDraft(
      e
        ? {
            id: e.id,
            staffId: e.staffId,
            fromDate: e.fromDate,
            toDate: e.toDate,
            status: e.status as Draft['status'],
            evidence: (e.evidence || 'Awaiting evidence') as Draft['evidence'],
            note: e.note,
            markSchedule: false,
          }
        : {
            staffId: '',
            fromDate: monthStart(ym),
            toDate: monthStart(ym),
            status: 'Pending',
            evidence: 'Awaiting evidence',
            note: '',
            markSchedule: true,
          },
    );

  const setSearch = (patch: Partial<typeof search>) =>
    navigate({ to: '.', search: prev => ({ ...prev, ...patch }), replace: true });

  const visibleEps = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = eps.filter(e => {
      if (statusFilter !== 'All' && e.status !== statusFilter) return false;
      if (evidenceFilter !== 'All' && (e.evidence || 'Awaiting evidence') !== evidenceFilter) return false;
      if (query) {
        const sName = (data.staff.find(s => s.id === e.staffId)?.name ?? '').toLowerCase();
        if (!sName.includes(query) && !e.note.toLowerCase().includes(query)) return false;
      }
      return true;
    });
    if (!sort) return filtered;
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === 'name') {
        const an = data.staff.find(s => s.id === a.staffId)?.name ?? '';
        const bn = data.staff.find(s => s.id === b.staffId)?.name ?? '';
        return an.localeCompare(bn) * mul;
      }
      if (sort.key === 'totalDays') return (a.totalDays - b.totalDays) * mul;
      return (a[sort.key] ?? '').localeCompare(b[sort.key] ?? '') * mul;
    });
  }, [eps, statusFilter, evidenceFilter, q, sort, data.staff]);

  const hasFilters = statusFilter !== 'All' || evidenceFilter !== 'All' || q.trim() !== '' || sort !== null;

  const setView = (v: 'blocks' | 'sickness') => navigate({ to: '/sick', search: prev => ({ ...prev, view: v }) });
  const viewSwitch = (
    <Segmented
      options={[
        { value: 'blocks', label: 'Blocks' },
        { value: 'sickness', label: 'Sickness' },
      ]}
      value={view}
      onChange={setView}
    />
  );

  // The two halves have different scope: a block ignores the month, so the month picker, the stats and the
  // status filters belong to the sickness view only.
  if (view === 'blocks') {
    return (
      <div>
        <PageHeader
          title="Absence Log"
          subtitle="Maternity and parental blocks. Auto-schedule never drafts anyone inside one, and a block wins over the grid."
          nav={viewSwitch}
        />
        <AwayBlocks staff={sortStaff(rota.allStaff.filter(s => s.active || s.absenceKind))} />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Absence Log"
        subtitle="One row per sickness episode per calendar month. Record status and evidence only - never the medical reason."
        nav={
          <div className="flex items-center gap-1.5">
            {viewSwitch}
            <RouteMonthNav ym={ym} />
          </div>
        }
        actions={
          <>
            <Button className="h-9 rounded-full px-3.5 text-xs font-normal" onClick={() => open()}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Log episode
            </Button>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-foh-element="summary" style={{ order: visualBlocks.indexOf('summary') }}>
        <Stat label="Justified days" value={count('Justified')} tone="good" />
        <Stat label="Unjustified days" value={count('Unjustified')} tone={count('Unjustified') ? 'bad' : undefined} />
        <Stat label="Pending days" value={count('Pending')} tone={count('Pending') ? 'warn' : undefined} />
        <Stat
          label="Unclassified sick days"
          value={unclassifiedDays}
          hint="Sick on schedule, not on the log"
          tone={unclassifiedDays ? 'bad' : 'good'}
        />
      </div>
      {yearRows.length > 0 && (
        <div className="mb-4 overflow-x-auto rounded-lg border border-border bg-card" data-foh-element="year" style={{ order: visualBlocks.indexOf('year') }}>
          <div className="border-b border-border px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {ym.slice(0, 4)} to date - spells, days and Bradford
          </div>
          <table className="w-full min-w-[520px] text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3.5 py-1 text-left font-semibold">Name</th>
                <th className="px-2 py-1 text-right font-semibold" title="Separate absences">
                  Spells
                </th>
                <th className="px-2 py-1 text-right font-semibold">Days</th>
                <th
                  className="px-3.5 py-1 text-right font-semibold"
                  title="Spells squared x days - 100 is the usual trigger"
                >
                  Bradford
                </th>
              </tr>
            </thead>
            <tbody>
              {yearRows.map(r => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3.5 py-1 font-semibold">{r.name}</td>
                  <td className="px-2 py-1 text-right font-mono tabular-nums">{r.spells}</td>
                  <td className="px-2 py-1 text-right font-mono tabular-nums">{r.days}</td>
                  <td
                    className={cn(
                      'px-3.5 py-1 text-right font-mono tabular-nums',
                      r.bradford >= 100 && 'font-semibold text-destructive',
                    )}
                  >
                    {r.bradford}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {bands.length > 0 && (
        <div data-foh-element="alerts" className="mb-4 rounded-lg border border-warning-border bg-warning-subtle p-3.5 dark:bg-warning/10" style={{ order: visualBlocks.indexOf('alerts') }}>
          <div className="mb-1 text-xs font-semibold text-warning">Past the 15 full-pay days this leave year (Art. 31)</div>
          <div className="flex flex-wrap gap-1.5 text-xs text-warning">
            {bands.map(b => (
              <span key={b.name} className="rounded-full border border-warning-border px-2 py-0.5">
                {b.name} · {b.used}/90 · {b.tier.toLowerCase()}
              </span>
            ))}
          </div>
        </div>
      )}
      {runs.length > 0 && (
        <div data-foh-element="alerts" className="mb-4 rounded-lg border border-destructive/30 bg-card p-3.5" style={{ order: visualBlocks.indexOf('alerts') }}>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-destructive">
            Sick days on the roster not yet classified
          </div>
          <div className="flex flex-wrap gap-1.5">
            {runs.map(r => (
              <button
                key={r.staffId + r.from}
                onClick={() =>
                  setDraft({
                    staffId: r.staffId,
                    fromDate: r.from,
                    toDate: r.to,
                    status: 'Pending',
                    evidence: 'Awaiting evidence',
                    note: 'Added from the Schedule.',
                    markSchedule: false,
                  })
                }
                className="rounded-full border border-border bg-background px-3 py-1 text-xs hover:border-primary"
              >
                <span className="font-semibold">{name(r.staffId)}</span> · {shortDate(r.from)}
                {r.to !== r.from && ` → ${shortDate(r.to)}`} · <span className="font-semibold text-primary">Classify</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <Toolbar data-foh-element="filters" style={{ order: visualBlocks.indexOf('filters') }}>
        <div className="flex h-9 items-center rounded-full border border-border bg-card p-0.5">
          {(['All', ...SICK_STATUSES] as const).map(st => (
            <button
              key={st}
              type="button"
              aria-pressed={statusFilter === st}
              onClick={() => setSearch({ status: st === 'All' ? undefined : st })}
              className={`rounded-full px-3 py-1 text-xs font-normal transition-colors ${
                statusFilter === st ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
        <Select value={evidenceFilter} onValueChange={v => setSearch({ evidence: v === 'All' ? undefined : v })}>
          <SelectTrigger className="h-9 w-44 rounded-full text-xs font-normal" aria-label="All evidence">
            <SelectValue placeholder="All evidence" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All evidence</SelectItem>
            {EVIDENCE.map(ev => (
              <SelectItem key={ev} value={ev}>
                {ev}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <SearchInput value={q} onChange={v => setSearch({ q: v || undefined })} placeholder="Search staff or note…" />
        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSort(null);
              setSearch({ status: undefined, evidence: undefined, q: undefined });
            }}
            className="h-9 rounded-full px-3 text-xs font-normal text-primary hover:bg-primary/5"
          >
            Reset ({visibleEps.length}/{eps.length})
          </Button>
        )}
      </Toolbar>

      <div data-foh-element="episodes" className="overflow-auto rounded-lg border border-border bg-card" style={{ order: visualBlocks.indexOf('episodes') }}>
        <table className="w-full text-xs">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <SortableHeader
                label="Name"
                sortKey="name"
                sort={sort}
                onSort={setSort}
                defaultDir="asc"
                align="left"
                className="px-3"
              />
              <SortableHeader label="From" sortKey="fromDate" sort={sort} onSort={setSort} align="left" />
              <SortableHeader label="To" sortKey="toDate" sort={sort} onSort={setSort} align="left" />
              <th className="px-2 py-2 font-semibold">Month</th>
              <SortableHeader label="Days" sortKey="totalDays" sort={sort} onSort={setSort} align="left" />
              <th className="px-2 py-2 font-semibold">Year</th>
              <SortableHeader label="Status" sortKey="status" sort={sort} onSort={setSort} defaultDir="asc" align="left" />
              <SortableHeader
                label="Evidence"
                sortKey="evidence"
                sort={sort}
                onSort={setSort}
                defaultDir="asc"
                align="left"
              />
              <th className="px-2 py-2 font-semibold">Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visibleEps.map(e => (
              <tr key={e.id} className="border-t border-border hover:bg-muted/20">
                <td className="px-3 py-1.5 font-semibold">{name(e.staffId)}</td>
                <td>{shortDate(e.fromDate)}</td>
                <td>{shortDate(e.toDate)}</td>
                <td className="text-muted-foreground">{e.month}</td>
                <td className="font-mono tabular-nums">{e.totalDays}</td>
                <td className="whitespace-nowrap text-muted-foreground">
                  {sickDaysUsed(data.sick, e.staffId, e.toDate.slice(0, 4))}/90 ·{' '}
                  {sickTierForDay(sickDaysUsed(data.sick, e.staffId, e.toDate.slice(0, 4))).toLowerCase()}
                </td>
                <td>
                  <Pill tone={e.status === 'Justified' ? 'good' : e.status === 'Unjustified' ? 'bad' : 'warn'}>
                    {e.status}
                  </Pill>
                </td>
                <td>
                  {e.evidence}
                  {e.certificates.map(c => (
                    <a
                      key={c.url}
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-1 inline-flex text-primary"
                      title={c.filename}
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                    </a>
                  ))}
                </td>
                <td className="max-w-[220px] truncate text-muted-foreground" title={e.note}>
                  {e.note}
                </td>
                <td className="whitespace-nowrap pr-2 text-right">
                  <Button
                    aria-label="Edit this sick episode"
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9 rounded-full"
                    onClick={() => open(e)}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        aria-label="Delete this sick episode"
                        size="icon"
                        variant="ghost"
                        className="h-9 w-9 rounded-full"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="rounded-lg">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete this sick episode?</AlertDialogTitle>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
                        <AlertDialogAction className="rounded-full" onClick={() => remove.mutate(e.id)}>
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </td>
              </tr>
            ))}
            {visibleEps.length === 0 && (
              <tr>
                <td colSpan={10} className="p-6 text-center text-muted-foreground">
                  {eps.length === 0
                    ? `No sick episodes in ${monthLabel(ym)}.`
                    : 'No sick episodes match the current filters.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {draft && <SickDialog draft={draft} rota={rota} onClose={() => setDraft(null)} />}
    </div>
  );
}

function SickDialog({ draft, rota, onClose }: { draft: Draft; rota: Rota; onClose: () => void }) {
  const [d, setD] = useState(draft);
  const save = useRosterMutation(
    () => saveSick({ data: { ...d, staffName: rota.data.staff.find(s => s.id === d.staffId)?.name ?? '' } }),
    'Sick episode saved',
  );
  const crosses = d.fromDate.slice(0, 7) !== d.toDate.slice(0, 7);
  const valid = d.staffId && d.fromDate && d.toDate && d.toDate >= d.fromDate;
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>{d.id ? 'Edit' : 'Log'} sick episode</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Staff member</Label>
            <Select value={d.staffId} onValueChange={v => setD({ ...d, staffId: v })}>
              <SelectTrigger className="h-9" aria-label="Choose…">
                <SelectValue placeholder="Choose…" />
              </SelectTrigger>
              <SelectContent>
                {sortStaff(rota.staff).map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-xs">From</Label>
              <input
                type="date"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
                value={d.fromDate}
                onChange={e => setD({ ...d, fromDate: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">To</Label>
              <input
                type="date"
                className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
                value={d.toDate}
                onChange={e => setD({ ...d, toDate: e.target.value })}
              />
            </div>
          </div>
          {d.toDate < d.fromDate && (
            <p className="text-xs text-destructive">The To date must be on or after the From date.</p>
          )}
          {crosses && (
            <p className="rounded-lg bg-warning-subtle p-2 text-xs text-warning">
              This episode crosses a month end - it will be saved as one row per calendar month.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-xs">Status</Label>
              <Select value={d.status} onValueChange={v => setD({ ...d, status: v as Draft['status'] })}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SICK_STATUSES.map(s => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Evidence</Label>
              <Select value={d.evidence} onValueChange={v => setD({ ...d, evidence: v as Draft['evidence'] })}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EVIDENCE.map(s => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Note (no medical details)</Label>
            <Textarea value={d.note} onChange={e => setD({ ...d, note: e.target.value })} rows={2} />
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={d.markSchedule} onCheckedChange={v => setD({ ...d, markSchedule: v })} />
            <Label className="text-xs font-normal">Also mark these days as Sick on the schedule</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-9 rounded-full text-xs" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full text-xs"
            disabled={!valid || save.isPending}
            title={!valid ? 'Choose staff, dates and status first' : undefined}
            onClick={() => save.mutate(undefined, { onSuccess: onClose })}
          >
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
