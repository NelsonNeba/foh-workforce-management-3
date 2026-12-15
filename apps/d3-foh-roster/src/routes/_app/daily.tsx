import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { z } from 'zod';
import { Button } from '@project/components/ui/button';
import { DatePicker } from '@project/components/ui/date-picker';
import { Popover, PopoverContent, PopoverTrigger } from '@project/components/ui/popover';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@project/components/ui/alert-dialog';
import { DayNav, GroupTabs, PageHeader, PageSkeleton, RouteError, SectionFilter, Segmented, Stat } from '../../components/bits';
import { dailyVisualLayoutQuery, dayBoardQuery, useDayBoardRota, useRosterMutation } from '../../lib/queries';
import {
  HOURS,
  awayOn,
  monthDays,
  groupMatches,
  rosterSegments,
  sectionedDepartments,
  shortDate,
  sortBySection,
  sortStaff,
  todayIso,
  venueHour,
} from '../../lib/rota';
import { saveEntries } from '../../lib/roster.functions';
import { UnifiedApprovals } from '../../components/approvals';
import { StationBoard } from '../../components/station-board';
import { PettyCashPanel } from '../../components/petty-cash-panel';
import { meQuery } from '../../lib/queries';
import { useQuery } from '@tanstack/react-query';
import { DEPARTMENTS, GROUP_FILTERS, type GroupFilter, type Staff } from '../../lib/types';
import { cn } from '@project/components/lib/utils';

