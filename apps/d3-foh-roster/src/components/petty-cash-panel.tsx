import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, queryOptions } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  LockOpen,
  Paperclip,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@project/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@project/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@project/components/ui/dropdown-menu';
import { ConfirmButton, MonthNav, Stat } from './bits';
import { cn } from '@project/components/lib/utils';
import { useUpload } from 'zitejs/upload';
import { monthEnd } from '../lib/rota';
import {
  BRANCHES,
  HEADS,
  byHead,
  cashPosition,
  ledger,
  money,
  needsReceipt,
  toCsv,
  UNCATEGORISED,
  type Branch,
  type CashEntry,
  type Head,
} from '../lib/petty-cash';
import { exportPettyCashExcel, monthName } from '../lib/petty-cash-export';
import {
  addCashReceipt,
  deleteCashEntry,
  downloadPettyCashPdf,
  getPettyCash,
  removeCashReceipt,
  saveCashEntry,
  setCashLock,
  setCashOpening,
} from '../lib/petty-cash.functions';

const cashQuery = (ym: string) =>
  queryOptions({
    queryKey: ['petty-cash', ym],
    queryFn: () => getPettyCash({ data: { from: ym + '-01', to: monthEnd(ym), ym } }),
  });

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dayLabel = (iso: string) => {
  const [, month, day] = iso.split('-');
  return day.padStart(2, '0') + ' ' + MONTH_SHORT[Number(month) - 1];
};

/** Rows imported from the spreadsheet carry a note; it is the only way to tell them from rows keyed in here. */
const isImported = (entry: CashEntry) => !!entry.note?.startsWith('Imported');

type Direction = 'in' | 'out';

/**
 * Petty cash for a month: what came in, what went out, what is left, and which lines are still missing a receipt.
 * The ledger arithmetic lives in lib/petty-cash.ts so the running balance can be tested without a browser.
 */
