import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, ExternalLink, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@project/components/ui/dialog';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';
import { mondayOf, monthDays, monthLabel, personMonth, shortDate, todayIso, type Rota } from '../lib/rota';
import { CHECK_KINDS, CHECK_LABEL, checkCounts, type CheckKind, type ScheduleCheck } from '../lib/schedule-checks';
import type { Staff } from '../lib/types';

const TONE: Record<CheckKind, string> = {
  coverage: 'text-destructive',
  rest: 'text-destructive',
  cap: 'text-warning',
  missing: 'text-orange-700 dark:text-orange-400',
  run: 'text-violet-700 dark:text-violet-400',
  skills: 'text-primary',
  cert: 'text-warning',
};

/**
 * The whole state of the schedule in one line. Each item is the filter for its own issues, so the
 * strip is navigation rather than decoration: tapping Rest shows the people with short turnarounds.
 */
export function ScheduleHealth({
  checks,
  active,
  onPick,
}: {
  checks: ScheduleCheck[];
  active: CheckKind | null;
  onPick: (kind: CheckKind | null) => void;
}) {
  const counts = useMemo(() => checkCounts(checks), [checks]);
  const total = checks.length;
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px] sm:text-xs" role="group" aria-label="Schedule checks">
      {total === 0 ? (
        <span className="inline-flex items-center gap-1 rounded-md bg-success-subtle px-2 py-1 font-medium text-success">
          ✓ This week is clear
        </span>
      ) : (
        CHECK_KINDS.filter(k => counts[k] > 0).map(k => (
          <button
            key={k}
            type="button"
            onClick={() => onPick(active === k ? null : k)}
            aria-pressed={active === k}
            title={`Show ${CHECK_LABEL[k].toLowerCase()} issues`}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-1.5 py-1 tabular-nums transition-colors',
              active === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-muted',
            )}
          >
            <span className={cn('font-semibold', active === k ? '' : TONE[k])}>{counts[k]}</span>
            <span className={active === k ? '' : 'text-muted-foreground'}>{CHECK_LABEL[k]}</span>
          </button>
        ))
      )}
    </div>
  );
}

/** One issue at a time, with the reason and the place it lives. */
export function IssueNavigator({
  checks,
  index,
  onStep,
  onJump,
  onClose,
}: {
  checks: ScheduleCheck[];
  index: number;
  onStep: (delta: number) => void;
  onJump: (c: ScheduleCheck) => void;
  onClose: () => void;
}) {
  const item = checks[index];
  if (!item) return null;
  return (
    <div className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1.5 text-xs">
      <span className={cn('font-semibold', TONE[item.kind])}>{CHECK_LABEL[item.kind]}</span>
      <span className="min-w-0 flex-1 truncate">
        {item.staffName ? `${item.staffName} · ` : ''}
        <span className="font-mono">{shortDate(item.date)}</span> — {item.reason}
      </span>
      <span className="shrink-0 tabular-nums text-muted-foreground">
        {index + 1}/{checks.length}
      </span>
      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Previous issue" onClick={() => onStep(-1)}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Next issue" onClick={() => onStep(1)}>
        <ChevronRight className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="sm" className="h-8" onClick={() => onJump(item)}>
        Show in grid
      </Button>
      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Close the issue navigator" onClick={onClose}>
        <ChevronRight className="h-4 w-4 rotate-90" />
      </Button>
    </div>
  );
}

