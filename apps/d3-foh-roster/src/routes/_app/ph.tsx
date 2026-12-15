import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@project/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { cn } from '@project/components/lib/utils';
import {
  RouteError,
  DeptGroupTabs,
  PageHeader,
  PageSkeleton,
  Pill,
  RouteMonthNav,
  SearchInput,
  ShiftChip,
  SortableHeader,
  Stat,
  type SortState,
  ConfirmButton,
} from '../../components/bits';
import { monthQuery, useMonthRota, useRosterMutation, visualLayoutQuery } from '../../lib/queries';
import { groupMatches, shortDate, sortStaff, todayIso, type Rota } from '../../lib/rota';
import {
  deleteHoliday,
  deleteLieu,
  importHolidays,
  importHolidaysFromCountry,
  saveHoliday,
  saveLieu,
} from '../../lib/roster.functions';
import { DEPT_GROUP_FILTERS, LIEU_TYPES } from '../../lib/types';

export const Route = createFileRoute('/_app/ph')({
  validateSearch: z.object({
    month: z.string().optional(),
    filter: z.enum(DEPT_GROUP_FILTERS).optional(),
    status: z.string().optional(),
    q: z.string().optional(),
    logType: z.string().optional(),
    logStaff: z.string().optional(),
  }),
  loaderDeps: ({ search }) => ({ ym: search.month ?? todayIso().slice(0, 7) }),
  loader: ({ context, deps }) => context.queryClient.query(monthQuery(deps.ym)),
  head: () => ({ meta: [{ title: 'PH Tracker · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: PhPage,
});

type BalanceSortKey = 'name' | 'phWorked' | 'earned' | 'bf' | 'adjust' | 'taken' | 'balance';

function PhPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const ym = search.month ?? todayIso().slice(0, 7);
  const filter = search.filter ?? 'All';
  const statusFilter = search.status ?? 'All';
  const q = search.q ?? '';
  const logType = search.logType ?? 'All';
  const logStaff = search.logStaff ?? 'All';
  const [sort, setSort] = useState<SortState<BalanceSortKey>>(null);

  const { rota, data } = useMonthRota(ym);
  const { data: visualLayout } = useQuery(visualLayoutQuery('ph-ledger'));
  const visualBlocks = visualLayout?.blocks ?? ['summary', 'holidays', 'filters', 'balances', 'ledger'];
  const [lieuOpen, setLieuOpen] = useState(false);
  const staff = sortStaff(rota.staff);
  const rows = useMemo(() => staff.map(s => ({ s, l: rota.lieu(s.id) })), [staff, rota]);
  const hCode = new Map(data.holidayEntries.map(e => [`${e.staffId}|${e.date}`, e.code]));
  const alert = data.settings.phLieuAlert;
  const total = (k: 'phWorked' | 'earned' | 'taken' | 'balance') => rows.reduce((a, r) => a + r.l[k], 0);
  const removeLieu = useRosterMutation((id: string) => deleteLieu({ data: { id } }), 'Ledger row removed');

  const setSearch = (patch: Partial<typeof search>) =>
    navigate({ to: '.', search: prev => ({ ...prev, ...patch }), replace: true });

  const statusOf = (bal: number) => (bal > alert ? 'Schedule lieu' : bal < 0 ? 'Negative' : bal > 0 ? 'Lieu owed' : 'Clear');

  const visibleRows = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = rows.filter(({ s, l }) => {
      if (!groupMatches(s, filter)) return false;
      if (statusFilter !== 'All' && statusOf(l.balance) !== statusFilter) return false;
      if (query && !s.name.toLowerCase().includes(query) && !s.department.toLowerCase().includes(query)) return false;
      return true;
    });
    if (!sort) return filtered;
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === 'name') return a.s.name.localeCompare(b.s.name) * mul;
      return (a.l[sort.key] - b.l[sort.key]) * mul;
    });
  }, [rows, filter, statusFilter, q, sort, alert]);

  const visibleLog = useMemo(() => {
    return [...data.lieu]
      .filter(l => {
        if (logType !== 'All' && l.type !== logType) return false;
        if (logStaff !== 'All' && l.staffId !== logStaff) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.lieu, logType, logStaff]);

  const hasFilters = filter !== 'All' || statusFilter !== 'All' || q.trim() !== '' || sort !== null;

  return (
    <div className="flex flex-col">
      <PageHeader
        title="PH & Lieu Ledger"
        subtitle={`Working a public holiday earns ${data.settings.phLieuRate.toFixed(1)} day in lieu. Balance = b/f + earned + adjustments − taken.`}
        nav={<RouteMonthNav ym={ym} />}
        actions={
          <>
            <Button className="h-9 rounded-full px-5 text-xs font-normal" onClick={() => setLieuOpen(true)}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Ledger entry
            </Button>
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-5" data-foh-element="summary" style={{ order: visualBlocks.indexOf('summary') }}>
        <Stat label="PH days on calendar" value={data.holidays.length} />
        <Stat label="PH worked (staff-days)" value={total('phWorked')} />
        <Stat label="Lieu earned" value={total('earned').toFixed(1)} />
        <Stat label="Lieu taken" value={total('taken').toFixed(1)} />
        <Stat
          label={`Staff over ${alert.toFixed(1)} days`}
          value={rows.filter(r => r.l.balance > alert).length}
          tone={rows.some(r => r.l.balance > alert) ? 'bad' : 'good'}
        />
      </div>
      <div data-foh-element="holidays" style={{ order: visualBlocks.indexOf('holidays') }}><HolidayCalendar rota={rota} /></div>

      {/* Unified Department/Group & Search Toolbar */}
      <div className="mb-5 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card p-3" data-foh-element="filters" style={{ order: visualBlocks.indexOf('filters') }}>
        <DeptGroupTabs value={filter} onChange={v => setSearch({ filter: v === 'All' ? undefined : v })} />
        <Select value={statusFilter} onValueChange={v => setSearch({ status: v === 'All' ? undefined : v })}>
          <SelectTrigger className="h-9 w-44 rounded-full text-sm font-normal">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All statuses</SelectItem>
            <SelectItem value="Schedule lieu">Schedule lieu</SelectItem>
            <SelectItem value="Negative">Negative</SelectItem>
            <SelectItem value="Lieu owed">Lieu owed</SelectItem>
            <SelectItem value="Clear">Clear</SelectItem>
          </SelectContent>
        </Select>
        <SearchInput value={q} onChange={v => setSearch({ q: v || undefined })} placeholder="Search staff…" />
        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setSort(null);
              setSearch({ filter: undefined, status: undefined, q: undefined });
            }}
            className="h-9 rounded-full px-4 text-sm font-normal text-primary hover:bg-primary/5"
          >
            Reset ({visibleRows.length}/{rows.length})
          </Button>
        )}
      </div>

      <div className="mb-8 overflow-auto rounded-lg border border-border bg-card" data-foh-element="balances" style={{ order: visualBlocks.indexOf('balances') }}>
        <table className="w-full text-sm">
          <thead className="bg-muted text-xs text-muted-foreground">
            <tr>
              <SortableHeader
                label="Name"
                sortKey="name"
                sort={sort}
                onSort={setSort}
                defaultDir="asc"
                align="left"
                className="px-4"
              />
              {data.holidays.map(h => (
                <th key={h.id} className="px-2 text-center font-semibold">
                  <div className="text-warning">{h.name}</div>
                  {shortDate(h.date)}
                </th>
              ))}
              <SortableHeader label="PH worked" sortKey="phWorked" sort={sort} onSort={setSort} />
              <SortableHeader label="Earned" sortKey="earned" sort={sort} onSort={setSort} />
              <SortableHeader label="b/f" sortKey="bf" sort={sort} onSort={setSort} />
              <SortableHeader label="Adjust" sortKey="adjust" sort={sort} onSort={setSort} />
              <SortableHeader label="Taken" sortKey="taken" sort={sort} onSort={setSort} />
              <SortableHeader label="Balance" sortKey="balance" sort={sort} onSort={setSort} />
              <th className="px-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={data.holidays.length + 8} className="px-6 py-8 text-center text-sm text-muted-foreground">
                  No staff match the current filters.
                </td>
              </tr>
            ) : (
              visibleRows.map(({ s, l }) => (
                <tr key={s.id} className="border-t border-border hover:bg-muted/20">
                  <td className="px-4 py-2 font-semibold">
                    {s.name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{s.department}</span>
                  </td>
                  {data.holidays.map(h => (
                    <td key={h.id} className="px-2 text-center">
                      <ShiftChip code={hCode.get(`${s.id}|${h.date}`) ?? ''} rota={rota} />
                    </td>
                  ))}
                  <td className="text-center font-mono tabular-nums">{l.phWorked}</td>
                  <td className="text-center font-mono tabular-nums">{l.earned.toFixed(1)}</td>
                  <td className="text-center font-mono tabular-nums">{l.bf.toFixed(1)}</td>
                  <td className="text-center font-mono tabular-nums">{l.adjust.toFixed(1)}</td>
                  <td className="text-center font-mono tabular-nums">{l.taken.toFixed(1)}</td>
                  <td
                    className={cn(
                      'text-center font-mono font-semibold tabular-nums',
                      l.balance > alert && 'text-destructive',
                      l.balance < 0 && 'text-destructive',
                    )}
                  >
                    {l.balance.toFixed(1)}
                  </td>
                  <td className="text-center">
                    {l.balance > alert ? (
                      <Pill tone="bad">Schedule lieu</Pill>
                    ) : l.balance < 0 ? (
                      <Pill tone="bad">Negative</Pill>
                    ) : l.balance > 0 ? (
                      <Pill tone="warn">Lieu owed</Pill>
                    ) : (
                      <Pill tone="muted">Clear</Pill>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <section className="overflow-x-auto rounded-lg border border-border bg-card" data-foh-element="ledger" style={{ order: visualBlocks.indexOf('ledger') }}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold">PH log (b/f, adjustments, lieu taken)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={logStaff} onValueChange={v => setSearch({ logStaff: v === 'All' ? undefined : v })}>
              <SelectTrigger className="h-9 w-44 rounded-full text-xs">
                <SelectValue placeholder="All staff" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All staff</SelectItem>
                {staff.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={logType} onValueChange={v => setSearch({ logType: v === 'All' ? undefined : v })}>
              <SelectTrigger className="h-9 w-40 rounded-full text-xs">
                <SelectValue placeholder="All types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All types</SelectItem>
                {LIEU_TYPES.map(t => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <table className="w-full min-w-[560px] text-sm">
          <tbody>
            {visibleLog.map(l => (
              <tr key={l.id} className="border-t border-border first:border-t-0 hover:bg-muted/20">
                <td className="px-5 py-2.5">{l.date ? shortDate(l.date) : '—'}</td>
                <td className="font-semibold">{data.staff.find(s => s.id === l.staffId)?.name ?? 'Unknown'}</td>
                <td>
                  <Pill tone={l.type === 'PH taken' ? 'warn' : 'muted'}>{l.type}</Pill>
                </td>
                <td className="font-mono tabular-nums">
                  {l.amount > 0 ? '+' : ''}
                  {l.amount}
                </td>
                <td className="text-xs text-muted-foreground">{l.description}</td>
                <td className="pr-3 text-right">
                  <ConfirmButton
                    variant="ghost"
                    ariaLabel="Delete ledger row"
                    className="h-11 w-11 rounded-full sm:h-9 sm:w-9"
                    title="Delete this ledger row?"
                    description={`${shortDate(l.date)} · ${l.type} · ${l.amount > 0 ? '+' : ''}${l.amount}. This cannot be undone.`}
                    confirmLabel="Delete row"
                    onConfirm={() => removeLieu.mutate(l.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </ConfirmButton>
                </td>
              </tr>
            ))}
            {visibleLog.length === 0 && (
              <tr>
                <td className="p-6 text-center text-muted-foreground">
                  {data.lieu.length === 0
                    ? 'No ledger entries yet. Add a “PH taken” row when someone takes a lieu day.'
                    : 'No ledger entries match the current filters.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      {lieuOpen && <LieuDialog rota={rota} onClose={() => setLieuOpen(false)} />}
    </div>
  );
}

function HolidayCalendar({ rota }: { rota: Rota }) {
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const add = useRosterMutation(() => saveHoliday({ data: { name, date } }), 'Public holiday added');
  const remove = useRosterMutation((id: string) => deleteHoliday({ data: { id } }), 'Holiday removed');
  const [bulk, setBulk] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const parsed = useMemo(() => parseHolidayLines(bulk), [bulk]);
  const imp = useRosterMutation(() => importHolidays({ data: { rows: parsed } }), 'Holidays imported');
  const [country, setCountry] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear() + 1));
  const [feedNote, setFeedNote] = useState('');
  const feed = useRosterMutation(
    () => importHolidaysFromCountry({ data: { country, year: Number(year) } }),
    'Holiday feed checked',
    res =>
      setFeedNote(
        res.ok
          ? `Added ${res.created} holiday${res.created === 1 ? '' : 's'}; ${res.skipped} already there or regional only.`
          : res.reason,
      ),
  );
  return (
    <section className="mb-6 rounded-lg border border-border bg-card p-5">
      <h2 className="mb-3 text-sm font-semibold">Public holiday calendar</h2>
      <div className="mb-3 flex flex-wrap gap-2">
        {rota.data.holidays.map(h => (
          <span
            key={h.id}
            className="flex items-center gap-2 rounded-full border border-warning-border bg-warning-subtle px-3 py-1 text-xs"
          >
            <span className="font-semibold">{h.name}</span>
            {shortDate(h.date)}
            <ConfirmButton
              variant="ghost"
              ariaLabel={`Delete ${h.name}`}
              className="h-9 w-9 rounded-full p-0 text-muted-foreground hover:text-destructive"
              title={`Remove ${h.name}?`}
              description={`${shortDate(h.date)} · this holiday comes off the ledger for everyone.`}
              confirmLabel="Remove"
              onConfirm={() => remove.mutate(h.id)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </ConfirmButton>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Input
          placeholder="Holiday name"
          value={name}
          onChange={e => setName(e.target.value)}
          className="h-9 w-56 rounded-full px-4"
        />
        <input
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          className="h-9 rounded-full border border-border bg-background px-4 text-sm"
        />
        <Button
          variant="outline"
          className="h-9 rounded-full border-primary px-5 text-sm font-normal text-primary hover:bg-primary/5"
          disabled={!name || !date || add.isPending}
          title={!name || !date ? 'Enter a name and a date' : undefined}
          onClick={() =>
            add.mutate(undefined, {
              onSuccess: () => {
                setName('');
                setDate('');
              },
            })
          }
        >
          Add holiday
        </Button>
      </div>
      <div className="mt-3">
        <button
          type="button"
          onClick={() => setBulkOpen(o => !o)}
          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          {bulkOpen ? 'Hide bulk import' : 'Paste a list instead'}
        </button>
        {bulkOpen && (
          <div className="mt-2 space-y-2">
            <textarea
              value={bulk}
              onChange={e => setBulk(e.target.value)}
              rows={5}
              placeholder={'2026-12-25, Christmas Day\n2027-01-01, New Year’s Day'}
              aria-label="One holiday per line: the date, then the name"
              className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="h-9 rounded-full px-5 text-sm font-normal"
                disabled={parsed.length === 0 || imp.isPending}
                title={parsed.length === 0 ? 'Paste at least one line with a date in it' : undefined}
                onClick={() => imp.mutate(undefined, { onSuccess: () => setBulk('') })}
              >
                Import {parsed.length} holiday{parsed.length === 1 ? '' : 's'}
              </Button>
              <span className="text-xs text-muted-foreground">
                A date already on the calendar is renamed, not duplicated.
              </span>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="text-xs text-muted-foreground">Or fetch a country’s calendar:</span>
        <Input
          value={country}
          onChange={e =>
            setCountry(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z]/g, '')
                .slice(0, 2),
            )
          }
          placeholder="GB"
          aria-label="Country code, two letters"
          className="h-11 sm:h-9 w-16 rounded-full px-3 text-center font-mono text-xs uppercase"
        />
        <Input
          value={year}
          onChange={e => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
          aria-label="Year"
          className="h-11 sm:h-9 w-20 rounded-full px-3 text-center font-mono text-xs"
        />
        <Button
          variant="outline"
          className="h-11 sm:h-9 rounded-full px-4 text-xs font-normal"
          disabled={!/^[A-Z]{2}$/.test(country) || year.length !== 4 || feed.isPending}
          title={
            !/^[A-Z]{2}$/.test(country)
              ? 'Enter a two-letter country code'
              : year.length !== 4
                ? 'Enter a four-digit year'
                : undefined
          }
          onClick={() => {
            setFeedNote('');
            feed.mutate(undefined);
          }}
        >
          Fetch
        </Button>
        {feedNote && <span className="text-xs text-muted-foreground">{feedNote}</span>}
      </div>
    </section>
  );
}

/** Reads "2026-12-25, Christmas Day" or "2026-12-25 Christmas Day"; lines with no date are dropped. */
function parseHolidayLines(text: string): { date: string; name: string }[] {
  const out: { date: string; name: string }[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/(\d{4}-\d{2}-\d{2})/);
    if (!m) continue;
    const name = line
      .replace(m[1], '')
      .replace(/^[\s,;:-]+/, '')
      .trim()
      .slice(0, 80);
    if (name) out.push({ date: m[1], name });
  }
  return out;
}

function LieuDialog({ rota, onClose }: { rota: Rota; onClose: () => void }) {
  const [v, setV] = useState({
    staffId: '',
    date: todayIso(),
    type: 'PH taken' as (typeof LIEU_TYPES)[number],
    amount: '1',
    note: '',
  });
  const amount = Number(v.amount);
  const save = useRosterMutation(
    () => saveLieu({ data: { ...v, amount, staffName: rota.data.staff.find(s => s.id === v.staffId)?.name ?? '' } }),
    'Ledger entry added',
  );
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>Add PH ledger entry</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label>Staff member</Label>
            <Select value={v.staffId} onValueChange={x => setV({ ...v, staffId: x })}>
              <SelectTrigger>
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
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={v.type} onValueChange={x => setV({ ...v, type: x as typeof v.type })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LIEU_TYPES.map(t => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Date</Label>
              <input
                type="date"
                value={v.date}
                onChange={e => setV({ ...v, date: e.target.value })}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Days</Label>
              <Input type="number" step="0.5" value={v.amount} onChange={e => setV({ ...v, amount: e.target.value })} />
            </div>
          </div>
          {v.type !== 'PH adjustment' && amount < 0 && (
            <p className="text-xs text-destructive">Use a positive number of days.</p>
          )}
          <div className="space-y-1.5">
            <Label>Note</Label>
            <Input value={v.note} onChange={e => setV({ ...v, note: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" className="h-9 rounded-full" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full"
            disabled={!v.staffId || !v.date || !Number.isFinite(amount) || amount === 0 || save.isPending}
            title={!v.staffId ? 'Choose a staff member' : undefined}
            onClick={() => save.mutate(undefined, { onSuccess: onClose })}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