export function PettyCashPanel({ date }: { date: string }) {
  const client = useQueryClient();
  const [ym, setYm] = useState(() => date.slice(0, 7));
  const query = useQuery(cashQuery(ym));
  const [editing, setEditing] = useState<{ entry: CashEntry | null; direction: Direction } | null>(null);
  const [headFilter, setHeadFilter] = useState<string | null>(null);

  const entries = (query.data?.entries ?? []) as CashEntry[];
  const opening = query.data?.opening.amount ?? null;
  const locked = query.data?.opening.locked ?? false;
  const previous = query.data?.previous ?? null;
  const rows = useMemo(() => ledger(entries, opening), [entries, opening]);
  const position = useMemo(() => cashPosition(opening, entries), [entries, opening]);
  const heads = useMemo(() => byHead(entries), [entries]);
  const missing = useMemo(() => needsReceipt(entries), [entries]);
  const shown = useMemo(
    () => (headFilter ? rows.filter(row => (row.head ?? UNCATEGORISED) === headFilter) : rows),
    [rows, headFilter],
  );

  const refresh = () => client.invalidateQueries({ queryKey: ['petty-cash'] });

  const setOpening = useMutation({
    mutationFn: (amount: number | null) => setCashOpening({ data: { ym, amount } }),
    onSuccess: () => {
      refresh();
      toast.success('Opening balance saved');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteCashEntry({ data: { id } }),
    onSuccess: () => {
      refresh();
      toast.success('Entry deleted');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const lock = useMutation({
    mutationFn: (next: boolean) => setCashLock({ data: { ym, locked: next } }),
    onSuccess: (_result, next) => {
      refresh();
      toast.success(next ? monthName(ym) + ' locked' : monthName(ym) + ' reopened');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pdf = useMutation({
    mutationFn: () => downloadPettyCashPdf({ data: { ym } }),
    onSuccess: ({ url }) => {
      const opened = window.open(url, '_blank', 'noopener');
      if (!opened) window.location.href = url;
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const exportCsv = () => {
    const blob = new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'petty-cash-' + ym + '.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonthNav ym={ym} onChange={setYm} />
        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className={cn('h-8 gap-1 px-2 text-xs', locked ? 'text-warning' : 'text-muted-foreground')}
            onClick={() => lock.mutate(!locked)}
            disabled={lock.isPending}
            title={locked ? 'Reopen this month for edits' : 'Close the books: refuse every write'}
            aria-pressed={locked}
          >
            {locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
            {locked ? 'Locked' : 'Lock'}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs" disabled={!rows.length}>
                <Download className="h-3.5 w-3.5" /> Export <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => exportPettyCashExcel(entries, opening, ym)}>
                <FileSpreadsheet className="mr-2 h-3.5 w-3.5" /> Excel (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => pdf.mutate()} disabled={pdf.isPending}>
                <FileText className="mr-2 h-3.5 w-3.5" /> {pdf.isPending ? 'Preparing PDF…' : 'PDF statement'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={exportCsv}>
                <Download className="mr-2 h-3.5 w-3.5" /> CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            size="sm"
            className="h-8 gap-1 px-2.5 text-xs"
            onClick={() => setEditing({ entry: null, direction: 'in' })}
            disabled={locked}
            title={locked ? 'This month is locked' : 'Money added to the box'}
          >
            <ArrowDownLeft className="h-3.5 w-3.5" /> Cash in
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1 px-2.5 text-xs"
            onClick={() => setEditing({ entry: null, direction: 'out' })}
            disabled={locked}
            title={locked ? 'This month is locked' : 'Money spent from the box'}
          >
            <ArrowUpRight className="h-3.5 w-3.5" /> Cash out
          </Button>
        </div>
      </div>

      {locked && (
        <div className="rounded-lg border border-warning-border/70 bg-warning-subtle px-3 py-2 text-xs text-warning">
          {monthName(ym)} is locked. The ledger and its receipts are read-only until you reopen it.
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Opening</div>
          {opening === null ? (
            <OpeningEditor
              onSave={amount => setOpening.mutate(amount)}
              pending={setOpening.isPending}
              locked={locked}
              previous={previous}
            />
          ) : (
            <button
              type="button"
              className="mt-0.5 font-mono text-lg font-semibold tabular-nums underline decoration-dotted underline-offset-4 disabled:no-underline"
              onClick={() => setOpening.mutate(null)}
              disabled={locked}
              title={locked ? 'This month is locked' : 'Clear the opening balance'}
            >
              {money(opening)}
            </button>
          )}
        </div>
        <Stat label="Cash in" value={money(position.in)} />
        <Stat label="Cash out" value={money(position.out)} />
        <Stat
          label="Closing"
          value={position.closing === null ? '—' : money(position.closing)}
          hint={position.closing === null ? 'Set the opening to see this' : undefined}
          tone={position.closing !== null && position.closing < 0 ? 'bad' : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {headFilter && (
          <button
            type="button"
            onClick={() => setHeadFilter(null)}
            className="rounded-full border border-primary bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary"
          >
            {headFilter} ×
          </button>
        )}
        {heads.map(head => (
          <button
            type="button"
            key={head.head}
            onClick={() => setHeadFilter(current => (current === head.head ? null : head.head))}
            aria-pressed={headFilter === head.head}
            className={cn(
              'rounded-full border px-2 py-0.5 text-[11px] tabular-nums transition-colors',
              head.head === UNCATEGORISED
                ? 'border-warning/40 bg-warning/10 text-warning'
                : 'border-border bg-card text-muted-foreground hover:border-foreground/30',
              headFilter === head.head && 'ring-1 ring-foreground/40',
            )}
            title={'Show the ' + head.count + ' entries under ' + head.head}
          >
            {head.head} <span className="font-semibold text-foreground">{money(head.out)}</span>
          </button>
        ))}
        {missing.length > 0 && (
          <span
            className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning"
            title={missing.map(e => e.purpose).slice(0, 8).join(' · ')}
          >
            {missing.length} missing receipt{missing.length === 1 ? '' : 's'}
          </span>
        )}
        {headFilter && (
          <span className="text-[11px] text-muted-foreground">
            {shown.length} of {rows.length} rows
          </span>
        )}
      </div>

      {/* Phones get cards: nine columns cannot be read at 360px, they can only be scrolled. */}
      <div className="space-y-1.5 sm:hidden">
        {shown.map(row => (
          <div key={row.id} className="rounded-lg border border-border bg-card px-3 py-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{row.purpose}</div>
                <div className="mt-0.5 text-[10px] text-muted-foreground">
                  {dayLabel(row.date)} · {row.head ?? 'Uncategorised'}
                  {row.branch ? ' · ' + row.branch : ''}
                  {isImported(row) && <span className="ml-1 text-[9px] uppercase tracking-wider">imported</span>}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className={cn('font-mono text-sm font-semibold tabular-nums', row.in > 0 && 'text-success')}>
                  {row.in > 0 ? '+' + money(row.in) : '−' + money(row.out)}
                </div>
                <div className="text-[10px] tabular-nums text-muted-foreground">
                  {row.balance === null ? '—' : money(row.balance)}
                </div>
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between">
              <Receipts entry={row} onChanged={refresh} disabled={locked} />
              {!locked && (
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    aria-label={'Edit ' + row.purpose}
                    onClick={() => setEditing({ entry: row, direction: row.in > 0 ? 'in' : 'out' })}
                  >
                    <Pencil className="h-3 w-3" />
                  </Button>
                  <ConfirmButton
                    title={'Delete “' + row.purpose + '”?'}
                    description={'This removes the entry and its ' + row.receipts.length + ' receipt(s).'}
                    variant="ghost"
                    ariaLabel={'Delete ' + row.purpose}
                    className="h-7 w-7 p-0"
                    onConfirm={() => remove.mutate(row.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </ConfirmButton>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-lg border border-border bg-card sm:block">
        <table className="w-full table-fixed border-collapse text-[11px] tabular-nums">
          <thead>
            <tr className="border-b border-border text-left text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="w-[62px] px-2 py-1.5 font-semibold">Date</th>
              <th className="px-2 py-1.5 font-semibold">Purpose</th>
              <th className="w-[92px] px-2 py-1.5 font-semibold">Head</th>
              <th className="w-[54px] px-2 py-1.5 font-semibold">Br.</th>
              <th className="w-[68px] px-2 py-1.5 text-right font-semibold">In</th>
              <th className="w-[68px] px-2 py-1.5 text-right font-semibold">Out</th>
              <th className="w-[74px] px-2 py-1.5 text-right font-semibold">Balance</th>
              <th className="w-[64px] px-2 py-1.5 text-center font-semibold">Docs</th>
              <th className="w-[52px] px-1 py-1.5" />
            </tr>
          </thead>
          <tbody>
            {query.isLoading && (
              <tr>
                <td colSpan={9} className="px-2 py-6 text-center text-muted-foreground">Loading the ledger…</td>
              </tr>
            )}
            {!query.isLoading && !shown.length && (
              <tr>
                <td colSpan={9} className="px-2 py-8 text-center text-muted-foreground">
                  {rows.length
                    ? 'No rows under ' + headFilter + '.'
                    : 'Nothing recorded in ' + monthName(ym) + '. Add the first entry, or set an opening balance.'}
                </td>
              </tr>
            )}
            {shown.map(row => (
              <tr key={row.id} className="group h-8 border-b border-border/60 last:border-0 hover:bg-muted/40">
                <td className="whitespace-nowrap px-2 text-muted-foreground">{dayLabel(row.date)}</td>
                <td className="truncate px-2" title={row.purpose + (row.note ? ' - ' + row.note : '')}>
                  {row.purpose}
                  {row.paidTo && <span className="ml-1 text-muted-foreground">· {row.paidTo}</span>}
                  {isImported(row) && (
                    <span className="ml-1 text-[9px] uppercase tracking-wider text-muted-foreground" title={row.note ?? ''}>
                      imp
                    </span>
                  )}
                </td>
                <td className="truncate px-2 text-muted-foreground">
                  {row.head ?? <span className="text-warning">Uncategorised</span>}
                </td>
                <td className="px-2 text-muted-foreground">{row.branch ?? '—'}</td>
                <td className="px-2 text-right text-success">{row.in > 0 ? money(row.in) : ''}</td>
                <td className="px-2 text-right">{row.out > 0 ? money(row.out) : ''}</td>
                <td className={cn('px-2 text-right font-semibold', row.balance !== null && row.balance < 0 && 'text-danger')}>
                  {row.balance === null ? '—' : money(row.balance)}
                </td>
                <td className="px-1 text-center">
                  <Receipts entry={row} onChanged={refresh} disabled={locked} />
                </td>
                <td className="px-1">
                  {!locked && (
                    <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        aria-label={'Edit ' + row.purpose}
                        onClick={() => setEditing({ entry: row, direction: row.in > 0 ? 'in' : 'out' })}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <ConfirmButton
                        title={'Delete “' + row.purpose + '”?'}
                        description={'This removes the entry and its ' + row.receipts.length + ' receipt(s).'}
                        variant="ghost"
                        ariaLabel={'Delete ' + row.purpose}
                        className="h-6 w-6 p-0"
                        onConfirm={() => remove.mutate(row.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </ConfirmButton>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr className="border-t border-border text-[11px] font-semibold">
                <td className="px-2 py-1.5" colSpan={4}>
                  {headFilter ? shown.length + ' of ' + position.entries : position.entries} entr
                  {(headFilter ? shown.length : position.entries) === 1 ? 'y' : 'ies'}
                </td>
                <td className="px-2 text-right text-success">{money(position.in)}</td>
                <td className="px-2 text-right">{money(position.out)}</td>
                <td className="px-2 text-right">{position.closing === null ? '—' : money(position.closing)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {editing && (
        <EntryDialog
          entry={editing.entry}
          direction={editing.direction}
          defaultDate={date}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function OpeningEditor({
  onSave,
  pending,
  locked,
  previous,
}: {
  onSave: (amount: number) => void;
  pending: boolean;
  locked: boolean;
  previous: { ym: string; closing: number | null } | null;
}) {
  const [value, setValue] = useState('');
  const parsed = Number(value.replace(/,/g, ''));
  const carry = previous?.closing ?? null;

  return (
    <div className="mt-0.5 space-y-1">
      <div className="flex items-center gap-1">
        <Input
          className="h-7 w-20 px-1.5 text-xs tabular-nums"
          inputMode="decimal"
          placeholder="0.00"
          value={value}
          onChange={event => setValue(event.target.value)}
          aria-label="Opening balance for this month"
          disabled={locked}
        />
        <Button
          size="sm"
          className="h-7 px-2 text-[11px]"
          disabled={locked || pending || !value || Number.isNaN(parsed)}
          onClick={() => onSave(parsed)}
        >
          Set
        </Button>
      </div>
      {carry !== null && (
        <button
          type="button"
          className="text-[10px] text-primary underline decoration-dotted underline-offset-2 disabled:opacity-50"
          disabled={locked || pending}
          onClick={() => onSave(carry)}
          title={'Opening = ' + (previous ? monthName(previous.ym) : 'last month') + ' closing'}
        >
          Carry forward {money(carry)} from {previous ? monthName(previous.ym) : 'last month'}
        </button>
      )}
    </div>
  );
}

/**
 * Receipts live in an attachments field, so a write replaces the whole list: the server reads the current files and
 * appends, and this popover only hands it one file at a time.
 */
function Receipts({ entry, onChanged, disabled }: { entry: CashEntry; onChanged: () => void; disabled?: boolean }) {
  const client = useQueryClient();
  const { upload, isUploading } = useUpload();
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  const attach = useMutation({
    mutationFn: async (file: File) => {
      const { url } = await upload(file);
      await addCashReceipt({ data: { id: entry.id, url, filename: file.name } });
    },
    onSuccess: () => {
      onChanged();
      client.invalidateQueries({ queryKey: ['petty-cash'] });
      toast.success('Receipt attached');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const drop = useMutation({
    mutationFn: (url: string) => removeCashReceipt({ data: { id: entry.id, url } }),
    onSuccess: () => {
      onChanged();
      toast.success('Receipt removed');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const count = entry.receipts.length;
  const needs = entry.out > 0 && count === 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-6 min-w-[26px] items-center justify-center gap-1 rounded-md border px-1 text-[10px] font-semibold',
            needs
              ? 'border-warning/50 bg-warning/10 text-warning'
              : count
                ? 'border-border bg-muted text-foreground'
                : 'border-border text-muted-foreground',
          )}
          aria-label={count ? count + ' receipts' : 'No receipt attached'}
          title={needs ? 'Money went out without a receipt' : undefined}
        >
          <Paperclip className="h-3 w-3" />
          {count > 0 ? count : ''}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(20rem,calc(100vw-1rem))] space-y-2 p-2" align="end">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Receipts</div>
        {count === 0 && <p className="text-xs text-muted-foreground">None attached yet.</p>}
        <ul className="space-y-1">
          {entry.receipts.map(receipt => (
            <li key={receipt.url} className="flex items-center gap-1">
              <a
                href={receipt.url}
                target="_blank"
                rel="noreferrer"
                className="flex-1 truncate text-xs text-primary underline-offset-2 hover:underline"
                title={receipt.filename || receipt.url}
              >
                {receipt.filename || 'receipt'}
              </a>
              {!disabled && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0 text-muted-foreground"
                  aria-label={'Remove ' + (receipt.filename || 'receipt')}
                  disabled={drop.isPending}
                  onClick={() => drop.mutate(receipt.url)}
                >
                  <X className="h-3 w-3" />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {!disabled && (
          <>
            <input
              ref={picker}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={event => {
                const files = Array.from(event.target.files ?? []);
                for (const file of files) attach.mutate(file);
                event.target.value = '';
              }}
            />
            <Button
              variant="outline"
              size="sm"
              className="h-7 w-full gap-1.5 text-[11px]"
              disabled={isUploading || attach.isPending}
              onClick={() => picker.current?.click()}
            >
              <Paperclip className="h-3 w-3" />
              {isUploading || attach.isPending ? 'Uploading…' : 'Add a photo or PDF'}
            </Button>
          </>
        )}
        {disabled && <p className="text-[10px] text-muted-foreground">This month is locked.</p>}
      </PopoverContent>
    </Popover>
  );
}

function EntryDialog({
  entry,
  direction,
  defaultDate,
  onClose,
  onSaved,
}: {
  entry: CashEntry | null;
  direction: Direction;
  defaultDate: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { upload } = useUpload();
  const [dir, setDir] = useState<Direction>(direction);
  const [date, setDate] = useState(entry?.date ?? defaultDate);
  const [purpose, setPurpose] = useState(entry?.purpose ?? '');
  const [head, setHead] = useState(entry?.head ?? '');
  const [branch, setBranch] = useState(entry?.branch ?? '');
  const [paidTo, setPaidTo] = useState(entry?.paidTo ?? '');
  const [payIn, setPayIn] = useState(entry && entry.in > 0 ? String(entry.in) : '');
  const [payOut, setPayOut] = useState(entry && entry.out > 0 ? String(entry.out) : '');
  const [note, setNote] = useState(entry?.note ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);

  const amount = (value: string) => {
    const parsed = Number(value.replace(/,/g, ''));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };

  const save = useMutation({
    mutationFn: async () => {
      const result = await saveCashEntry({
        data: {
          id: entry?.id,
          date,
          purpose: purpose.trim(),
          // The selects only offer the lists, so the cast is narrowing what the DOM can hand back.
          head: head ? (head as Head) : null,
          branch: branch ? (branch as Branch) : null,
          paidTo: paidTo.trim() || null,
          payIn: amount(payIn),
          payOut: amount(payOut),
          note: note.trim() || null,
        },
      });
      // The entry has to exist before a receipt can point at it, so files upload after the row is saved.
      for (const file of files) {
        const { url } = await upload(file);
        await addCashReceipt({ data: { id: result.id, url, filename: file.name } });
      }
      return result;
    },
    onSuccess: () => {
      toast.success(entry ? 'Entry updated' : dir === 'in' ? 'Cash in recorded' : 'Cash out recorded');
      onSaved();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const isIn = dir === 'in';

  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent className="w-[min(30rem,calc(100vw-1rem))] gap-3">
        <DialogTitle className="text-sm font-semibold">
          {entry ? 'Edit entry' : isIn ? 'Cash in - money added to the box' : 'Cash out - money spent from the box'}
        </DialogTitle>
        <form
          className="space-y-2"
          onSubmit={event => {
            event.preventDefault();
            save.mutate();
          }}
        >
          {!entry && (
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-border p-0.5">
              <button
                type="button"
                onClick={() => setDir('in')}
                aria-pressed={isIn}
                className={cn(
                  'flex h-7 items-center justify-center gap-1 rounded-md text-xs font-semibold',
                  isIn ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                )}
              >
                <ArrowDownLeft className="h-3.5 w-3.5" /> Cash in
              </button>
              <button
                type="button"
                onClick={() => setDir('out')}
                aria-pressed={!isIn}
                className={cn(
                  'flex h-7 items-center justify-center gap-1 rounded-md text-xs font-semibold',
                  !isIn ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                )}
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Cash out
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Date</span>
              <Input type="date" className="h-8 text-xs" value={date} onChange={event => setDate(event.target.value)} required />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Amount{isIn ? ' in' : ' out'}
              </span>
              <Input
                className="h-8 text-xs font-semibold tabular-nums"
                inputMode="decimal"
                placeholder="0.00"
                value={isIn ? payIn : payOut}
                onChange={event => (isIn ? setPayIn(event.target.value) : setPayOut(event.target.value))}
                autoFocus
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {isIn ? 'Where it came from' : 'Purpose'}
            </span>
            <Input
              className="h-8 text-xs"
              placeholder={isIn ? 'Tips · Pluto card top-up · cash added' : 'Paid ice · Kareem taxi · Bon cafe'}
              value={purpose}
              onChange={event => setPurpose(event.target.value)}
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Head</span>
              <select
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                value={head}
                onChange={event => setHead(event.target.value)}
              >
                <option value="">Uncategorised</option>
                {HEADS.map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Branch</span>
              <select
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                value={branch}
                onChange={event => setBranch(event.target.value)}
              >
                <option value="">—</option>
                {BRANCHES.map(option => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Paid to</span>
              <Input className="h-8 text-xs" placeholder="Joey · supplier" value={paidTo} onChange={event => setPaidTo(event.target.value)} />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Note</span>
              <Input className="h-8 text-xs" placeholder="Optional" value={note} onChange={event => setNote(event.target.value)} />
            </label>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Receipts</span>
            <input
              ref={picker}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={event => {
                setFiles(current => [...current, ...Array.from(event.target.files ?? [])]);
                event.target.value = '';
              }}
            />
            <div className="flex flex-wrap items-center gap-1">
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-[11px]" onClick={() => picker.current?.click()}>
                <Paperclip className="h-3 w-3" /> Add files
              </Button>
              {files.map((file, index) => (
                <span key={file.name + index} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px]">
                  {file.name.slice(0, 24)}
                  <button type="button" aria-label={'Remove ' + file.name} onClick={() => setFiles(current => current.filter((_, i) => i !== index))}>
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {entry && entry.receipts.length > 0 && (
                <span className="text-[10px] text-muted-foreground">{entry.receipts.length} already attached</span>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-8 text-xs"
              disabled={save.isPending || !purpose.trim() || (isIn ? !amount(payIn) : !amount(payOut))}
            >
              {save.isPending ? 'Saving…' : entry ? 'Save changes' : isIn ? 'Add cash in' : 'Add cash out'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
