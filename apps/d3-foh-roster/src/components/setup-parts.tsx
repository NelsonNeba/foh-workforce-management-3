import { useMemo, useState } from 'react';
import { AlertTriangle, Award, Pencil, Plus, ShieldAlert, Trash2, UserCheck } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Switch } from '@project/components/ui/switch';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@project/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@project/components/ui/sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@project/components/ui/alert-dialog';
import { cn } from '@project/components/lib/utils';
import { DeptGroupTabs, Pill, SearchInput, ShiftChip, SortableHeader, Stat, type SortState } from './bits';
import { useRosterMutation } from '../lib/queries';
import { groupMatches, hoursForCode, monthDays, personMonth, shortDate, sortStaff, todayIso, type Rota } from '../lib/rota';
import {
  deleteLeaveAdjustment,
  deleteShiftCode,
  deleteStaff,
  saveLeaveAdjustment,
  saveShiftCode,
  saveStaff,
} from '../lib/roster.functions';
import {
  CODE_KINDS,
  DEPARTMENTS,
  LEAVE_ADJUSTMENT_TYPES,
  SKILL_OPTIONS,
  type CodeKind,
  type DeptGroupFilter,
  type ShiftCode,
  type Staff,
} from '../lib/types';
import { summarizeAnnualLeave } from '../lib/leave';

const GROUP_OF: Record<string, string> = { Floor: 'Floor', Coffee: 'Coffee', Bar: 'Bar' };
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function ConfirmDelete({ what, onConfirm }: { what: string; onConfirm: () => void }) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button aria-label={`Delete ${what}`} size="icon" variant="ghost" className="h-9 w-9 rounded-full">
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="rounded-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {what}?</AlertDialogTitle>
          <AlertDialogDescription>This can't be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
          <AlertDialogAction className="rounded-full" onClick={onConfirm}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type StaffSortKey = 'name' | 'role' | 'department' | 'filterGroup' | 'isManager' | 'weeklyCapDays' | 'skills' | 'leave';
type ActiveFilter = 'all' | 'active' | 'inactive';

