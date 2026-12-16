import { VisualElement, VisualScope } from '../../components/visual-content';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@project/components/ui/popover';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@project/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@project/components/ui/dropdown-menu';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
} from 'lucide-react';
import { PageSkeleton, RouteError } from '../../components/bits';
import {
  dailyVisualLayoutQuery,
  dayBoardQuery,
  meQuery,
  useDayBoardRota,
  useRosterMutation,
} from '../../lib/queries';
import {
  addDays,
  awayOn,
  monthDays,
  groupMatches,
  rosterSegments,
  sectionedDepartments,
  shortDate,
  sortBySection,
  sortStaff,
  todayIso,
} from '../../lib/rota';
import { coverageIntervals, scheduledAt } from '../../lib/day-coverage';
import { ScheduledCoverage } from '../../components/scheduled-coverage';
import { saveEntries } from '../../lib/roster.functions';
import { UnifiedApprovals } from '../../components/approvals';
import { StationBoard } from '../../components/station-board';
import { PettyCashPanel } from '../../components/petty-cash-panel';
import { useQuery } from '@tanstack/react-query';
import { DEPARTMENTS, GROUP_FILTERS, type Staff } from '../../lib/types';
import { cn } from '@project/components/lib/utils';
import '../../day-board.css';

export const Route = createFileRoute('/_app/daily')({
  validateSearch: z.object({
    approvals: z.boolean().optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((v) => {
        const parsed = new Date(v + 'T12:00:00Z');
        return (
          !Number.isNaN(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === v
        );
      }, 'Invalid date')
      .optional(),
    group: z.enum(GROUP_FILTERS).optional(),
    section: z.enum(['Opening', 'Closing']).optional(),
  }),
  loaderDeps: ({ search }) => ({ ym: (search.date ?? todayIso()).slice(0, 7) }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(dayBoardQuery(deps.ym)),
  head: () => ({ meta: [{ title: 'Day Board · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: DailyPage,
});
/** Schedule formatting: compact shift text drops whole minutes but keeps real ones. */
const shortTime = (min: number) => hhmm(min).replace(':00', '');
const shiftText = (t: { start: number; end: number }) =>
  shortTime(t.start) + '-' + shortTime(t.end) + (t.end > 1440 ? ' +1' : '');
const hhmm = (min: number) =>
  String(Math.floor(min / 60) % 24).padStart(2, '0') +
  ':' +
  String(min % 60).padStart(2, '0');
const AWAY_LABEL: Record<string, string> = {
  Sick: 'Sick leave',
  Vacation: 'Annual leave',
  Maternity: 'Maternity leave',
  Parental: 'Parental leave',
  Bereavement: 'Bereavement leave',
};
const DEFAULT_ORDER = [
  'approvals',
  'stats',
  'filters',
  'staff',
  'coverage',
  'legend',
];
const LEGACY_ORDER = [
  'approvals',
  'stats',
  'coverage',
  'filters',
  'staff',
  'legend',
];
function DailyPage() {
  const search = Route.useSearch(),
    navigate = useNavigate();
  const date = search.date ?? todayIso(),
    group = search.group ?? 'All',
    section = search.section;
  const { rota } = useDayBoardRota(date.slice(0, 7));
  const { data: visualLayout } = useQuery(dailyVisualLayoutQuery),
    { data: me } = useQuery(meQuery);
  const rawOrder = visualLayout?.blocks;
  const blockOrder =
    !rawOrder || rawOrder.join() === LEGACY_ORDER.join()
      ? DEFAULT_ORDER
      : rawOrder;
  const order = (key: string) => ({ order: blockOrder.indexOf(key) });
  const [tab, setTab] = useState<'board' | 'stations' | 'cash'>('board');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const toggleSection = (key: string) =>
    setCollapsed((v) =>
      v.includes(key) ? v.filter((k) => k !== key) : [...v, key],
    );
  const [target, setTarget] = useState<string | null>(null);
  const [attentionOpen, setAttentionOpen] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [tick, setTick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const local = new Date(tick + rota.settings.utcOffset * 3600000);
  const isToday = date === todayIso(rota.settings.utcOffset);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const setSearch = (patch: Partial<typeof search>) =>
    navigate({
      to: '.',
      search: (prev) => ({ ...prev, ...patch }),
      replace: true,
    });
  useEffect(() => {
    if (!target) return;
    const row = document.getElementById('day-person-' + target);
    if (row) {
      row.focus({ preventScroll: true });
      row.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
        block: 'center',
      });
      setTarget(null);
    }
  }, [target, group, section, tab]);
  const jump = async (id: string) => {
    setAttentionOpen(null);
    setTab('board');
    await setSearch({ group: 'All', section: undefined });
    setTarget(id);
  };
  const reviewLeadership = () => setSummaryOpen(true);

  const staff = useMemo(
    () =>
      sortBySection(
        sortStaff(
          rota.staff.filter(
            (s) =>
              groupMatches(s, group) &&
              (!section || rota.section(s.id, [date]) === section),
          ),
        ),
        rota,
        [date],
      ),
    [rota, group, section, date],
  );
  const groupStaff = useMemo(
    () => rota.staff.filter((s) => groupMatches(s, group)),
    [rota, group],
  );
  const day = useMemo(() => rota.day(date, group), [rota, date, group]);
  const sectioned = useMemo(
    () => sectionedDepartments(rota.staff, rota, [date], DEPARTMENTS),
    [rota, date],
  );
  const segments = useMemo(
    () => rosterSegments(staff, rota, [date], DEPARTMENTS, section, sectioned),
    [staff, rota, date, section, sectioned],
  );
  const notes = useMemo(
    () =>
      new Map(rota.data.entries.map((e) => [e.staffId + '|' + e.date, e.note])),
    [rota],
  );
  const intervals = useMemo(
    () => coverageIntervals(rota, groupStaff, date),
    [rota, groupStaff, date],
  );
  const unknownTimes = groupStaff.filter(
    (s) => rota.works(s.id, date) && !rota.times(rota.get(s.id, date)),
  ).length;
  const overnight = groupStaff.filter(
    (s) => (rota.times(rota.get(s.id, date))?.end ?? 0) > 1440,
  ).length;
  const alerts = useMemo(() => {
    const categories = [
      {
        label: 'Away',
        people: [] as Staff[],
        tone: 'text-warning dark:text-warning',
      },
      {
        label: 'Unassigned',
        people: [] as Staff[],
        tone: 'text-warning dark:text-warning',
      },
      {
        label: 'Rest warning',
        people: [] as Staff[],
        tone: 'text-destructive',
      },
      {
        label: 'Weekly cap',
        people: [] as Staff[],
        tone: 'text-warning dark:text-warning',
      },
      {
        label: 'Consecutive days',
        people: [] as Staff[],
        tone: 'text-violet-700 dark:text-violet-400',
      },
    ];
    for (const s of groupStaff) {
      const f = rota.flags(s, date);
      if (awayOn(rota, s.id, date)) categories[0].people.push(s);
      if (f.missing) categories[1].people.push(s);
      if (f.shortRest) categories[2].people.push(s);
      if (f.overCap) categories[3].people.push(s);
      if (f.longRun) categories[4].people.push(s);
    }
    return categories.filter((c) => c.people.length);
  }, [rota, groupStaff, date]);
  const decideOff = useRosterMutation(
    (v: { staffId: string; date: string; code: string }) =>
      saveEntries({ data: { entries: [v] } }),
    'Day off updated',
  ).mutate;
  return (
    <VisualElement
      as="div"
      visualId="routes--app-daily-tsx-div-154-4"
      className="day-board mx-auto max-w-3xl"
    >
      <VisualElement
        as="h1"
        visualId="daily-page-title"
        visualLabel="Page heading"
        className="sr-only sm:not-sr-only sm:mb-3 sm:text-2xl sm:font-semibold"
        data-foh-element="page-title"
      >
        Day Board
      </VisualElement>
      <VisualElement
        as="div"
        visualId="daily-date-header"
        className="day-date-header"
      >
        <button
          type="button"
          aria-label="Previous day"
          onClick={() => setSearch({ date: addDays(date, -1) })}
        >
          <ChevronLeft size={20} />
        </button>
        <label className="day-date-picker">
          <span>{shortDate(date)}</span>
          <input
            type="date"
            value={date}
            aria-label="Choose board date"
            onChange={(e) =>
              e.target.value && setSearch({ date: e.target.value })
            }
          />
        </label>
        <button
          type="button"
          aria-label="Next day"
          onClick={() => setSearch({ date: addDays(date, 1) })}
        >
          <ChevronRight size={20} />
        </button>
        <button
          type="button"
          className="day-today"
          onClick={() => setSearch({ date: todayIso(rota.settings.utcOffset) })}
        >
          Today
        </button>
      </VisualElement>
      <VisualElement
        as="div"
        visualId="daily-view-bar"
        visualLabel="View switcher"
        className="day-view-bar"
      >
        <div className="day-toggle" role="group" aria-label="Board view">
          {(['board', 'stations'] as const).map((v) => (
            <button
              type="button"
              key={v}
              aria-pressed={tab === v}
              onClick={() => setTab(v)}
            >
              {v === 'board' ? 'Board' : 'Stations'}
            </button>
          ))}
        </div>
        {me?.isAdmin && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="day-actions"
                aria-label="Day Board actions"
              >
                <MoreHorizontal size={20} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="min-h-11"
                onSelect={() => setTab('cash')}
              >
                Petty cash
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {tab === 'cash' && <span className="day-muted">Petty cash</span>}
      </VisualElement>
      <div className={tab === 'board' ? 'day-blocks' : 'hidden'}>
        {rota.holidayName(date) && (
          <p className="day-holiday">
            Public holiday · {rota.holidayName(date)}
          </p>
        )}
        <VisualElement
          as="div"
          visualId="routes--app-daily-tsx-div-201-6"
          id="approvals"
          data-foh-element="approvals"
          style={order('approvals')}
        >
          <VisualElement
            as="div"
            visualId="daily-attention"
            visualLabel="Needs attention"
            className="day-attention"
          >
            <span className="sr-only">Needs attention</span>
            <div className="day-attention-chips">
              {alerts.map((c) => (
                <Popover
                  key={c.label}
                  open={attentionOpen === c.label}
                  onOpenChange={(open) =>
                    setAttentionOpen(open ? c.label : null)
                  }
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={cn('day-alert-chip', c.tone)}
                    >
                      <strong>{c.people.length}</strong>
                      <span className="day-chip-label">{c.label}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="day-board day-alert-popover"
                    align="start"
                  >
                    <h2 className="font-semibold">
                      {c.label} · {group}
                    </h2>
                    <p className="day-muted">
                      Choose a person to review their shift.
                    </p>
                    <div className="max-h-64 overflow-y-auto">
                      {c.people.map((s) => (
                        <button
                          type="button"
                          className="day-alert-person"
                          key={s.id}
                          onClick={() => jump(s.id)}
                        >
                          {s.name}
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              ))}
              {!alerts.length && !day.tooFewManagers && !day.belowTarget && (
                <span className="day-alert-chip day-alert-clear">
                  <strong>✓</strong>
                  <span className="day-chip-label">No staffing warnings</span>
                </span>
              )}
              {day.tooFewManagers && (
                <button
                  type="button"
                  className="day-alert-chip text-destructive"
                  onClick={reviewLeadership}
                >
                  <strong>!</strong>
                  <span className="day-chip-label">Manager cover · review</span>
                </button>
              )}
              {day.belowTarget && (
                <button
                  type="button"
                  className="day-alert-chip text-destructive"
                  onClick={reviewLeadership}
                >
                  <strong>{day.target - day.onDuty}</strong>
                  <span className="day-chip-label">below daily target</span>
                </button>
              )}
            </div>
          </VisualElement>
          <UnifiedApprovals
            key={date + String(search.approvals)}
            rota={rota}
            days={monthDays(date.slice(0, 7))}
            onDecideOff={(staffId, date, code) =>
              decideOff({ staffId, date, code })
            }
            defaultOpen={search.approvals === true}
          />
        </VisualElement>
        <VisualElement
          as="div"
          visualId="routes--app-daily-tsx-div-212-6"
          data-foh-element="stats"
          style={order('stats')}
        >
          <Popover open={summaryOpen} onOpenChange={setSummaryOpen}>
            <PopoverTrigger asChild>
              <VisualElement
                as="button"
                visualId="daily-stats"
                visualLabel="Staffing summary"
                type="button"
                className="day-stats"
                id="day-summary"
                aria-label="Staffing summary. View daily target and leadership details"
              >
                <span className="day-stat-item">
                  <span>Scheduled today</span>
                  <strong>{day.onDuty}</strong>
                </span>
                <span className="day-stat-item">
                  <span>Scheduled now</span>
                  <strong>
                    {isToday ? scheduledAt(intervals, minute) : '—'}
                  </strong>
                </span>
                <span className="day-stat-item">
                  <span>Managers / PIC</span>
                  <strong>{day.managersAndPics}</strong>
                </span>
              </VisualElement>
            </PopoverTrigger>
            <PopoverContent
              className="day-board day-person-detail"
              align="start"
            >
              <h2 className="font-semibold">
                {group} · daily target {day.target}
              </h2>
              <p>
                Daily target counts people scheduled for the date, not
                simultaneous coverage.
              </p>
              <p>
                Managers on duty across the venue:{' '}
                {day.mod.join(', ') || 'None'}. Minimum managers per day:{' '}
                {rota.settings.minManagersPerDay}.
              </p>
              <p className="day-muted">
                {!isToday ? 'Scheduled now is available for today only. ' : ''}
                {unknownTimes
                  ? 'Scheduled now excludes ' +
                    unknownTimes +
                    ' shift(s) without clock times.'
                  : 'Select the coverage panel for headcount at each time.'}
              </p>
            </PopoverContent>
          </Popover>
        </VisualElement>
        <VisualElement
          as="div"
          visualId="routes--app-daily-tsx-div-234-6"
          className="day-filters"
          data-foh-element="filters"
          style={order('filters')}
        >
          <VisualElement
            as="div"
            visualId="daily-team-filter"
            visualLabel="Team filter"
            className="day-team-filter"
            role="group"
            aria-label="Filter team"
          >
            {GROUP_FILTERS.map((g) => (
              <button
                type="button"
                key={g}
                aria-pressed={group === g}
                onClick={() => setSearch({ group: g })}
              >
                {g}
              </button>
            ))}
          </VisualElement>
          <label className="day-section-filter">
            <span className="sr-only">Filter staff by part of day</span>
            <select
              aria-label="Filter staff by part of day"
              value={section ?? 'All'}
              onChange={(e) =>
                setSearch({
                  section:
                    e.target.value === 'All'
                      ? undefined
                      : (e.target.value as 'Opening' | 'Closing'),
                })
              }
            >
              <option value="All">All shifts</option>
              <option value="Opening">Opening</option>
              <option value="Closing">Closing</option>
            </select>
          </label>
        </VisualElement>
        <VisualElement
          as="div"
          visualId="routes--app-daily-tsx-div-245-6"
          className="day-staff"
          data-foh-element="staff"
          style={order('staff')}
        >
          {segments.map((seg) => (
            <VisualElement
              as="section"
              visualId="routes--app-daily-tsx-section-247-10"
              visualInstance={seg.key}
              key={seg.key}
              className="day-team-card"
            >
              <header>
                <button
                  type="button"
                  className="day-section-toggle"
                  aria-expanded={!collapsed.includes(seg.key)}
                  onClick={() => toggleSection(seg.key)}
                >
                  <ChevronDown
                    className={cn(
                      'h-3 w-3 shrink-0 transition-transform',
                      collapsed.includes(seg.key) && '-rotate-90',
                    )}
                  />
                  <VisualElement
                    as="h2"
                    visualId="routes--app-daily-tsx-h2-249-14"
                    className="day-section-title"
                  >
                    {seg.label} (
                    {seg.staff.filter((s) => rota.works(s.id, date)).length})
                  </VisualElement>
                </button>
              </header>
              <ul hidden={collapsed.includes(seg.key)}>
                {seg.staff.map((s) => (
                  <VisualScope
                    visualId="routes--app-daily-tsx-DayRow-256-16"
                    visualInstance={s.id}
                    key={s.id}
                  >
                    <DayRow
                      staff={s}
                      date={date}
                      rota={rota}
                      note={notes.get(s.id + '|' + date)}
                    />
                  </VisualScope>
                ))}
              </ul>
            </VisualElement>
          ))}
          {!segments.length && (
            <VisualElement
              as="p"
              visualId="daily-empty"
              visualLabel="Empty state"
              className="day-empty"
            >
              Nobody matches these filters.{' '}
              <button
                type="button"
                onClick={() => setSearch({ group: 'All', section: undefined })}
              >
                Clear filters
              </button>
            </VisualElement>
          )}
        </VisualElement>
        <VisualElement
          as="div"
          visualId="routes--app-daily-tsx-div-229-6"
          data-foh-element="coverage"
          style={order('coverage')}
        >
          <ScheduledCoverage
            key={date + group}
            intervals={intervals}
            nowMinute={isToday ? minute : null}
            team={group}
            unknownTimes={unknownTimes}
            overnight={overnight}
          />
        </VisualElement>
        <VisualElement
          as="p"
          visualId="routes--app-daily-tsx-p-268-6"
          className="day-footnote"
          data-foh-element="legend"
          style={order('legend')}
        >
          Venue time · Select a name for roster warnings and notes. Select a
          shift to change it.
        </VisualElement>
      </div>
      {tab === 'stations' && <StationBoard rota={rota} date={date} />}
      {tab === 'cash' && me?.isAdmin && <PettyCashPanel date={date} />}
    </VisualElement>
  );
}

function shiftInk(hex?: string) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return '#111827';
  const rgb = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) =>
      v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4),
    );
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.179
    ? '#111111'
    : '#ffffff';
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
  const [ruleConfirm, setRuleConfirm] = useState<{
    code: string;
    issues: string[];
  } | null>(null);
  const save = useRosterMutation(
    (code: string) =>
      saveEntries({ data: { entries: [{ staffId: staff.id, date, code }] } }),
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
      glyph: 'Rest warning',
      tone: 'text-danger',
      title: 'Rest below the configured minimum',
    },
    f.overCap && {
      glyph: 'Weekly cap',
      tone: 'text-danger',
      title: 'Over the weekly cap',
    },
    f.longRun && {
      glyph: 'Consecutive days',
      tone: 'text-violet-700 dark:text-violet-400',
      title: `${f.run} days in a row`,
    },
  ].filter(Boolean) as { glyph: string; tone: string; title: string }[];

  const detail = working
    ? 'Scheduled'
    : away
      ? (AWAY_LABEL[away] ?? away)
      : code
        ? rota.label(code) || code
        : f.missing
          ? 'Unassigned'
          : 'Not rostered';
  const shiftLabel = t ? shiftText(t) : code || (away ? 'Away' : 'Set shift');

  return (
    <VisualElement
      as="li"
      visualId="routes--app-daily-tsx-li-391-4"
      id={'day-person-' + staff.id}
      tabIndex={-1}
      className="day-person px-3 py-2"
    >
      <VisualElement
        as="div"
        visualId="routes--app-daily-tsx-div-392-6"
        className="flex items-start gap-2"
      >
        <VisualElement
          as="div"
          visualId="routes--app-daily-tsx-div-393-8"
          className="min-w-0 flex-1"
        >
          <Popover>
            <PopoverTrigger asChild>
              <VisualElement
                as="button"
                type="button"
                visualId="routes--app-daily-tsx-span-395-12"
                className="day-name"
                aria-label={
                  staff.name +
                  '. View details' +
                  (marks.length
                    ? ' and ' + marks.length + ' roster warnings'
                    : '')
                }
              >
                <span>{staff.name}</span>
                {staff.isManager && <small className="day-role">MGR</small>}
                {!staff.isManager && staff.isPic && (
                  <small className="day-role">PIC</small>
                )}
              </VisualElement>
            </PopoverTrigger>
            <PopoverContent
              className="day-board day-person-detail"
              align="start"
            >
              <h3 className="font-semibold">{staff.name}</h3>
              <p>
                {detail} · {staff.department}
              </p>
              {marks.length > 0 ? (
                <ul>
                  {marks.map((m) => (
                    <li key={m.glyph}>
                      <strong>{m.glyph}:</strong> {m.title}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="day-muted">No roster rule warnings.</p>
              )}
              {note && <p>{note}</p>}
            </PopoverContent>
          </Popover>

          <VisualElement
            as="div"
            visualId="routes--app-daily-tsx-div-404-10"
            className={cn(
              'text-sm tracking-[-0.014em]',
              working
                ? 'text-muted-foreground'
                : away
                  ? 'text-destructive/80'
                  : 'text-muted-foreground',
              f.missing && !code && 'text-warning',
            )}
          >
            {detail}
            {marks.length > 0 && (
              <span className="day-row-warning">
                {' '}
                · {marks.map((m) => m.glyph).join(', ')}
              </span>
            )}
          </VisualElement>
          {note && (
            <VisualElement
              as="div"
              visualId="routes--app-daily-tsx-div-413-19"
              className="mt-0.5 line-clamp-2 text-sm italic text-muted-foreground"
            >
              {note}
            </VisualElement>
          )}
        </VisualElement>

        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <VisualElement
              as="button"
              visualId="routes--app-daily-tsx-button-418-12"
              type="button"
              aria-label={`${staff.name} on ${shortDate(date)}: ${shiftLabel}. Change shift`}
              disabled={save.isPending}
              className="day-shift flex min-h-11 min-w-[112px] shrink-0 items-center justify-center rounded-md px-2.5 font-mono text-sm font-semibold text-neutral-900"
              style={{
                backgroundColor: c?.colorHex ?? '#e2e8f0',
                color: shiftInk(c?.colorHex),
              }}
            >
              {shiftLabel}
            </VisualElement>
          </PopoverTrigger>
          <PopoverContent
            className="w-60 rounded-lg border-border p-2"
            align="end"
          >
            <VisualElement
              as="div"
              visualId="routes--app-daily-tsx-div-429-12"
              className="mb-1.5 px-1 text-xs text-muted-foreground"
            >
              Tap a shift to assign it.
            </VisualElement>
            <VisualElement
              as="div"
              visualId="routes--app-daily-tsx-div-430-12"
              className="grid grid-cols-2 gap-1"
            >
              {rota.data.codes.map((sc) => (
                <VisualElement
                  as="button"
                  visualId="routes--app-daily-tsx-button-432-16"
                  visualInstance={sc.id}
                  key={sc.id}
                  onClick={() => chooseShift(sc.code)}
                  disabled={save.isPending}
                  className={cn(
                    'min-h-11 rounded-lg px-2 py-1.5 text-left font-mono text-sm text-neutral-900 active:opacity-70',
                    sc.code === code && 'ring-2 ring-primary',
                  )}
                  style={{
                    backgroundColor: sc.colorHex || '#e2e8f0',
                    color: shiftInk(sc.colorHex),
                  }}
                >
                  {sc.code}
                </VisualElement>
              ))}
              <VisualElement
                as="button"
                visualId="routes--app-daily-tsx-button-445-14"
                onClick={() => chooseShift('')}
                disabled={save.isPending}
                className="min-h-11 rounded-lg border border-border px-2 py-1.5 text-left text-sm active:opacity-70"
              >
                Clear
              </VisualElement>
            </VisualElement>
          </PopoverContent>
        </Popover>
      </VisualElement>
      <AlertDialog
        open={!!ruleConfirm}
        onOpenChange={(open) => !open && setRuleConfirm(null)}
      >
        <AlertDialogContent className="rounded-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Roster rule warning</AlertDialogTitle>
            <AlertDialogDescription>
              Check these warnings before changing {staff.name}'s shift on{' '}
              {shortDate(date)}.
            </AlertDialogDescription>
            <VisualElement
              as="ul"
              visualId="routes--app-daily-tsx-ul-463-12"
              className="list-disc space-y-1 pl-5 text-sm text-warning"
            >
              {ruleConfirm?.issues.map((issue) => (
                <VisualElement
                  as="li"
                  visualId="routes--app-daily-tsx-li-464-48"
                  visualInstance={issue}
                  key={issue}
                >
                  {issue}
                </VisualElement>
              ))}
            </VisualElement>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11 rounded-full">
              Go back
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-11 rounded-full"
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
    </VisualElement>
  );
}
