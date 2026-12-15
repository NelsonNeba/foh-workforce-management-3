import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { Fragment, useMemo, useState } from 'react';
import { z } from 'zod';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { cn } from '@project/components/lib/utils';
import {
  RouteError,
  DeptGroupTabs,
  ExportMenu,
  PageHeader,
  PageSkeleton,
  Pill,
  RouteMonthNav,
  SearchInput,
  SortableHeader,
  Stat,
  type SortState,
} from '../../components/bits';
import { exportMonthlyTotalsExcel } from '../../lib/export-excel';
import { CoveragePanel } from '../../components/insights-coverage';
import { TeamPanel, overviewQuery, type Period } from '../../components/insights-team';
import { CertWatch, TeamLeaveStrip } from '../../components/team-leave';
import { monthQuery, useMonthRota } from '../../lib/queries';
import {
  groupMatches,
  monthDays,
  monthLabel,
  personMonth,
  shortDate,
  sickDaysInRange,
  sortStaff,
  todayIso,
  weeksTouching,
} from '../../lib/rota';
import { DEPARTMENTS, DEPT_GROUP_FILTERS, GROUPS } from '../../lib/types';

export const Route = createFileRoute('/_app/analytics')({
  validateSearch: z.object({
    month: z.string().optional(),
    tab: z.enum(['overview', 'totals', 'compliance', 'coverage']).optional(),
    days: z.coerce.number().optional(),
    date: z.string().optional(),
    filter: z.enum(DEPT_GROUP_FILTERS).optional(),
    q: z.string().optional(),
    report: z.enum(['Summary', 'Attendance', 'Fatigue']).optional(),
    monthly: z.boolean().optional(),
    issue: z.enum(['cap', 'runs', 'rests']).optional(),
    flaggedOnly: z.boolean().optional(),
  }),
  loaderDeps: ({ search }) => ({
    ym: search.month ?? todayIso().slice(0, 7),
    days: (search.days === 90 ? 90 : 30) as Period,
    overview: (search.tab ?? 'overview') === 'overview',
  }),
  loader: async ({ context, deps }) => {
    // The Overview tab is the default, so its 30/90-day payload is fetched with the page rather
    // than after hydration. The other tabs are month-scoped and already covered by monthQuery.
    const [month] = await Promise.all([
      context.queryClient.ensureQueryData(monthQuery(deps.ym)),
      deps.overview ? context.queryClient.ensureQueryData(overviewQuery(deps.days)) : undefined,
    ]);
    return month;
  },
  head: () => ({ meta: [{ title: 'Insights · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: AnalyticsPage,
});

type TotalsSortKey =
  | 'name'
  | 'days'
  | 'off'
  | 'vacation'
  | 'leave'
  | 'sick'
  | 'absent'
  | 'ph'
  | 'paidHours'
  | 'avgRest'
  | 'max7Short'
  | 'volatility'
  | 'max14Hours'
  | 'weekendShare'
  | 'closing';
type AuditSortKey = 'name' | 'department' | 'overCapWeeks' | 'maxRun' | 'shortRests' | 'weekend';

function conditionalCellClass(
  kind: 'rest' | 'short7' | 'flip' | 'hrs14' | 'weekend' | 'sick',
  val: number | null,
  minRest: number,
) {
  if (val === null) return '';
  if (kind === 'sick') {
    return val > 0 ? 'bg-danger-subtle font-semibold text-destructive' : '';
  }
  if (kind === 'rest') {
    if (val < minRest) return 'bg-danger-subtle font-semibold text-destructive';
    if (val < minRest + 1.5) return 'bg-warning-subtle/90 font-semibold text-warning';
    return '';
  }
  if (kind === 'short7') {
    if (val >= 2) return 'bg-danger-subtle font-semibold text-destructive';
    if (val === 1) return 'bg-warning-subtle/90 font-semibold text-warning';
    return '';
  }
  if (kind === 'flip') {
    if (val > 0.45) return 'bg-danger-subtle font-semibold text-destructive';
    if (val > 0.25) return 'bg-warning-subtle/90 font-semibold text-warning';
    return '';
  }
  if (kind === 'hrs14') {
    if (val > 110) return 'bg-danger-subtle font-semibold text-destructive';
    if (val > 96) return 'bg-warning-subtle/90 font-semibold text-warning';
    return '';
  }
  if (kind === 'weekend') {
    if (val > 0.65) return 'bg-warning-subtle/90 font-semibold text-warning';
    return '';
  }
  return '';
}

function AnalyticsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const ym = search.month ?? todayIso().slice(0, 7);
  const tab = search.tab ?? 'overview';
  const period: Period = search.days === 90 ? 90 : 30;
  const filter = search.filter ?? 'All';
  const q = search.q ?? '';
  const issue = search.issue;
  const report = search.report ?? 'Summary';
  const [expanded, setExpanded] = useState<string | null>(null);
  const flaggedOnly = search.flaggedOnly ?? false;

  const [totalsSort, setTotalsSort] = useState<SortState<TotalsSortKey>>(null);
  const [auditSort, setAuditSort] = useState<SortState<AuditSortKey>>(null);

  const { rota, data } = useMonthRota(ym);
  const days = monthDays(ym);
  const weeks = weeksTouching(days);
  const min = data.settings.minRestHours;
  const staff = useMemo(() => sortStaff(rota.staff), [rota.staff]);

  const setSearch = (patch: Partial<typeof search>) =>
    navigate({ to: '.', search: prev => ({ ...prev, ...patch }), replace: true });

  const allRows = useMemo(
    () =>
      staff.map(s => {
        // Sick comes from the episode log as well as the cells - the ledger must agree with the Absence Log.
        const m = { ...personMonth(rota, s, days), sick: sickDaysInRange(rota, s.id, days) };
        const wk = weeks.map(w => rota.weekTotal(s.id, w));
        const overCapWeeks = wk.filter(n => n > s.weeklyCapDays).length;
        const hasComplianceViolation = overCapWeeks > 0 || m.maxRun > data.settings.maxConsecutiveDays || m.shortRests > 0;
        const hasFatigueFlag =
          (m.avgRest !== null && m.avgRest < min) || m.max7Short > 0 || m.volatility > 0.3 || m.max14Hours > 100;
        return { s, m, weeks: wk, overCapWeeks, hasComplianceViolation, hasFatigueFlag };
      }),
    [staff, rota, days, weeks, data.settings.maxConsecutiveDays, min],
  );

  const attention = useMemo(
    () =>
      days
        .filter(d => rota.activeDates.has(d))
        .map(d => rota.day(d))
        .filter(st => st.tooFewManagers || st.belowTarget),
    [days, rota],
  );
  const overCap = allRows.reduce((a, r) => a + r.overCapWeeks, 0);
  const shortRests = allRows.reduce((a, r) => a + r.m.shortRests, 0);
  const longRuns = allRows.filter(r => r.m.maxRun > data.settings.maxConsecutiveDays).length;
  const fatigueCount = allRows.filter(r => r.hasFatigueFlag).length;
  const violationCount = allRows.filter(r => r.hasComplianceViolation).length;

  const owed = useMemo(
    () =>
      staff
        .map(s => ({ s, l: rota.lieu(s.id) }))
        .filter(x => x.l.balance > data.settings.phLieuAlert)
        .sort((a, b) => b.l.balance - a.l.balance),
    [staff, rota, data.settings.phLieuAlert],
  );

  const baseFiltered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return allRows.filter(r => {
      if (!groupMatches(r.s, filter)) return false;
      if (query && !r.s.name.toLowerCase().includes(query) && !r.s.role.toLowerCase().includes(query)) return false;
      if (issue === 'cap' && !r.overCapWeeks) return false;
      if (issue === 'runs' && r.m.maxRun <= data.settings.maxConsecutiveDays) return false;
      if (issue === 'rests' && !r.m.shortRests) return false;
      if (flaggedOnly) {
        return tab === 'totals' ? r.hasFatigueFlag : r.hasComplianceViolation;
      }
      return true;
    });
  }, [allRows, filter, q, flaggedOnly, tab, issue, data.settings.maxConsecutiveDays]);

  const sortedTotals = useMemo(() => {
    if (!totalsSort) return baseFiltered;
    const mul = totalsSort.dir === 'asc' ? 1 : -1;
    return [...baseFiltered].sort((a, b) => {
      if (totalsSort.key === 'name') return a.s.name.localeCompare(b.s.name) * mul;
      if (totalsSort.key === 'avgRest') {
        const av = a.m.avgRest ?? (totalsSort.dir === 'asc' ? Infinity : -Infinity);
        const bv = b.m.avgRest ?? (totalsSort.dir === 'asc' ? Infinity : -Infinity);
        return (av - bv) * mul;
      }
      return (a.m[totalsSort.key] - b.m[totalsSort.key]) * mul;
    });
  }, [baseFiltered, totalsSort]);

  const sortedAudit = useMemo(() => {
    if (!auditSort) return baseFiltered;
    const mul = auditSort.dir === 'asc' ? 1 : -1;
    return [...baseFiltered].sort((a, b) => {
      if (auditSort.key === 'name') return a.s.name.localeCompare(b.s.name) * mul;
      if (auditSort.key === 'department') return a.s.department.localeCompare(b.s.department) * mul;
      if (auditSort.key === 'overCapWeeks') return (a.overCapWeeks - b.overCapWeeks) * mul;
      return (a.m[auditSort.key] - b.m[auditSort.key]) * mul;
    });
  }, [baseFiltered, auditSort]);

  const visibleDepartments = DEPARTMENTS.filter(d => baseFiltered.some(x => x.s.department === d));
  const hasFilters =
    !!issue || filter !== 'All' || q.trim() !== '' || flaggedOnly || totalsSort !== null || auditSort !== null;
  const activeFlagCount = tab === 'totals' ? fatigueCount : violationCount;

  type Row = (typeof allRows)[number];
  const labels: Record<TotalsSortKey | 'flags', string> = {
    name: 'Employee',
    days: 'Days',
    off: 'Off',
    vacation: 'Vacation',
    leave: 'Leave',
    sick: 'Sick',
    absent: 'Absent',
    ph: 'PH',
    paidHours: 'Hours',
    avgRest: 'Avg rest',
    max7Short: '7d short rests',
    volatility: 'Shift-flip',
    max14Hours: '14d max hrs',
    weekendShare: 'Weekend %',
    closing: 'Close / 05:00',
    flags: 'Fatigue flags',
  };
  type Key = keyof typeof labels;
  const views: Record<typeof report, Key[]> = {
    Summary: ['days', 'paidHours', 'off', 'leave', 'sick', 'flags'],
    Attendance: ['days', 'off', 'vacation', 'leave', 'sick', 'absent', 'ph'],
    Fatigue: ['paidHours', 'avgRest', 'max7Short', 'volatility', 'max14Hours', 'weekendShare', 'closing'],
  };
  const keys = views[report];
  const detailKeys = (Object.keys(labels) as Key[]).filter(k => k !== 'name');
  function metric({ m, hasFatigueFlag }: Row, k: Key) {
    if (k === 'flags') return hasFatigueFlag ? <strong className="text-destructive">Flagged</strong> : '—';
    if (k === 'name') return null;
    const kind = (
      {
        avgRest: 'rest',
        max7Short: 'short7',
        volatility: 'flip',
        max14Hours: 'hrs14',
        weekendShare: 'weekend',
        sick: 'sick',
      } as const
    )[k as 'avgRest' | 'max7Short' | 'volatility' | 'max14Hours' | 'weekendShare' | 'sick'];
    const tone = kind ? conditionalCellClass(kind, m[k], min) : k === 'absent' && m.absent ? 'text-destructive' : '';
    const value =
      k === 'avgRest'
        ? m.avgRest === null
          ? '—'
          : `${m.avgRest.toFixed(1)}h`
        : k === 'volatility' || k === 'weekendShare'
          ? `${Math.round(m[k] * 100)}%`
          : k === 'closing'
            ? `${m.closing} / ${m.early}`
            : m[k];
    return (
      <span className={cn('rounded px-1', tone)}>
        {tone.includes('destructive') ? '! ' : tone.includes('warning') ? '△ ' : ''}
        {value}
      </span>
    );
  }
  function details(row: Row) {
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 bg-muted/30 p-3 text-xs sm:grid-cols-3 xl:grid-cols-5">
        {detailKeys.map(k => (
          <div key={k} className="flex flex-wrap justify-between gap-1">
            <dt>{labels[k]}</dt>
            <dd>{metric(row, k)}</dd>
          </div>
        ))}
      </dl>
    );
  }
  function renderTotalsRow(row: Row) {
    const id = row.s.id;
    const show = expanded === id;
    return (
      <Fragment key={id}>
        <tr className="border-t border-border">
          <td className="sticky left-0 bg-card px-2">
            <button
              aria-expanded={show}
              className="min-h-9 text-left font-semibold text-primary"
              onClick={() => setExpanded(show ? null : id)}
            >
              {show ? '−' : '+'} {row.s.name} <span className="font-normal text-muted-foreground">{row.s.department}</span>
            </button>
          </td>
          {keys.map(k => (
            <td key={k} className="px-2 text-right">
              {metric(row, k)}
            </td>
          ))}
        </tr>
        {show && (
          <tr>
            <td colSpan={keys.length + 1}>{details(row)}</td>
          </tr>
        )}
      </Fragment>
    );
  }
  const goDate = (date: string) => setSearch({ date, month: date.slice(0, 7), tab: 'coverage', monthly: false });
  const frame =
    'max-h-[68dvh] overflow-auto rounded-lg border border-border bg-card print:max-h-none print:overflow-visible [&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-muted [&_th:first-child]:left-0 [&_th:first-child]:z-20 [&_td:first-child]:sticky [&_td:first-child]:left-0 [&_td:first-child]:bg-card [&_tbody_tr]:h-9';
  return (
    <div className="insights min-w-0 [&_button>div>.truncate]:whitespace-normal [&_button>div>.truncate]:normal-case [&_button>div>.truncate]:tracking-normal [&_button>div.flex.h-full]:px-3 [&_h1]:text-[22px] [&_h2]:text-sm [&_button]:touch-manipulation">
      <PageHeader
        title="Insights"
        subtitle={
          tab === 'overview'
            ? `Last ${period} days against the ${period} before it - hours, coverage and absence`
            : tab === 'coverage'
              ? `${monthLabel(ym)} · coverage, hourly staffing and relief`
              : `Monthly hours, fatigue metrics & rule audit - ${monthLabel(ym)}`
        }
        nav={
          tab === 'overview' ? (
            <div className="flex gap-1">
              {([30, 90] as const).map(d => (
                <button
                  key={d}
                  className="min-h-11 rounded-full px-3 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  aria-pressed={period === d}
                  onClick={() => setSearch({ days: d })}
                >
                  {d}d
                </button>
              ))}
            </div>
          ) : (
            <RouteMonthNav ym={ym} />
          )
        }
        actions={
          tab === 'totals' || tab === 'compliance' ? (
            <ExportMenu
              items={[{ label: 'Excel - one row per staff member', onSelect: () => exportMonthlyTotalsExcel(rota, ym) }]}
            />
          ) : undefined
        }
      />
      <Tabs
        value={tab}
        onValueChange={v => setSearch({ tab: v === 'overview' ? undefined : (v as 'totals' | 'compliance' | 'coverage') })}
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <TabsList className="h-auto max-w-full flex-wrap rounded-full border border-border bg-card p-0.5">
            <TabsTrigger
              value="overview"
              className="min-h-11 rounded-full px-1 sm:px-3 text-xs font-normal data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Overview
            </TabsTrigger>
            <TabsTrigger
              value="totals"
              className="min-h-11 rounded-full px-1 sm:px-3 text-xs font-normal data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Totals
            </TabsTrigger>
            <TabsTrigger
              value="compliance"
              className="min-h-11 rounded-full px-1 sm:px-3 text-xs font-normal data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Compliance
              {(attention.length > 0 || violationCount > 0) && (
                <span className="ml-1.5 rounded-full bg-danger-subtle px-1.5 py-0.5 text-xs font-semibold text-destructive">
                  {attention.length + violationCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="coverage"
              className="min-h-11 rounded-full px-1 sm:px-3 text-xs font-normal data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Coverage
            </TabsTrigger>
          </TabsList>

          {tab !== 'overview' && (
            <div className="flex flex-wrap items-center gap-2">
              <DeptGroupTabs value={filter} onChange={v => setSearch({ filter: v === 'All' ? undefined : v })} />
              {(tab === 'totals' || tab === 'compliance') && (
                <>
                  <SearchInput
                    value={q}
                    onChange={v => setSearch({ q: v || undefined })}
                    placeholder="Search name or role…"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-pressed={flaggedOnly}
                    onClick={() => setSearch({ issue: undefined, flaggedOnly: !flaggedOnly ? true : undefined })}
                    className={cn(
                      'min-h-11 rounded-full px-3.5 text-xs font-normal',
                      activeFlagCount > 0
                        ? 'border-destructive text-destructive hover:bg-destructive/5'
                        : 'border-primary text-primary hover:bg-primary/5',
                      flaggedOnly && 'bg-destructive/10 font-semibold',
                    )}
                  >
                    <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
                    {tab === 'totals' ? `Fatigue flags (${fatigueCount})` : `Violations only (${violationCount})`}
                  </Button>
                  {hasFilters && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setTotalsSort(null);
                        setAuditSort(null);
                        setSearch({ issue: undefined, filter: undefined, q: undefined, flaggedOnly: undefined });
                      }}
                      className="h-9 min-h-11 rounded-full px-1 sm:px-3 text-xs font-normal text-primary hover:bg-primary/5"
                    >
                      Reset ({baseFiltered.length}/{allRows.length})
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {(tab === 'totals' || tab === 'compliance') && (
          <>
            <div className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-4">
              <button
                className="text-left"
                onClick={() => {
                  if (attention.length) goDate(attention[0].date);
                  else setSearch({ tab: 'coverage', monthly: true });
                }}
              >
                <Stat
                  label="Days to review"
                  value={attention.length}
                  hint="Venue · cover or managers"
                  tone={attention.length ? 'bad' : undefined}
                />
              </button>
              {(
                [
                  ['cap', 'Weeks over cap', overCap],
                  ['runs', `Runs over ${data.settings.maxConsecutiveDays} days`, longRuns],
                  ['rests', 'Short rests', shortRests],
                ] as const
              ).map(([id, label, value]) => (
                <button
                  key={id}
                  aria-pressed={issue === id}
                  className="rounded-lg text-left aria-pressed:ring-2 aria-pressed:ring-primary"
                  onClick={() =>
                    setSearch({
                      issue: issue === id ? undefined : id,
                      flaggedOnly: undefined,
                    })
                  }
                >
                  <Stat
                    label={label}
                    value={value}
                    hint={
                      id === 'rests'
                        ? `Under ${min}h · all staff`
                        : id === 'runs'
                          ? 'People · all staff'
                          : 'Person-weeks · all staff'
                    }
                    tone={value ? 'bad' : undefined}
                  />
                </button>
              ))}
            </div>
            <details className="mb-2 text-xs">
              <summary className="cursor-pointer py-3">
                Normal · <span className="text-warning">△ Watch</span> · <span className="text-destructive">! Breach</span> ·
                Thresholds ⓘ
              </summary>
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground print:hidden">
                <span className="font-semibold uppercase tracking-wider text-foreground">Conditional highlights:</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3.5 w-5 rounded-lg bg-success-subtle border border-success-border" /> Safe
                  rest / 0 short rests
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3.5 w-5 rounded-lg bg-warning-subtle border border-warning-border" /> Watch
                  / elevated (&lt;+{1.5}h rest, &gt;96–110h/14d, &gt;25% flip, &gt;65% wknd)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3.5 w-5 rounded-lg bg-danger-subtle border border-danger-border" /> Breach (&lt;{min}h
                  rest, 2+ short rests, &gt;110h/14d, &gt;45% flip)
                </span>
              </div>
              <p>
                Fatigue filter: average rest below {min}h, any 7-day short rest, shift-flip above 30% or more than 100 hours
                in 14 days. Leave excludes vacation. Sick and unauthorised absence are highlighted separately.
              </p>
            </details>
          </>
        )}
        <TabsContent value="overview" className="mt-0">
          <TeamPanel
            days={period}
            open={(target, date) => {
              if (target === 'cover') {
                goDate(date ?? todayIso());
                return;
              }
              setTotalsSort(null);
              setSearch({
                month: todayIso().slice(0, 7),
                issue: undefined,
                q: undefined,
                filter: undefined,
                tab: 'totals',
                report: target === 'rest' ? 'Fatigue' : 'Summary',
                flaggedOnly: target === 'rest',
              });
            }}
          />
        </TabsContent>
        <TabsContent value="coverage" className="mt-0">
          <CoveragePanel
            ym={ym}
            monthly={search.monthly ?? false}
            changeMode={monthly => setSearch({ monthly })}
            filter={filter}
            date={search.date}
            onDate={goDate}
          />
        </TabsContent>

        {/* TAB 1: TOTALS & FATIGUE */}
        <TabsContent value="totals" className="mt-0 text-xs tabular-nums">
          <div className="mb-2 flex gap-1">
            {(Object.keys(views) as (typeof report)[]).map(v => (
              <button
                key={v}
                className="min-h-11 rounded-full px-3 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                aria-pressed={v === report}
                onClick={() => {
                  setTotalsSort(null);
                  setSearch({ report: v });
                }}
              >
                {v}
              </button>
            ))}
          </div>
          {!sortedTotals.length ? (
            <p>No staff match the current filters.</p>
          ) : (
            <>
              <div className="divide-y rounded-lg border bg-card md:hidden print:hidden">
                {sortedTotals.map(row => (
                  <details key={row.s.id}>
                    <summary className="cursor-pointer p-3">
                      <strong>{row.s.name}</strong> · {row.s.department}
                      <span className="mt-1 flex flex-wrap gap-2">
                        {keys.map(k => (
                          <span key={k}>
                            {labels[k]} {metric(row, k)}
                          </span>
                        ))}
                      </span>
                    </summary>
                    {details(row)}
                  </details>
                ))}
              </div>
              <div className={cn(frame, 'hidden md:block print:block')}>
                <table className="w-full border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <SortableHeader
                        label="Employee"
                        sortKey="name"
                        sort={totalsSort}
                        onSort={setTotalsSort}
                        align="left"
                        defaultDir="asc"
                      />
                      {keys.map(k =>
                        k === 'flags' ? (
                          <th key={k} className="px-2 text-right">
                            Flags
                          </th>
                        ) : (
                          <SortableHeader
                            key={k}
                            label={labels[k]}
                            sortKey={k}
                            sort={totalsSort}
                            onSort={setTotalsSort}
                            align="right"
                            defaultDir={k === 'avgRest' ? 'asc' : 'desc'}
                          />
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {totalsSort
                      ? sortedTotals.map(renderTotalsRow)
                      : visibleDepartments.map(dep => {
                          const rows = baseFiltered.filter(r => r.s.department === dep);
                          return (
                            <Fragment key={dep}>
                              {rows.map(renderTotalsRow)}
                              <tr className="bg-muted font-semibold">
                                <td className="px-2">
                                  {dep} total ({rows.length})
                                </td>
                                {keys.map(k => (
                                  <td key={k} className="px-3 text-right">
                                    {k === 'flags'
                                      ? rows.filter(r => r.hasFatigueFlag).length
                                      : k === 'name' ||
                                          [
                                            'avgRest',
                                            'max7Short',
                                            'volatility',
                                            'max14Hours',
                                            'weekendShare',
                                            'closing',
                                          ].includes(k)
                                        ? '—'
                                        : Number(rows.reduce((n, r) => n + (r.m[k] ?? 0), 0).toFixed(2))}
                                  </td>
                                ))}
                              </tr>
                            </Fragment>
                          );
                        })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </TabsContent>
        <TabsContent value="compliance" className="mt-0 space-y-2">
          <section className={frame}>
            <h2 className="border-b border-border px-4 py-2.5 text-xs font-semibold">
              Compliance audit - weekly days vs cap
            </h2>
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-xs">
              <thead className="bg-muted text-xs text-muted-foreground">
                <tr className="text-left">
                  <SortableHeader
                    label="Name"
                    sortKey="name"
                    sort={auditSort}
                    onSort={setAuditSort}
                    defaultDir="asc"
                    align="left"
                    className="px-3"
                  />
                  <SortableHeader
                    label="Dept"
                    sortKey="department"
                    sort={auditSort}
                    onSort={setAuditSort}
                    defaultDir="asc"
                    align="left"
                  />
                  {weeks.map(w => (
                    <th key={w} className="px-2 text-center font-semibold">
                      Wk {shortDate(w).slice(4)}
                    </th>
                  ))}
                  <SortableHeader label="Over-cap wks" sortKey="overCapWeeks" sort={auditSort} onSort={setAuditSort} />
                  <SortableHeader label="Peak run" sortKey="maxRun" sort={auditSort} onSort={setAuditSort} />
                  <SortableHeader label="Short rests" sortKey="shortRests" sort={auditSort} onSort={setAuditSort} />
                  <SortableHeader label="Weekend shifts" sortKey="weekend" sort={auditSort} onSort={setAuditSort} />
                </tr>
              </thead>
              <tbody>
                {sortedAudit.length === 0 ? (
                  <tr>
                    <td colSpan={weeks.length + 6} className="px-6 py-6 text-center text-xs text-muted-foreground">
                      No staff match the current audit filters.
                    </td>
                  </tr>
                ) : (
                  sortedAudit.map(({ s, m, weeks: wk, overCapWeeks }) => (
                    <tr key={s.id} className="border-t border-border hover:bg-muted/20">
                      <td className="px-3 py-1.5 font-semibold">{s.name}</td>
                      <td className="text-xs text-muted-foreground">{s.department}</td>
                      {wk.map((n, i) => (
                        <td
                          key={i}
                          className={cn(
                            'px-2 text-center font-mono tabular-nums',
                            n > s.weeklyCapDays
                              ? 'bg-danger-subtle font-semibold text-destructive'
                              : n === s.weeklyCapDays
                                ? 'bg-warning-subtle/80 text-warning'
                                : '',
                          )}
                        >
                          {n > s.weeklyCapDays ? '! ' : n === s.weeklyCapDays ? '△ ' : ''}
                          {n}/{s.weeklyCapDays}
                        </td>
                      ))}
                      <td
                        className={cn(
                          'px-2 text-center font-mono tabular-nums',
                          overCapWeeks > 0 ? 'bg-danger-subtle font-semibold text-destructive' : '',
                        )}
                      >
                        {overCapWeeks}
                      </td>
                      <td
                        className={cn(
                          'px-2 text-center font-mono tabular-nums',
                          m.maxRun > data.settings.maxConsecutiveDays
                            ? 'bg-danger-subtle font-semibold text-destructive'
                            : m.maxRun === data.settings.maxConsecutiveDays
                              ? 'bg-warning-subtle/90 font-semibold text-warning'
                              : '',
                        )}
                      >
                        {m.maxRun}
                      </td>
                      <td
                        className={cn(
                          'px-2 text-center font-mono tabular-nums',
                          conditionalCellClass('short7', m.shortRests, min),
                        )}
                      >
                        {m.shortRests}
                      </td>
                      <td
                        className={cn(
                          'px-2 text-center font-mono tabular-nums',
                          m.weekend >= 6 && 'bg-warning-subtle/90 font-semibold text-warning',
                        )}
                      >
                        {m.weekend}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>

          <TeamLeaveStrip rota={rota} days={days} />
          <CertWatch staff={staff} />
          <details open={attention.length > 0} className="overflow-auto rounded-lg border border-border bg-card">
            <summary className="cursor-pointer px-3 py-3 text-sm font-semibold">
              Days needing attention · {attention.length}
            </summary>
            {attention.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                Every rostered day has a manager and meets minimum cover.
              </p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Date</th>
                    <th>On duty</th>
                    <th>Target</th>
                    <th>Gap</th>
                    <th>Managers</th>
                    <th>Issue</th>
                  </tr>
                </thead>
                <tbody>
                  {attention.map(st => (
                    <tr key={st.date} className="border-t border-border">
                      <td className="px-4 py-1.5 font-semibold">
                        <button className="min-h-11 text-primary" onClick={() => goDate(st.date)}>
                          {shortDate(st.date)}
                        </button>
                      </td>
                      <td className="font-mono tabular-nums">{st.onDuty}</td>
                      <td className="font-mono tabular-nums">{st.target}</td>
                      <td
                        className={cn(
                          'font-mono tabular-nums',
                          st.gap < 0 ? 'bg-danger-subtle font-semibold text-destructive' : '',
                        )}
                      >
                        {st.gap}
                      </td>
                      <td
                        className={cn(
                          'font-mono tabular-nums',
                          st.tooFewManagers && 'bg-danger-subtle font-semibold text-destructive',
                        )}
                      >
                        {st.mod.length}
                      </td>
                      <td className="space-x-1">
                        {st.tooFewManagers && <Pill tone="bad">0 managers</Pill>}
                        {st.belowTarget && <Pill tone="warn">Below cover</Pill>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </details>

          <div className="grid gap-4 lg:grid-cols-2">
            <details open={owed.length > 0} className="overflow-auto rounded-lg border border-border bg-card">
              <summary className="cursor-pointer px-3 py-3 text-sm font-semibold">
                PH lieu owed above {data.settings.phLieuAlert.toFixed(1)} days · {owed.length}
              </summary>
              {owed.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">No one is over the alert threshold.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {owed.map(o => (
                    <li key={o.s.id} className="flex justify-between px-4 py-2 text-xs">
                      <span className="font-semibold">{o.s.name}</span>
                      <span className="font-mono tabular-nums text-destructive">{o.l.balance.toFixed(1)} days</span>
                    </li>
                  ))}
                </ul>
              )}
            </details>
            <details className="overflow-auto rounded-lg border border-border bg-card">
              <summary className="cursor-pointer px-3 py-3 text-sm font-semibold">
                Department group breakdown · {GROUPS.length}
              </summary>
              <table className="w-full text-xs">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Group</th>
                    <th>Staff</th>
                    <th>Days worked</th>
                    <th>Sick days</th>
                    <th>Short rests</th>
                  </tr>
                </thead>
                <tbody>
                  {GROUPS.map(g => {
                    const r = allRows.filter(x => x.s.filterGroup === g);
                    const totalSick = r.reduce((a, x) => a + x.m.sick, 0);
                    const totalShort = r.reduce((a, x) => a + x.m.shortRests, 0);
                    return (
                      <tr key={g} className="border-t border-border">
                        <td className="px-4 py-1.5 font-semibold">{g}</td>
                        <td className="font-mono tabular-nums">{r.length}</td>
                        <td className="font-mono tabular-nums">{r.reduce((a, x) => a + x.m.days, 0)}</td>
                        <td
                          className={cn(
                            'font-mono tabular-nums',
                            totalSick > 0 && 'bg-danger-subtle font-semibold text-destructive',
                          )}
                        >
                          {totalSick}
                        </td>
                        <td
                          className={cn(
                            'font-mono tabular-nums',
                            totalShort > 0 && 'bg-danger-subtle font-semibold text-destructive',
                          )}
                        >
                          {totalShort}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </details>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