export function StaffTab({ rota, person }: { rota: Rota; person?: string }) {
  const [edit, setEdit] = useState<Partial<Staff> | null>(() => rota.staff.find(s => s.id === person) ?? null);
  const [profileStaff, setProfileStaff] = useState<Staff | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<DeptGroupFilter>('All');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [skillFilter, setSkillFilter] = useState<string>('All');
  const [missingPatternOnly, setMissingPatternOnly] = useState(false);
  const [sort, setSort] = useState<SortState<StaffSortKey>>(null);

  const remove = useRosterMutation((id: string) => deleteStaff({ data: { id } }), 'Staff member removed');

  const allStaff = useMemo(() => sortStaff(rota.data.staff), [rota.data.staff]);
  const missingPatternCount = useMemo(() => allStaff.filter(s => s.active && !s.patternA.some(Boolean)).length, [allStaff]);

  // One accrual readout per person: credits accrue monthly, unused days carry over, and the
  // ledger's adjustment lines are what makes a balance explainable.
  const leaveByStaff = useMemo(() => {
    const today = todayIso();
    return new Map(
      allStaff.map(s => [
        s.id,
        summarizeAnnualLeave(
          s,
          rota.data.leaveRequests.filter(r => r.staffId === s.id),
          rota.data.leaveAdjustments.filter(a => a.staffId === s.id),
          today,
        ),
      ]),
    );
  }, [allStaff, rota.data.leaveRequests, rota.data.leaveAdjustments]);

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = allStaff.filter(s => {
      if (!groupMatches(s, filter)) return false;
      if (activeFilter === 'active' && !s.active) return false;
      if (activeFilter === 'inactive' && s.active) return false;
      if (skillFilter !== 'All' && !s.skills.includes(skillFilter)) return false;
      if (missingPatternOnly && s.patternA.some(Boolean)) return false;
      if (
        query &&
        !s.name.toLowerCase().includes(query) &&
        !s.role.toLowerCase().includes(query) &&
        !s.email.toLowerCase().includes(query) &&
        !s.phoneNotes.toLowerCase().includes(query) &&
        !s.skills.some(sk => sk.toLowerCase().includes(query))
      ) {
        return false;
      }
      return true;
    });

    if (!sort) return filtered;
    const mul = sort.dir === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      if (sort.key === 'name') return a.name.localeCompare(b.name) * mul;
      if (sort.key === 'role') return a.role.localeCompare(b.role) * mul;
      if (sort.key === 'department') return a.department.localeCompare(b.department) * mul;
      if (sort.key === 'filterGroup') return a.filterGroup.localeCompare(b.filterGroup) * mul;
      if (sort.key === 'isManager') return (Number(a.isManager) - Number(b.isManager)) * mul;
      if (sort.key === 'weeklyCapDays') return (a.weeklyCapDays - b.weeklyCapDays) * mul;
      if (sort.key === 'leave') {
        return ((leaveByStaff.get(a.id)?.available ?? 0) - (leaveByStaff.get(b.id)?.available ?? 0)) * mul;
      }
      return (a.skills.length - b.skills.length) * mul;
    });
  }, [allStaff, filter, activeFilter, skillFilter, missingPatternOnly, q, sort, leaveByStaff]);

  const hasFilters =
    filter !== 'All' ||
    activeFilter !== 'all' ||
    skillFilter !== 'All' ||
    missingPatternOnly ||
    q.trim() !== '' ||
    sort !== null;

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <div className="flex flex-wrap items-center gap-2">
          <DeptGroupTabs value={filter} onChange={setFilter} />
          <div className="flex h-9 items-center rounded-full border border-border bg-card p-0.5">
            {(['all', 'active', 'inactive'] as const).map(st => (
              <button
                key={st}
                type="button"
                aria-pressed={activeFilter === st}
                onClick={() => setActiveFilter(st)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-normal capitalize transition-colors',
                  activeFilter === st ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {st}
              </button>
            ))}
          </div>
          <Select value={skillFilter} onValueChange={setSkillFilter}>
            <SelectTrigger className="h-9 w-48 rounded-full text-xs" aria-label="All skills">
              <SelectValue placeholder="All skills" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All skills & certs</SelectItem>
              {SKILL_OPTIONS.map(sk => (
                <SelectItem key={sk} value={sk}>
                  {sk}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant={missingPatternOnly ? 'default' : 'outline'}
            onClick={() => setMissingPatternOnly(v => !v)}
            className={cn(
              'h-9 rounded-full px-3.5 text-xs font-normal',
              !missingPatternOnly && missingPatternCount > 0
                ? 'border-warning-border text-warning hover:bg-warning-subtle'
                : !missingPatternOnly && 'border-primary text-primary hover:bg-primary/5',
            )}
          >
            <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
            No pattern ({missingPatternCount})
          </Button>
          <SearchInput value={q} onChange={setQ} placeholder="Search name, role, skill…" />
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setFilter('All');
                setActiveFilter('all');
                setSkillFilter('All');
                setMissingPatternOnly(false);
                setQ('');
                setSort(null);
              }}
              className="h-9 rounded-full px-3 text-xs font-normal text-primary hover:bg-primary/5"
            >
              Reset ({list.length}/{allStaff.length})
            </Button>
          )}
        </div>
        <Button className="h-9 rounded-full px-4 text-xs font-normal" onClick={() => setEdit({})}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Add staff
        </Button>
      </div>

      <div className="overflow-auto">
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
              <SortableHeader label="Role" sortKey="role" sort={sort} onSort={setSort} defaultDir="asc" align="left" />
              <SortableHeader
                label="Department"
                sortKey="department"
                sort={sort}
                onSort={setSort}
                defaultDir="asc"
                align="left"
              />
              <SortableHeader label="Mgr" sortKey="isManager" sort={sort} onSort={setSort} align="left" />
              <SortableHeader label="Cap" sortKey="weeklyCapDays" sort={sort} onSort={setSort} align="left" />
              <SortableHeader label="Skills & Certs" sortKey="skills" sort={sort} onSort={setSort} align="left" />
              <SortableHeader label="Leave Left" sortKey="leave" sort={sort} onSort={setSort} align="left" />
              <th className="px-2 py-2 font-semibold">Cert Expiry</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-6 py-8 text-center text-xs text-muted-foreground">
                  No staff match the current filters.
                </td>
              </tr>
            ) : (
              list.map(s => {
                const leave = leaveByStaff.get(s.id);
                const rem = leave?.available ?? 0;
                return (
                  <tr key={s.id} className={`border-t border-border hover:bg-muted/20 ${s.active ? '' : 'opacity-50'}`}>
                    <td className="px-3 py-1.5 font-semibold">
                      <button
                        type="button"
                        onClick={() => setProfileStaff(s)}
                        className="text-left font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {s.name}
                      </button>
                      {!s.active && (
                        <span className="ml-1.5 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                          Inactive
                        </span>
                      )}
                      {s.notes && <div className="text-xs font-normal text-muted-foreground">{s.notes}</div>}
                    </td>
                    <td>{s.role}</td>
                    <td>{s.department}</td>
                    <td>{s.isManager ? 'Y' : ''}</td>
                    <td className="font-mono tabular-nums">{s.weeklyCapDays}</td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {s.skills.length > 0 ? (
                          s.skills.map(sk => (
                            <span
                              key={sk}
                              className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                            >
                              {sk}
                            </span>
                          ))
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    </td>
                    <td className="font-mono tabular-nums">
                      <span
                        className={cn(rem < 5 && 'font-semibold text-warning', rem < 0 && 'text-destructive')}
                        title={
                          leave
                            ? `${leave.accruedThisYear.toFixed(1)}d accrued this year · ${leave.takenThisYear}d taken · ${leave.pendingThisYear}d pending · ${leave.carriedIn.toFixed(1)}d carried in`
                            : undefined
                        }
                      >
                        {rem.toFixed(1)}d
                      </span>
                      <span className="text-xs text-muted-foreground">/{s.annualLeaveAllowance}</span>
                    </td>
                    <td className="font-mono text-xs text-muted-foreground">{s.certExpiryDate || '—'}</td>
                    <td className="whitespace-nowrap pr-2 text-right">
                      <Button
                        aria-label="View profile"
                        size="icon"
                        variant="ghost"
                        title="View profile"
                        className="h-9 w-9 rounded-full"
                        onClick={() => setProfileStaff(s)}
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        aria-label="Edit staff"
                        size="icon"
                        variant="ghost"
                        title="Edit staff"
                        className="h-9 w-9 rounded-full"
                        onClick={() => setEdit(s)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <ConfirmDelete what={s.name} onConfirm={() => remove.mutate(s.id)} />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {edit && <StaffDialog initial={edit} rota={rota} onClose={() => setEdit(null)} />}
      {profileStaff && (
        <StaffProfileDrawer
          staff={profileStaff}
          rota={rota}
          onClose={() => setProfileStaff(null)}
          onEdit={() => {
            const target = profileStaff;
            setProfileStaff(null);
            setEdit(target);
          }}
        />
      )}
    </div>
  );
}

function StaffProfileDrawer({
  staff,
  rota,
  onClose,
  onEdit,
}: {
  staff: Staff;
  rota: Rota;
  onClose: () => void;
  onEdit: () => void;
}) {
  const ym = todayIso().slice(0, 7);
  const monthSummary = useMemo(() => personMonth(rota, staff, monthDays(ym)), [rota, staff, ym]);
  const lieuBal = useMemo(() => rota.lieu(staff.id), [rota, staff.id]);
  const staffLeaves = useMemo(
    () => rota.data.leaveRequests.filter(l => l.staffId === staff.id),
    [rota.data.leaveRequests, staff.id],
  );
  const staffAdjustments = useMemo(
    () => rota.data.leaveAdjustments.filter(a => a.staffId === staff.id),
    [rota.data.leaveAdjustments, staff.id],
  );
  const leave = summarizeAnnualLeave(staff, staffLeaves, staffAdjustments, todayIso());

  return (
    <Sheet open onOpenChange={o => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full max-w-md overflow-y-auto border-l border-border bg-background p-5 text-foreground"
      >
        <SheetHeader className="border-b border-border pb-3 text-left">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                {staff.department} · {staff.filterGroup}
              </div>
              <SheetTitle className="mt-0.5 text-xl font-semibold">{staff.name}</SheetTitle>
              <p className="text-xs text-muted-foreground">{staff.role || 'FOH Team Member'}</p>
            </div>
            <Button size="sm" variant="outline" className="h-11 sm:h-9 rounded-full px-3 text-xs" onClick={onEdit}>
              <Pencil className="mr-1 h-3 w-3" /> Edit
            </Button>
          </div>
        </SheetHeader>

        <div className="mt-4 space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Worked (mo)" value={`${monthSummary.days}d`} hint={`${monthSummary.paidHours}h paid`} />
            <Stat
              label="Leave available"
              value={leave.available.toFixed(1)}
              hint={`${leave.accruedThisYear.toFixed(1)} accrued · ${leave.takenThisYear}d taken · ${leave.pendingThisYear}d pend`}
              tone={leave.available <= 0 ? 'bad' : undefined}
            />
            <Stat label="PH Lieu" value={lieuBal.balance.toFixed(1)} hint="days balance" />
          </div>

          <LeaveLedger staff={staff} rota={rota} />

          <section className="rounded-lg border border-border bg-card p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Award className="h-3.5 w-3.5 text-primary" /> Skills & Certifications
            </div>
            <div className="flex flex-wrap gap-1.5">
              {staff.skills.length > 0 ? (
                staff.skills.map(sk => (
                  <span key={sk} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                    {sk}
                  </span>
                ))
              ) : (
                <span className="text-muted-foreground">No competencies tagged yet.</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border pt-2 text-xs">
              <div>
                <span className="text-muted-foreground">Cert expiry:</span>{' '}
                <span className="font-mono font-semibold">{staff.certExpiryDate || 'Not set'}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Hire date:</span>{' '}
                <span className="font-mono font-semibold">{staff.hireDate || 'Not set'}</span>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-border bg-card p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" /> Contact & Profile Details
            </div>
            <div>
              <span className="text-muted-foreground">Email:</span> <span className="font-mono">{staff.email || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Phone:</span> <span>{staff.phoneNotes || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Emergency contact:</span>{' '}
              <span className="font-semibold">{staff.emergencyContact || '—'}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Weekly cap:</span>{' '}
              <span className="font-mono">{staff.weeklyCapDays} days</span> ·{' '}
              <span className="text-muted-foreground">Rate:</span>{' '}
              <span className="font-mono">{staff.hourlyRate !== null ? `$${staff.hourlyRate}/h` : '—'}</span>
            </div>
            {staff.notes && <div className="pt-1 text-muted-foreground">Notes: {staff.notes}</div>}
          </section>

          <section className="rounded-lg border border-border bg-card p-3.5 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Leave History ({staffLeaves.length})
            </div>
            {staffLeaves.length === 0 ? (
              <p className="text-muted-foreground">No leave requests on record.</p>
            ) : (
              <div className="divide-y divide-border">
                {staffLeaves.map(lr => (
                  <div key={lr.id} className="flex items-center justify-between gap-2 py-1.5">
                    <div>
                      <div className="font-semibold">
                        {lr.leaveType} · {lr.totalDays}d
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {shortDate(lr.fromDate)} → {shortDate(lr.toDate)}
                      </div>
                    </div>
                    <Pill
                      tone={
                        lr.status === 'Approved'
                          ? 'good'
                          : lr.status === 'Declined'
                            ? 'bad'
                            : lr.status === 'Cancelled'
                              ? 'muted'
                              : 'warn'
                      }
                    >
                      {lr.status}
                    </Pill>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function StaffDialog({ initial, rota, onClose }: { initial: Partial<Staff>; rota: Rota; onClose: () => void }) {
  const [s, setS] = useState({
    id: initial.id,
    name: initial.name ?? '',
    role: initial.role ?? '',
    department: initial.department ?? 'Floor',
    filterGroup: initial.filterGroup ?? 'Floor',
    isManager: initial.isManager ?? false,
    weeklyCapDays: initial.weeklyCapDays ?? 5,
    hourlyRate: initial.hourlyRate ?? null,
    phoneNotes: initial.phoneNotes ?? '',
    notes: initial.notes ?? '',
    email: initial.email ?? '',
    sortOrder: initial.sortOrder ?? rota.data.staff.length,
    active: initial.active ?? true,
    annualLeaveAllowance: initial.annualLeaveAllowance ?? 30,
    emergencyContact: initial.emergencyContact ?? '',
    skills: initial.skills ?? ([] as string[]),
    certExpiryDate: initial.certExpiryDate ?? '',
    hireDate: initial.hireDate ?? '',
    absenceKind: initial.absenceKind ?? '',
    absenceFrom: initial.absenceFrom ?? '',
    absenceTo: initial.absenceTo ?? '',
    birthDate: initial.birthDate ?? '',
    dateOfBirth: initial.dateOfBirth ?? '',
    leftOn: initial.leftOn ?? '',
    patternA: initial.patternA?.length ? initial.patternA : Array(7).fill(''),
    patternB: initial.patternB?.length ? initial.patternB : Array(7).fill(''),
  });
  const save = useRosterMutation(() => saveStaff({ data: s }), 'Staff saved');
  const emailOk = !s.email || /^\S+@\S+\.\S+$/.test(s.email);
  const setPat = (k: 'patternA' | 'patternB', i: number, v: string) =>
    setS({ ...s, [k]: s[k].map((x, j) => (j === i ? (v === '_' ? '' : v) : x)) });
  const toggleSkill = (sk: string) =>
    setS(prev => ({
      ...prev,
      skills: prev.skills.includes(sk) ? prev.skills.filter(x => x !== sk) : [...prev.skills, sk],
    }));

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>{s.id ? `Edit ${s.name}` : 'Add staff member'}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <F label="Name">
            <Input value={s.name} onChange={e => setS({ ...s, name: e.target.value })} />
          </F>
          <F label="Role">
            <Input value={s.role} onChange={e => setS({ ...s, role: e.target.value })} placeholder="e.g. Coffee - PIC" />
          </F>
          <F label="Department">
            <Select
              value={s.department}
              onValueChange={v => setS({ ...s, department: v, filterGroup: GROUP_OF[v] ?? s.filterGroup })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEPARTMENTS.map(d => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </F>
          <F label="Weekly cap (days)">
            <Input
              type="number"
              min={1}
              max={7}
              value={s.weeklyCapDays}
              onChange={e => setS({ ...s, weeklyCapDays: Number(e.target.value) || 5 })}
            />
          </F>
          <F label="Annual leave allowance (days)">
            <Input
              type="number"
              step="0.5"
              min={0}
              max={365}
              value={s.annualLeaveAllowance}
              onChange={e => setS({ ...s, annualLeaveAllowance: Number(e.target.value) || 0 })}
            />
          </F>
          <F label="Hourly rate (optional)">
            <Input
              type="number"
              value={s.hourlyRate ?? ''}
              onChange={e => setS({ ...s, hourlyRate: e.target.value ? Number(e.target.value) : null })}
            />
          </F>
          <F label="Phone / contact">
            <Input value={s.phoneNotes} onChange={e => setS({ ...s, phoneNotes: e.target.value })} />
          </F>
          <F label="Emergency contact">
            <Input
              value={s.emergencyContact}
              onChange={e => setS({ ...s, emergencyContact: e.target.value })}
              placeholder="Name & phone"
            />
          </F>
          <F label="Login email (self-service)">
            <Input value={s.email} onChange={e => setS({ ...s, email: e.target.value })} />
            {!emailOk && <p className="text-xs text-destructive">Enter a valid email.</p>}
          </F>
          <F label="Hire date">
            <input
              type="date"
              value={s.hireDate}
              onChange={e => setS({ ...s, hireDate: e.target.value })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            />
          </F>
          <F label="Date of birth (team overview)">
            <input
              type="date"
              value={s.dateOfBirth}
              onChange={e => setS({ ...s, dateOfBirth: e.target.value })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            />
          </F>
          <F label="Left on (set when they leave)">
            <input
              type="date"
              value={s.leftOn}
              onChange={e => setS({ ...s, leftOn: e.target.value })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            />
            {s.leftOn !== '' && (
              <p className="text-xs text-muted-foreground">
                Leaving on this date: they drop out of headcount, drafting and the team overview.
              </p>
            )}
          </F>
          <F label="Certification expiry date">
            <input
              type="date"
              value={s.certExpiryDate}
              onChange={e => setS({ ...s, certExpiryDate: e.target.value })}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            />
          </F>
          {s.absenceKind && s.absenceFrom && (
            <p className="col-span-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground">
              {s.absenceKind} leave from {s.absenceFrom} to {s.absenceTo || s.absenceFrom} — managed in Absence Log.
            </p>
          )}
          <F label="Notes">
            <Input value={s.notes} onChange={e => setS({ ...s, notes: e.target.value })} />
          </F>
          <div className="flex items-center gap-2">
            <Switch checked={s.isManager} onCheckedChange={v => setS({ ...s, isManager: v })} />
            <Label>Manager (counts as MOD)</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={s.active} onCheckedChange={v => setS({ ...s, active: v })} />
            <Label>Active on roster</Label>
          </div>
        </div>

        <div className="mt-2">
          <Label className="text-xs font-semibold">Skills & Certifications</Label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SKILL_OPTIONS.map(sk => {
              const active = s.skills.includes(sk);
              return (
                <button
                  key={sk}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSkill(sk)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  {sk}
                </button>
              );
            })}
          </div>
        </div>

        {(['patternA', 'patternB'] as const).map(k => (
          <div key={k} className="mt-2">
            <Label className="text-xs">
              {k === 'patternA' ? 'Weekly pattern A' : 'Weekly pattern B (optional, alternates every other week)'}
            </Label>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {WEEK.map((w, i) => (
                <div key={w}>
                  <div className="text-center text-xs text-muted-foreground">{w}</div>
                  <Select value={s[k][i] || '_'} onValueChange={v => setPat(k, i, v)}>
                    <SelectTrigger className="h-9 px-1 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_">—</SelectItem>
                      {rota.data.codes.map(c => (
                        <SelectItem key={c.id} value={c.code}>
                          {c.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </div>
        ))}
        <DialogFooter>
          <Button variant="outline" className="h-9 rounded-full" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full"
            disabled={!s.name.trim() || !emailOk || save.isPending}
            title={!s.name.trim() ? 'Enter a staff name' : !emailOk ? 'Enter a valid email or leave it blank' : undefined}
            onClick={() => save.mutate(undefined, { onSuccess: onClose })}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

type CodeSortKey = 'code' | 'label' | 'startTime' | 'breakMinutes' | 'paidHours' | 'isWorkingShift';
type CodeTypeFilter = 'all' | 'working' | 'nonWorking';

/** Opening balances, corrections, carry-overs and settlements — the lines behind a balance. */
function LeaveLedger({ staff, rota }: { staff: Staff; rota: Rota }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayIso());
  const [type, setType] = useState<(typeof LEAVE_ADJUSTMENT_TYPES)[number]>('Correction');
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const save = useRosterMutation(
    () => saveLeaveAdjustment({ data: { staffId: staff.id, date, type, days: Number(days), note } }),
    'Leave ledger line added',
  );
  const remove = useRosterMutation((id: string) => deleteLeaveAdjustment({ data: { id } }), 'Leave ledger line removed');
  const rows = rota.data.leaveAdjustments.filter(a => a.staffId === staff.id).sort((a, b) => b.date.localeCompare(a.date));
  const valid = Number.isFinite(Number(days)) && Number(days) !== 0;
  return (
    <section className="rounded-lg border border-border bg-card p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Leave ledger ({rows.length})
        </div>
        <Button
          variant="outline"
          className="h-11 sm:h-9 rounded-full border-primary px-3 text-xs font-normal text-primary hover:bg-primary/5"
          onClick={() => setOpen(o => !o)}
        >
          <Plus className="mr-1 h-3 w-3" /> {open ? 'Close' : 'Add line'}
        </Button>
      </div>
      {open && (
        <div className="mb-2 space-y-2 rounded-lg bg-muted/60 p-2">
          <div className="grid grid-cols-3 gap-2">
            <Input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              className="h-9 rounded-lg text-xs"
              aria-label="Adjustment date"
            />
            <Select value={type} onValueChange={v => setType(v as typeof type)}>
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAVE_ADJUSTMENT_TYPES.map(t => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              step="0.5"
              placeholder="Days"
              value={days}
              onChange={e => setDays(e.target.value)}
              className="h-9 rounded-lg text-xs"
              aria-label="Days, negative to deduct"
              title="Positive to add days, negative to deduct"
            />
          </div>
          <Input
            placeholder="Note (why)"
            value={note}
            onChange={e => setNote(e.target.value)}
            className="h-9 rounded-lg text-xs"
          />
          <Button
            className="h-11 sm:h-9 w-full rounded-full text-xs font-normal"
            disabled={!valid || save.isPending}
            title={!valid ? 'Enter a non-zero number of days' : undefined}
            onClick={() =>
              save.mutate(undefined, {
                onSuccess: () => {
                  setDays('');
                  setNote('');
                  setOpen(false);
                },
              })
            }
          >
            Add ledger line
          </Button>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No adjustments yet. Until one is added the balance is simply accrual minus approved leave.
        </p>
      ) : (
        <ul className="divide-y divide-border text-xs">
          {rows.map(a => (
            <li key={a.id} className="flex items-center justify-between gap-2 py-1">
              <span className="min-w-0 flex-1 truncate">
                <span className="font-mono">{a.date}</span> · {a.type} ·{' '}
                <span className={cn('font-semibold tabular-nums', a.days < 0 ? 'text-destructive' : 'text-success')}>
                  {a.days > 0 ? '+' : ''}
                  {a.days}d
                </span>
                {a.note && <span className="text-muted-foreground"> — {a.note}</span>}
              </span>
              <button
                type="button"
                aria-label={`Remove ${a.description || a.type} line`}
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => remove.mutate(a.id)}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CodesTab({ rota }: { rota: Rota }) {
  const [edit, setEdit] = useState<Partial<ShiftCode> | null>(null);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<CodeTypeFilter>('all');
  const [sort, setSort] = useState<SortState<CodeSortKey>>(null);
  const remove = useRosterMutation((id: string) => deleteShiftCode({ data: { id } }), 'Code removed');

  const list = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = rota.data.codes.filter(c => {
      if (typeFilter === 'working' && !c.isWorkingShift) return false;
      if (typeFilter === 'nonWorking' && c.isWorkingShift) return false;
      if (query && !c.code.toLowerCase().includes(query) && !c.label.toLowerCase().includes(query)) return false;
      return true;
    });
    if (!sort) return filtered;
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sort.key === 'code') return a.code.localeCompare(b.code) * mul;
      if (sort.key === 'label') return a.label.localeCompare(b.label) * mul;
      if (sort.key === 'startTime') return a.startTime.localeCompare(b.startTime) * mul;
      if (sort.key === 'breakMinutes') return (a.breakMinutes - b.breakMinutes) * mul;
      if (sort.key === 'paidHours') return (a.paidHours - b.paidHours) * mul;
      return (Number(a.isWorkingShift) - Number(b.isWorkingShift)) * mul;
    });
  }, [rota.data.codes, q, typeFilter, sort]);

  return (
    <div className="rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 items-center rounded-full border border-border bg-card p-0.5">
            {(
              [
                ['all', 'All'],
                ['working', 'Working shifts'],
                ['nonWorking', 'Off / Status'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={typeFilter === k}
                onClick={() => setTypeFilter(k)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-normal transition-colors',
                  typeFilter === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {lbl}
              </button>
            ))}
          </div>
          <SearchInput value={q} onChange={setQ} placeholder="Search code or label…" />
        </div>
        <Button className="h-9 rounded-full px-4 text-xs font-normal" onClick={() => setEdit({})}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Add code
        </Button>
      </div>
      <div className="overflow-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted text-left text-xs text-muted-foreground">
            <tr>
              <SortableHeader
                label="Code"
                sortKey="code"
                sort={sort}
                onSort={setSort}
                defaultDir="asc"
                align="left"
                className="px-3"
              />
              <SortableHeader label="Label" sortKey="label" sort={sort} onSort={setSort} defaultDir="asc" align="left" />
              <SortableHeader label="Start" sortKey="startTime" sort={sort} onSort={setSort} defaultDir="asc" align="left" />
              <th className="px-2 py-2 font-semibold">End</th>
              <SortableHeader label="Break" sortKey="breakMinutes" sort={sort} onSort={setSort} align="left" />
              <SortableHeader label="Worked hrs" sortKey="paidHours" sort={sort} onSort={setSort} align="left" />
              <SortableHeader label="Kind" sortKey="isWorkingShift" sort={sort} onSort={setSort} align="left" />
              <th />
            </tr>
          </thead>
          <tbody>
            {list.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-8 text-center text-xs text-muted-foreground">
                  No shift codes match the current filters.
                </td>
              </tr>
            ) : (
              list.map(c => (
                <tr key={c.id} className="border-t border-border hover:bg-muted/20">
                  <td className="px-3 py-1.5">
                    <ShiftChip code={c.code} rota={rota} />
                  </td>
                  <td>{c.label}</td>
                  <td className="font-mono tabular-nums">{c.startTime}</td>
                  <td className="font-mono tabular-nums">{c.endTime}</td>
                  <td className="font-mono tabular-nums">{c.breakMinutes}m</td>
                  <td className="font-mono tabular-nums">{hoursForCode(c)}</td>
                  <td>{c.kind || (c.isWorkingShift ? 'Working' : 'Off')}</td>
                  <td className="whitespace-nowrap pr-2 text-right">
                    <Button
                      aria-label="Edit"
                      size="icon"
                      variant="ghost"
                      className="h-9 w-9 rounded-full"
                      onClick={() => setEdit(c)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <ConfirmDelete what={c.code} onConfirm={() => remove.mutate(c.id)} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {edit && <CodeDialog initial={edit} count={rota.data.codes.length} onClose={() => setEdit(null)} />}
    </div>
  );
}

function CodeDialog({ initial, count, onClose }: { initial: Partial<ShiftCode>; count: number; onClose: () => void }) {
  const [c, setC] = useState({
    id: initial.id,
    code: initial.code ?? '',
    label: initial.label ?? 'Opening',
    startTime: initial.startTime ?? '',
    endTime: initial.endTime ?? '',
    breakMinutes: initial.breakMinutes ?? 60,
    paidHours: initial.paidHours ?? 10,
    colorHex: initial.colorHex ?? '#cfe8ff',
    isWorkingShift: initial.isWorkingShift ?? true,
    kind: initial.kind || (initial.isWorkingShift === false ? 'Off' : 'Working'),
    sortOrder: initial.sortOrder ?? count,
  });
  const save = useRosterMutation(() => saveShiftCode({ data: c }), 'Code saved');
  const timeOk = !c.isWorkingShift || (/^\d{2}:\d{2}$/.test(c.startTime) && /^\d{2}:\d{2}$/.test(c.endTime));
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>{c.id ? 'Edit' : 'Add'} shift code</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 text-xs">
          <F label="Code">
            <Input value={c.code} onChange={e => setC({ ...c, code: e.target.value })} placeholder="07:00-18:00" />
          </F>
          <F label="Label">
            <Input
              value={c.label}
              onChange={e => setC({ ...c, label: e.target.value })}
              placeholder="Opening / Mid / Closing"
            />
          </F>
          <F label="Start (HH:MM)">
            <Input value={c.startTime} onChange={e => setC({ ...c, startTime: e.target.value })} />
          </F>
          <F label="End (HH:MM)">
            <Input value={c.endTime} onChange={e => setC({ ...c, endTime: e.target.value })} />
          </F>
          <F label="Break (min)">
            <Input
              type="number"
              value={c.breakMinutes}
              onChange={e => setC({ ...c, breakMinutes: Number(e.target.value) })}
            />
          </F>
          <div className="space-y-1">
            <Label className="text-xs">Hours on site</Label>
            <div className="flex h-9 items-center rounded-lg border border-border bg-muted px-3 font-mono text-xs">
              {c.kind === 'Working' || c.isWorkingShift ? `${hoursForCode({ ...c, isWorkingShift: true })}h` : '—'}
            </div>
            <p className="text-xs text-muted-foreground">
              From the shift times, break included — 07:00–18:00 with an hour is 11h.
            </p>
          </div>
          <F label="Colour">
            <input
              type="color"
              value={c.colorHex}
              onChange={e => setC({ ...c, colorHex: e.target.value })}
              className="h-9 w-full rounded-lg border border-border"
            />
          </F>
          <F label="Kind">
            <Select
              value={c.kind || (c.isWorkingShift ? 'Working' : 'Off')}
              onValueChange={v => setC({ ...c, kind: v as CodeKind, isWorkingShift: v === 'Working' })}
            >
              <SelectTrigger className="h-9 rounded-full text-sm font-normal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CODE_KINDS.map(k => (
                  <SelectItem key={k} value={k}>
                    {k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </F>
        </div>
        {!timeOk && <p className="text-xs text-destructive">Working shifts need start and end times like 07:00.</p>}
        <DialogFooter>
          <Button variant="outline" className="h-9 rounded-full" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full"
            disabled={!c.code || !timeOk || save.isPending}
            title={
              !c.code ? 'Enter a shift code' : !timeOk ? 'Working shifts need start and end times like 07:00' : undefined
            }
            onClick={() => save.mutate(undefined, { onSuccess: onClose })}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