/** Everything about one day, without leaving the grid. */
export function CoveragePanel({
  rota,
  date,
  days,
  onClose,
}: {
  rota: Rota;
  date: string;
  days: string[];
  onClose: () => void;
}) {
  const d = rota.day(date);
  const working = rota.data.codes.find(c => c.isWorkingShift);
  const relief = working ? rota.reliefCandidates(date, 'All', working.code).slice(0, 4) : [];
  return (
    <SheetShell title={`Coverage · ${shortDate(date)}`} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        {[
          ['On duty', d.onDuty],
          ['Target', d.target],
          ['Shortfall', Math.max(0, d.target - d.onDuty)],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-md border border-border px-2 py-1.5">
            <div className="font-mono text-base tabular-nums">{value as number}</div>
            <div className="text-[10px] text-muted-foreground">{label as string}</div>
          </div>
        ))}
      </div>
      <dl className="mt-2 space-y-1 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Managers + PIC</dt>
          <dd className="font-mono tabular-nums">{d.managersAndPics}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Manager on duty</dt>
          <dd className={cn('truncate', d.tooFewManagers && 'font-semibold text-destructive')}>{d.mod.join(', ') || '—'}</dd>
        </div>
        {Object.entries(d.byDept).map(([dept, n]) => (
          <div key={dept} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{dept}</dt>
            <dd className="font-mono tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-3 text-xs font-semibold">Hourly cover</h3>
      <div className="mt-1 flex items-end gap-0.5" aria-hidden="true">
        {d.hourly.map((n, i) => (
          <div key={i} className="flex-1 rounded-sm bg-primary/70" style={{ height: `${Math.max(2, n * 6)}px` }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>05:00</span>
        <span>23:00</span>
      </div>
      <h3 className="mt-3 text-xs font-semibold">Available relief</h3>
      {relief.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">Nobody free to cover this day.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-xs">
          {relief.map(r => (
            <li key={r.staff.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{r.staff.name}</span>
              <span className={cn('shrink-0 text-[10px]', r.eligible ? 'text-success' : 'text-warning')}>
                {r.eligible ? `free · ${r.weekDays}/${r.staff.weeklyCapDays}` : r.issues.join(', ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Button asChild variant="outline" size="sm" className="flex-1">
          <Link to="/daily" search={{ date }}>
            Open Day Board <ExternalLink className="ml-1 h-3.5 w-3.5" />
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link to="/analytics" search={{ tab: 'coverage' }}>
            Coverage report
          </Link>
        </Button>
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">
        {days.length} day{days.length === 1 ? '' : 's'} in view · targets come from Setup.
      </p>
    </SheetShell>
  );
}

/** Everything about one person, without adding columns to the grid. */
export function PersonPanel({ rota, staff, ym, onClose }: { rota: Rota; staff: Staff; ym: string; onClose: () => void }) {
  const days = useMemo(() => monthDays(ym), [ym]);
  const m = useMemo(() => personMonth(rota, staff, days), [rota, staff, days]);
  const week = rota.weekTotal(staff.id, mondayOf(days.find(d => d >= todayIso()) ?? days[0]));
  const leave = (rota.data.leaveRequests ?? []).filter(
    r => r.staffId === staff.id && r.status === 'Approved' && r.fromDate >= days[0],
  );
  return (
    <SheetShell title={staff.name} subtitle={`${staff.department} · ${staff.role}`} onClose={onClose}>
      <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
        {[
          ['Days', m.days],
          ['Hours', m.paidHours],
          ['Off', m.off],
          ['Sick', m.sick],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-md border border-border px-1 py-1">
            <div className="font-mono text-sm tabular-nums">{value as number}</div>
            <div className="text-[10px] text-muted-foreground">{label as string}</div>
          </div>
        ))}
      </div>
      <dl className="mt-2 space-y-1 text-xs">
        <Row label="Weekly cap" value={`${staff.weeklyCapDays} days`} />
        <Row label={`Week of ${shortDate(days[0])}`} value={`${week} scheduled`} />
        <Row label="Short rest gaps" value={String(m.shortRests ?? 0)} warn={(m.shortRests ?? 0) > 0} />
        <Row label="Closing shifts" value={String(m.closing)} />
        <Row label="Weekend days" value={String(m.weekend)} />
        <Row label="Certificate" value={staff.certExpiryDate ? staff.certExpiryDate : 'not recorded'} />
      </dl>
      <h3 className="mt-3 text-xs font-semibold">Qualifications</h3>
      <p className="text-xs text-muted-foreground">{staff.skills.length ? staff.skills.join(' · ') : 'None recorded'}</p>
      <h3 className="mt-3 text-xs font-semibold">Approved leave in {monthLabel(ym)}</h3>
      {leave.length === 0 ? (
        <p className="text-xs text-muted-foreground">None.</p>
      ) : (
        <ul className="space-y-0.5 text-xs">
          {leave.map(r => (
            <li key={r.id}>
              {shortDate(r.fromDate)} → {shortDate(r.toDate)} · {r.leaveType}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Button asChild variant="outline" size="sm" className="flex-1">
          <Link to="/setup">
            <Users className="mr-1 h-3.5 w-3.5" /> Staff record
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link to="/analytics">Insights</Link>
        </Button>
      </div>
    </SheetShell>
  );
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('font-mono tabular-nums', warn && 'font-semibold text-destructive')}>{value}</dd>
    </div>
  );
}

/** One dialog shape for both panels: a sheet on a phone, a centred card on a desktop. */
function SheetShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open onOpenChange={v => !v && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85dvh] overflow-auto max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
      >
        <DialogTitle className="text-sm">
          {title}
          {subtitle && <span className="block text-xs font-normal text-muted-foreground">{subtitle}</span>}
        </DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