export const Route = createFileRoute('/_app/daily')({
  validateSearch: z.object({
    approvals: z.boolean().optional(),
    date: z.string().optional(),
    group: z.enum(GROUP_FILTERS).optional(),
    section: z.enum(['Opening', 'Closing']).optional(),
  }),
  loaderDeps: ({ search }) => ({ ym: (search.date ?? todayIso()).slice(0, 7) }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(dayBoardQuery(deps.ym)),
  head: () => ({ meta: [{ title: 'Day Board · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: DailyPage,
});

/** Minutes since midnight -> 24h clock. An overnight shift's end past 1440 rolls to 00:xx. */
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Name the manager on duty, but never turn the tile into a paragraph. */
function modHint(mod: string[]) {
  if (mod.length === 0) return 'none on';
  if (mod.length <= 2) return mod.join(', ');
  return `${mod.slice(0, 2).join(', ')} +${mod.length - 2}`;
}

const AWAY_LABEL: Record<string, string> = {
  Sick: 'Sick leave',
  Vacation: 'Annual leave',
  Maternity: 'Maternity leave',
  Parental: 'Parental leave',
  Bereavement: 'Bereavement leave',
};

/**
 * One day, one column, built for a phone: who is on, when they start and finish, who is away and
 * why, and where the day has a hole in it. The month grid is the wrong shape on a 390px screen, so
 * this is the view the mobile "Today" tab opens.
 */
function DailyPage() {
  const search = Route.useSearch();
  const showApprovals = search.approvals === true;
  const navigate = useNavigate();
  const date = search.date ?? todayIso();
  const group = search.group ?? 'All';
  const section = search.section;
  const { rota } = useDayBoardRota(date.slice(0, 7));
  const { data: visualLayout } = useQuery(dailyVisualLayoutQuery);
  const blockOrder = visualLayout?.blocks ?? ['approvals', 'stats', 'coverage', 'filters', 'staff', 'legend'];
  // Approving a day-off from the inbox writes the same entry the grid would.
  const decideOff = useRosterMutation(
    (v: { staffId: string; date: string; code: string }) =>
      saveEntries({ data: { entries: [{ staffId: v.staffId, date: v.date, code: v.code }] } }),
    'Day off updated',
  ).mutate;

  const setSearch = (patch: Partial<typeof search>) =>
    navigate({ to: '.', search: prev => ({ ...prev, ...patch }), replace: true });

  const staff = useMemo(
    () =>
      sortBySection(
        sortStaff(rota.staff.filter(s => groupMatches(s, group) && (!section || rota.section(s.id, [date]) === section))),
        rota,
        [date],
      ),
    [rota, group, section, date],
  );
  const day = useMemo(() => rota.day(date, group), [rota, date, group]);
  // Summary and coverage are scoped to the team filter; the section filter only narrows the staff list.
  const groupStaff = useMemo(() => rota.staff.filter(s => groupMatches(s, group)), [rota, group]);
  const sectioned = useMemo(() => sectionedDepartments(rota.staff, rota, [date], DEPARTMENTS), [rota, date]);

  const notes = useMemo(() => new Map(rota.data.entries.map(e => [`${e.staffId}|${e.date}`, e.note])), [rota]);
  const byDept = useMemo(
    () =>
      rosterSegments(staff, rota, [date], DEPARTMENTS, section, sectioned).map(seg => ({
        key: seg.key,
        dep: seg.label,
        rows: seg.staff,
        on: seg.staff.filter(s => rota.works(s.id, date)).length,
      })),
    [staff, rota, date, section, sectioned],
  );

  // Hours the day actually costs, so the board answers "what am I paying for this?" as well as "who".
  const totalHours = useMemo(
    () =>
      groupStaff.reduce((n, s) => {
        const c = rota.get(s.id, date);
        return n + (rota.works(s.id, date) ? rota.paid(c) : 0);
      }, 0),
    [groupStaff, rota, date],
  );

  const [tab, setTab] = useState<'board' | 'stations' | 'cash'>('board');
  // Money is managers' business: the tab only exists for them, and every petty cash function checks again
  // server-side, because a hidden tab is not a permission.
  const { data: me } = useQuery(meQuery);
  const maySeeCash = !!me?.isAdmin;
  const isToday = date === todayIso();
  const nowHour = venueHour();
  const onNow = isToday ? groupStaff.filter(s => rota.covers(s.id, date, nowHour)).length : null;

  // A zero hour *between* the first and last worked hour is a hole somebody can be moved to fill.
  // Zeros outside that span are just the quiet ends of the day and are not a problem.
  const holes = useMemo(() => {
    const first = day.hourly.findIndex(n => n > 0);
    if (first < 0) return [] as number[];
    let last = day.hourly.length - 1;
    while (last > first && day.hourly[last] === 0) last--;
    const out: number[] = [];
    for (let i = first; i <= last; i++) if (day.hourly[i] === 0) out.push(HOURS[i]);
    return out;
  }, [day.hourly]);

  const holidayName = rota.holidayName(date);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Day Board"
        subtitle={`${shortDate(date)} · ${day.onDuty} of ${day.target} on duty · ${Math.round(totalHours)}h`}
        nav={<DayNav date={date} onChange={d => setSearch({ date: d })} />}
        actions={
          <>
            <div className="w-[10.5rem]">
              <DatePicker
                value={new Date(`${date}T12:00:00`)}
                onChange={d => d && setSearch({ date: format(d, 'yyyy-MM-dd') })}
                placeholder="Jump to date"
                className="h-9 rounded-full bg-card text-xs"
              />
            </div>
            {!isToday && (
              <Button
                variant="ghost"
                className="h-9 rounded-full px-3 text-xs text-primary hover:bg-primary/5 hover:text-primary"
                onClick={() => setSearch({ date: todayIso() })}
              >
                Today
              </Button>
            )}
          </>
        }
      />

      <div className="mb-3 max-w-full">
        <Segmented<'board' | 'stations' | 'cash'>
          options={[
            { value: 'board', label: 'Board' },
            { value: 'stations', label: 'Stations' },
            ...(maySeeCash ? [{ value: 'cash' as const, label: 'Petty cash' }] : []),
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      <div className={tab === 'board' ? 'flex flex-col' : 'hidden'}>
      {holidayName && (
        <div className="mb-3 rounded-lg border border-warning-border/70 bg-warning-subtle px-3 py-2 text-xs text-warning">
          Public holiday · {holidayName}
        </div>
      )}

      <div id="approvals" data-foh-element="approvals" className="scroll-mt-16" style={{ order: blockOrder.indexOf('approvals') }}>
      
        <UnifiedApprovals
          rota={rota}
          days={monthDays(date.slice(0, 7))}
          onDecideOff={(s2, d, c) => decideOff({ staffId: s2, date: d, code: c })}
          defaultOpen={showApprovals}
          showEmpty
        />
      </div>

      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4" data-foh-element="stats" style={{ order: blockOrder.indexOf('stats') }}>
        <Stat label="On duty" value={day.onDuty} hint={`target ${day.target}`} />
        <Stat
          label="Gap"
          value={day.gap}
          hint={day.gap < 0 ? 'short' : day.gap === 0 ? 'on target' : 'over'}
          tone={day.gap < 0 ? 'bad' : day.gap === 0 ? 'good' : undefined}
        />
        <Stat
          label="Managers + PIC"
          value={day.managersAndPics}
          hint={`MOD: ${modHint(day.mod)}`}
          tone={day.tooFewManagers ? 'bad' : undefined}
        />
        <Stat label="Hours" value={Math.round(totalHours)} hint="scheduled" />
      </div>

      <div data-foh-element="coverage" style={{ order: blockOrder.indexOf('coverage') }}>
        <Coverage hourly={day.hourly} holes={holes} nowHour={isToday ? nowHour : null} onNow={onNow} />
      </div>


      <div className="mb-3 flex flex-wrap items-center gap-2" data-foh-element="filters" style={{ order: blockOrder.indexOf('filters') }}>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Team</span>
          <GroupTabs value={group} onChange={(g: GroupFilter) => setSearch({ group: g })} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Staff rows</span>
          <SectionFilter value={section ?? 'All'} onChange={v => setSearch({ section: v === 'All' ? undefined : v })} />
        </div>
      </div>

      <div className="space-y-3" data-foh-element="staff" style={{ order: blockOrder.indexOf('staff') }}>
        {byDept.map(({ key, dep, rows, on }) => (
          <section key={key} className="overflow-hidden rounded-lg border border-border bg-card">
            <header className="flex items-center justify-between border-b border-border px-3 py-2">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{dep}</h2>
              <span className="font-mono text-xs text-muted-foreground">
                {on}/{rows.length}
              </span>
            </header>
            <ul className="divide-y divide-border">
              {rows.map(s => (
                <DayRow key={s.id} staff={s} date={date} rota={rota} note={notes.get(`${s.id}|${date}`)} />
              ))}
            </ul>
          </section>
        ))}
        {byDept.length === 0 && (
          <p className="rounded-lg border border-border bg-card py-8 text-center text-xs text-muted-foreground">
            Nobody matches these filters on {shortDate(date)}.
          </p>
        )}
      </div>

      <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] leading-relaxed text-muted-foreground" data-foh-element="legend" style={{ order: blockOrder.indexOf('legend') }}>
        <span>
          <strong className="text-danger">!</strong> rest under {rota.settings.minRestHours}h
        </span>
        <span>
          <strong className="text-danger">▲</strong> over the weekly cap
        </span>
        <span>
          <strong className="text-violet-700 dark:text-violet-400">→</strong> {rota.settings.maxConsecutiveDays + 1}th day in a row
        </span>
      </p>
      </div>

      {tab === 'stations' && <StationBoard rota={rota} date={date} />}
      {tab === 'cash' && maySeeCash && <PettyCashPanel date={date} />}
    </div>
  );
}

/** The shape of the day: heads per hour, with any internal zero called out in words. */
function Coverage({
  hourly,
  holes,
  nowHour,
  onNow,
}: {
  hourly: number[];
  holes: number[];
  nowHour: number | null;
  onNow: number | null;
}) {
  const max = Math.max(1, ...hourly);
  return (
    <div className="mb-3 rounded-lg border border-border bg-card px-3 py-2.5">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Coverage</span>
        <span className="text-[11px] text-muted-foreground">{onNow !== null ? `${onNow} on now · ` : ''}05:00 – 23:00</span>
      </div>
      <div className="flex h-10 items-end gap-[2px]">
        {hourly.map((n, i) => {
          const h = HOURS[i];
          const isNow = nowHour === h;
          return (
            <div
              key={h}
              title={`${String(h).padStart(2, '0')}:00 - ${n} on`}
              className={cn(
                'flex-1 rounded-t-[2px]',
                n === 0 ? 'bg-destructive/35' : 'bg-primary/55',
                isNow && 'bg-primary',
              )}
              style={{ height: `${Math.max(6, (n / max) * 100)}%` }}
            />
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-muted-foreground">
        {[5, 9, 13, 17, 21, 23].map(h => (
          <span key={h}>{String(h).padStart(2, '0')}</span>
        ))}
      </div>
      {holes.length > 0 && (
        <p className="mt-1.5 text-[11px] text-destructive">
          Nobody on at {holes.map(h => `${String(h).padStart(2, '0')}:00`).join(', ')} - the day has a gap.
        </p>
      )}
    </div>
  );
}

function DayRow({
  staff,
  date,
  rota,
  note,
}: {
  staff: Staff;
  date: string;
  rota: ReturnType<typeof useDayBoardRota>['rota'];
  note?: string;
}) {
  const [open, setOpen] = useState(false);
  const [ruleConfirm, setRuleConfirm] = useState<{ code: string; issues: string[] } | null>(null);
  const save = useRosterMutation(
    (code: string) => saveEntries({ data: { entries: [{ staffId: staff.id, date, code }] } }),
    'Shift updated',
  );
  const chooseShift = (nextCode: string) => {
    const issues = rota.previewIssues(staff, date, nextCode);
    setOpen(false);
    if (issues.length) setRuleConfirm({ code: nextCode, issues });
    else save.mutate(nextCode);
  };
  const code = rota.get(staff.id, date);
  const c = rota.codes.get(code);
  const working = rota.works(staff.id, date);
  const t = working ? rota.times(code) : null;
  const away = awayOn(rota, staff.id, date);
  const f = rota.flags(staff, date);
  const marks = [
    f.shortRest && {
      glyph: '!',
      tone: 'text-danger',
      title: `Only ${Math.round(f.rest ?? 0)}h of rest since the last shift`,
    },
    f.overCap && { glyph: '▲', tone: 'text-danger', title: 'Over the weekly cap' },
    f.longRun && { glyph: '→', tone: 'text-violet-700 dark:text-violet-400', title: `${f.run} days in a row` },
  ].filter(Boolean) as { glyph: string; tone: string; title: string }[];

  // One line that answers "when are they in?" - the thing the old board left out entirely.
  const detail = working
    ? t
      ? `${hhmm(t.start)} – ${hhmm(t.end)} · ${rota.paid(code)}h${c?.breakMinutes ? ` · ${c.breakMinutes}m break` : ''}`
      : `${rota.paid(code)}h`
    : away
      ? (AWAY_LABEL[away] ?? away)
      : code
        ? rota.label(code) || code
        : f.missing
          ? 'Unassigned'
          : 'Not rostered';

  return (
    <li className="px-3 py-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <span className="truncate">{staff.name}</span>
            {staff.isManager && <span className="text-xs font-semibold text-primary">MGR</span>}
            {!staff.isManager && staff.isPic && <span className="text-xs font-semibold text-primary">PIC</span>}
            {marks.map(m => (
              <span key={m.glyph} title={m.title} className={cn('text-xs font-bold', m.tone)}>
                {m.glyph}
              </span>
            ))}
          </div>
          <div
            className={cn(
              'text-xs tracking-[-0.014em]',
              working ? 'text-muted-foreground' : away ? 'text-destructive/80' : 'text-muted-foreground',
              f.missing && !code && 'text-warning',
            )}
          >
            {detail}
          </div>
          {note && <div className="mt-0.5 truncate text-[11px] italic text-muted-foreground">{note}</div>}
        </div>

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label={`${staff.name} on ${shortDate(date)}: ${code || 'unassigned'}. Change shift`}
              disabled={save.isPending}
              className="flex h-9 min-w-[84px] shrink-0 items-center justify-center rounded-md px-2.5 font-mono text-[11px] font-semibold text-neutral-900"
              style={{ backgroundColor: code ? (c?.colorHex ?? 'hsl(var(--unassigned))') : undefined }}
            >
              {code || (away ? '—' : 'Set')}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-60 rounded-lg border-border p-2" align="end">
            <div className="mb-1.5 px-1 text-xs text-muted-foreground">Tap a shift to assign it.</div>
            <div className="grid grid-cols-2 gap-1">
              {rota.data.codes.map(sc => (
                <button
                  key={sc.id}
                  onClick={() => chooseShift(sc.code)}
                  disabled={save.isPending}
                  className={cn(
                    'rounded-lg px-2 py-1.5 text-left font-mono text-xs text-neutral-900',
                    sc.code === code && 'ring-2 ring-primary',
                  )}
                  style={{ backgroundColor: sc.colorHex }}
                >
                  {sc.code}
                </button>
              ))}
              <button
                onClick={() => chooseShift('')}
                disabled={save.isPending}
                className="rounded-lg border border-border px-2 py-1.5 text-left text-xs"
              >
                Clear
              </button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      <AlertDialog open={!!ruleConfirm} onOpenChange={open => !open && setRuleConfirm(null)}>
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Roster rule warning</AlertDialogTitle>
            <AlertDialogDescription>
              Check these warnings before changing {staff.name}'s shift on {shortDate(date)}.
            </AlertDialogDescription>
            <ul className="list-disc space-y-1 pl-5 text-sm text-warning">
              {ruleConfirm?.issues.map(issue => <li key={issue}>{issue}</li>)}
            </ul>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-10 rounded-full">Go back</AlertDialogCancel>
            <AlertDialogAction
              className="h-10 rounded-full"
              onClick={() => {
                if (ruleConfirm) save.mutate(ruleConfirm.code);
                setRuleConfirm(null);
              }}
            >
              Save anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
