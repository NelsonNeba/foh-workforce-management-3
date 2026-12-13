import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@project/components/ui/dialog';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { LEAVE_DEFAULT_DAYS, workingDaysBetween } from '../lib/leave';
import { useRosterMutation } from '../lib/queries';
import { paintAbsence, saveAbsenceBlock } from '../lib/roster.functions';
import type { Staff } from '../lib/types';

/**
 * Maternity and parental blocks live here rather than in the staff dialog: a block is leave, and this is
 * the leave screen. The data still sits on the staff record, which is what auto-schedule, the timesheet,
 * coverage and the team overview read - only the editor moved.
 */

const spanDays = (from: string, to: string) => {
  if (!from) return 0;
  const end = to || from;
  const ms = Date.parse(`${end}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86400000) + 1);
};

const plusSixMonths = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 6);
  return d.toISOString().slice(0, 10);
};

export function AwayBlocks({ staff }: { staff: Staff[] }) {
  const [edit, setEdit] = useState<Staff | null>(null);
  const away = staff.filter(s => s.absenceKind && s.absenceFrom);
  const paint = useRosterMutation(
    (staffId: string) => paintAbsence({ data: { staffId } }),
    undefined,
    r => {
      toast.success(
        `Painted ${r.days} day${r.days === 1 ? '' : 's'}${r.overwritten.length ? `, replacing ${r.overwritten.length} shift${r.overwritten.length === 1 ? '' : 's'}` : ''}`,
      );
    },
  );

  return (
    <section className="mb-4 rounded-lg border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-3 py-2">
        <div>
          <h2 className="text-xs font-semibold tracking-tight">Away on a block</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Maternity, parental and bereavement leave. Auto-schedule never drafts anyone inside a block, and a block wins
            over the grid — press Paint to write it into the roster.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-9 text-xs"
          onClick={() => setEdit(staff.find(s => !s.absenceKind) ?? staff[0] ?? null)}
          disabled={staff.length === 0}
        >
          Add a block
        </Button>
      </header>

      {away.length === 0 ? (
        <p className="px-3 py-4 text-xs text-muted-foreground">Nobody is on a maternity or parental block.</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-1.5 text-left font-semibold">Staff</th>
              <th className="px-2 py-1.5 text-left font-semibold">Kind</th>
              <th className="px-2 py-1.5 text-left font-semibold">Dates</th>
              <th className="px-2 py-1.5 text-right font-semibold">Days</th>
              <th className="px-2 py-1.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {away.map(s => (
              <tr key={s.id} className="border-b border-dashed border-border last:border-0">
                <td className="px-3 py-1.5 font-semibold">{s.name}</td>
                <td className="px-2 py-1.5">{s.absenceKind}</td>
                <td className="px-2 py-1.5 font-mono tabular-nums text-muted-foreground">
                  {s.absenceFrom} → {s.absenceTo || s.absenceFrom}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums">{spanDays(s.absenceFrom, s.absenceTo)}</td>
                <td className="px-2 py-1.5 text-right">
                  <div className="inline-flex gap-1">
                    <Button variant="ghost" size="sm" className="h-9 px-2 text-xs" onClick={() => setEdit(s)}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" className="h-9 px-2 text-xs" onClick={() => paint.mutate(s.id)}>
                      Paint
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {edit && <BlockDialog person={edit} staff={staff} onClose={() => setEdit(null)} />}
    </section>
  );
}

function BlockDialog({ person, staff, onClose }: { person: Staff; staff: Staff[]; onClose: () => void }) {
  const [staffId, setStaffId] = useState(person.id);
  const [kind, setKind] = useState(person.absenceKind || 'Maternity');
  const [from, setFrom] = useState(person.absenceFrom || '');
  const [to, setTo] = useState(person.absenceTo || '');
  const [birth, setBirth] = useState(person.birthDate || '');
  const save = useRosterMutation(
    (v: { staffId: string; kind: string; from: string; to: string; birthDate: string }) => saveAbsenceBlock({ data: v }),
    'Absence block saved',
  );

  const parentalEnd = birth ? plusSixMonths(birth) : '';
  const parentalLate =
    kind === 'Parental' && parentalEnd !== '' && (from === '' || from > parentalEnd || (to !== '' && to > parentalEnd));
  const dating = from !== '' && to !== '' && to >= from;
  const working = dating ? workingDaysBetween(from, to) : 0;
  const overMaternity = dating && kind === 'Maternity' && spanDays(from, to) > LEAVE_DEFAULT_DAYS.Maternity;
  const overParental = dating && kind === 'Parental' && working > LEAVE_DEFAULT_DAYS.Parental;

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="rounded-lg sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">Absence block · {person.name}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="col-span-2">
            <Label className="text-xs text-muted-foreground">Staff</Label>
            <Select value={staffId} onValueChange={setStaffId}>
              <SelectTrigger className="mt-1 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {staff.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Kind</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger className="mt-1 h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Maternity">Maternity</SelectItem>
                <SelectItem value="Parental">Parental</SelectItem>
                <SelectItem value="Bereavement">Bereavement</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">Birth date (parental window)</Label>
            <Input type="date" className="mt-1 h-9" value={birth} onChange={e => setBirth(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">From</Label>
            <Input type="date" className="mt-1 h-9" value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">To (inclusive)</Label>
            <Input type="date" className="mt-1 h-9" value={to} onChange={e => setTo(e.target.value)} />
          </div>
          {kind === 'Parental' && parentalLate && (
            <p className="col-span-2 text-xs text-warning">
              Parental leave has to be taken within six months of the birth
              {birth ? ` — by ${parentalEnd}` : ' (no birth date on this record)'}.
            </p>
          )}
          {overMaternity && (
            <p className="col-span-2 text-xs text-warning">
              Maternity leave is {LEAVE_DEFAULT_DAYS.Maternity} days under Art. 30 — this block is {spanDays(from, to)}.
            </p>
          )}
          {overParental && (
            <p className="col-span-2 text-xs text-warning">
              Parental leave is {LEAVE_DEFAULT_DAYS.Parental} working days under Art. 32 — this block covers {working}.
            </p>
          )}
          {from === '' && (
            <p className="col-span-2 text-xs text-warning">
              A block with no start date does nothing: auto-schedule reads the dates, not the kind.
            </p>
          )}
          <p className="col-span-2 text-xs text-muted-foreground">
            {from ? `${spanDays(from, to)} day${spanDays(from, to) === 1 ? '' : 's'} from ${from}.` : 'Pick a start date.'}{' '}
            {to === '' && from !== '' ? 'No end date means one day.' : ''}
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button
            variant="ghost"
            className="text-xs text-destructive"
            onClick={() => save.mutate({ staffId, kind: '', from: '', to: '', birthDate: birth })}
          >
            Remove block
          </Button>
          <Button
            className="text-xs"
            disabled={from === ''}
            onClick={() => save.mutate({ staffId, kind, from, to, birthDate: birth })}
          >
            Save block
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
