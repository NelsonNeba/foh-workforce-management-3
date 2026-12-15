import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Fragment, useCallback, useMemo } from 'react';
import { z } from 'zod';
import { AlertTriangle, CalendarCheck2, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';
import {
  RouteError,
  DeptGroupTabs,
  PageHeader,
  PageSkeleton,
  ExportMenu,
  SearchInput,
  SectionFilter,
} from '../../components/bits';
import { exportWeeklyRosterExcel } from '../../lib/export-excel';
import { rosterQuery } from '../../lib/queries';
import {
  addDays,
  DOW,
  dow,
  groupMatches,
  mondayOf,
  Rota,
  shortDate,
  sortStaff,
  todayIso,
  sortBySection,
  rosterSegments,
  sectionedDepartments,
} from '../../lib/rota';
import { DEPARTMENTS, DEPT_GROUP_FILTERS, VENUE_NAME, type Staff } from '../../lib/types';

const weekQuery = (w: string) => rosterQuery(addDays(w, -14), addDays(w, 7));

export const Route = createFileRoute('/_app/weekly')({
  validateSearch: z.object({
    week: z.string().optional(),
    filter: z.enum(DEPT_GROUP_FILTERS).optional(),
    section: z.enum(['Opening', 'Closing']).optional(),
    q: z.string().optional(),
    issuesOnly: z.boolean().optional(),
  }),
  loaderDeps: ({ search }) => ({ week: mondayOf(search.week ?? todayIso()) }),
  loader: ({ context, deps }) => context.queryClient.query(weekQuery(deps.week)),
  head: () => ({ meta: [{ title: 'Weekly Roster · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: WeeklyPage,
});

function WeeklyPage() {
  const search = Route.useSearch();
  const today = todayIso();
  const thisWeek = mondayOf(today);
  const week = mondayOf(search.week ?? today);
  const filter = search.filter ?? 'All';
  const section = search.section;
  const q = search.q ?? '';
  const issuesOnly = search.issuesOnly ?? false;

  const navigate = useNavigate();
  const { data } = useSuspenseQuery(weekQuery(week));
  const rota = useMemo(() => new Rota(data), [data]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));

  const setSearch = (patch: Partial<typeof search>) =>
    navigate({ to: '.', search: prev => ({ ...prev, ...patch }), replace: true });

  const go = (n: number) => navigate({ to: '.', search: prev => ({ ...prev, week: addDays(week, n * 7) }) });

  const hasWeeklyIssue = useCallback(
    (s: Staff) =>
      days.some(d => {
        const f = rota.flags(s, d);
        return f.longRun || f.shortRest || f.overCap || f.missing;
      }),
    [days, rota],
  );

  const allStaff = sortBySection(sortStaff(rota.staff), rota, days);
  const flaggedCount = useMemo(() => allStaff.filter(hasWeeklyIssue).length, [allStaff, hasWeeklyIssue]);

  const visibleStaff = useMemo(() => {
    const query = q.trim().toLowerCase();
    return allStaff.filter(s => {
      if (!groupMatches(s, filter)) return false;
      if (section && rota.section(s.id, days) !== section) return false;
      if (query && !s.name.toLowerCase().includes(query) && !s.role.toLowerCase().includes(query)) return false;
      if (issuesOnly && !hasWeeklyIssue(s)) return false;
      return true;
    });
  }, [allStaff, filter, q, issuesOnly, hasWeeklyIssue]);

  const sectioned = useMemo(() => sectionedDepartments(rota.staff, rota, days, DEPARTMENTS), [rota, days]);
  const segments = useMemo(
    () => rosterSegments(visibleStaff, rota, days, DEPARTMENTS, section, sectioned),
    [visibleStaff, rota, days, section],
  );
  const hasFilters = filter !== 'All' || q.trim() !== '' || issuesOnly;

  return (
    <div>
      <PageHeader
        title="Weekly Roster"
        subtitle={`${VENUE_NAME} · Week of ${shortDate(week)} – ${shortDate(days[6])}`}
        nav={
          <div className="flex h-9 items-center rounded-full border border-border bg-card px-0.5">
            <Button
              variant="ghost"
              aria-label="Previous week"
              size="icon"
              className="h-9 w-9 rounded-full"
              onClick={() => go(-1)}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="min-w-[116px] px-2.5 text-center text-xs font-semibold tracking-[-0.014em]">
              {shortDate(week)}
            </span>
            <Button
              variant="ghost"
              aria-label="Next week"
              size="icon"
              className="h-9 w-9 rounded-full"
              onClick={() => go(1)}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
        actions={
          <>
            {week !== thisWeek && (
              <Button
                variant="outline"
                onClick={() => navigate({ to: '.', search: prev => ({ ...prev, week: thisWeek }) })}
                className="h-9 rounded-full border-primary bg-card px-3.5 text-xs font-normal text-primary hover:bg-primary/5"
              >
                <CalendarCheck2 className="mr-1.5 h-3.5 w-3.5" /> This week
              </Button>
            )}
            <ExportMenu
              items={[{ label: 'Excel - this week (.xlsx)', onSelect: () => exportWeeklyRosterExcel(rota, week) }]}
            />
          </>
        }
      />

      {/* Unified Department/Group & Search Toolbar */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card p-1.5 print:hidden">
        <DeptGroupTabs value={filter} onChange={v => setSearch({ filter: v === 'All' ? undefined : v })} />
        <SectionFilter value={section ?? 'All'} onChange={v => setSearch({ section: v === 'All' ? undefined : v })} />
        <SearchInput value={q} onChange={v => setSearch({ q: v || undefined })} placeholder="Search name or role…" />
        <Button
          type="button"
          variant="outline"
          aria-pressed={issuesOnly}
          onClick={() => setSearch({ issuesOnly: !issuesOnly ? true : undefined })}
          className={cn(
            'h-9 rounded-full px-3.5 text-xs font-normal',
            flaggedCount > 0
              ? 'border-destructive text-destructive hover:bg-destructive/5'
              : 'border-primary text-primary hover:bg-primary/5',
            issuesOnly && 'bg-destructive/10 font-semibold',
          )}
        >
          <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
          Issues only ({flaggedCount})
        </Button>
        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSearch({ filter: undefined, q: undefined, issuesOnly: undefined })}
            className="h-9 rounded-full px-3 text-xs font-normal text-primary hover:bg-primary/5"
          >
            Reset ({visibleStaff.length}/{allStaff.length})
          </Button>
        )}
      </div>

      <div className="mb-3 space-y-3 md:hidden">
        {segments.length === 0 ? (
          <div className="rounded-lg border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
            No staff match the current filters.
          </div>
        ) : (
          segments.map(seg => (
            <section key={seg.key} className="overflow-hidden rounded-lg border border-border bg-card">
              <h2 className="border-b border-border bg-muted/60 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {seg.label} ({seg.staff.length})
              </h2>
              <ul className="divide-y divide-border">
                {seg.staff.map(staff => {
                  const lieu = rota.lieu(staff.id);
                  return (
                    <li key={staff.id} className="px-2.5 py-2.5">
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">{staff.name}</div>
                          <div className="truncate text-xs text-muted-foreground">{staff.role}</div>
                        </div>
                        <div className="shrink-0 text-right text-[11px] text-muted-foreground">
                          Lieu {lieu.balance.toFixed(1)} · {staff.phoneNotes.replace(/^Tel:\s*/, '') || 'No contact'}
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {days.map(d => {
                          const code = rota.get(staff.id, d);
                          const shift = rota.codes.get(code);
                          const value = shift?.isWorkingShift
                            ? String(shift.startTime ?? '').slice(0, 5) + '–' + String(shift.endTime ?? '').slice(0, 5)
                            : code || '—';
                          const todayCell = d === today;
                          return (
                            <div key={d} className={cn('min-w-0 rounded-md border px-0.5 py-1 text-center', todayCell ? 'border-primary/40 bg-primary/5' : 'border-transparent bg-muted/40')}>
                              <div className="text-[9px] font-semibold uppercase leading-3 text-muted-foreground">{DOW[dow(d)].slice(0, 2)} {Number(d.slice(8))}</div>
                              <div
                                title={shift?.isWorkingShift ? String(shift.startTime) + '–' + String(shift.endTime) : code || 'No shift'}
                                className="mt-0.5 truncate font-mono text-[10px] font-semibold leading-4"
                                style={shift?.colorHex ? { backgroundColor: shift.colorHex } : undefined}
                              >
                                {value}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="hidden overflow-auto rounded-lg border border-border bg-card print:overflow-visible print:border-0 md:block">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[hsl(var(--ink))] text-white">
              <th
                rowSpan={2}
                className="sticky left-0 z-20 bg-[hsl(var(--ink))] px-2 py-1 text-left font-semibold leading-4"
              >
                Name
              </th>
              {days.map(d => {
                const isToday = d === today;
                return (
                  <th
                    key={d}
                    colSpan={2}
                    className={cn(
                      'border-l border-white/15 px-1 py-1 text-center text-xs font-semibold leading-4',
                      rota.isHoliday(d) && 'bg-warning',
                      isToday && 'bg-primary text-white',
                    )}
                  >
                    {DOW[dow(d)].toUpperCase()} {Number(d.slice(8))}
                    {isToday && (
                      <span className="ml-1 rounded-full bg-white/20 px-1 text-[10px] leading-4 tracking-wider">TODAY</span>
                    )}
                  </th>
                );
              })}
              <th rowSpan={2} className="border-l border-white/15 px-1.5 text-center font-semibold">
                PH Lieu
              </th>
              <th rowSpan={2} className="border-l border-white/15 px-1.5 text-left font-semibold">
                Contact
              </th>
            </tr>
            <tr className="bg-[hsl(var(--ink-muted))] text-[10px] leading-3 text-white/90">
              {days.map(d => {
                const isToday = d === today;
                return (
                  <Fragment key={d}>
                    <th className={cn('border-l border-white/15 px-1 py-0.5', isToday && 'bg-primary/80 text-white')}>
                      START
                    </th>
                    <th className={cn('px-1 py-0.5', isToday && 'bg-primary/80 text-white')}>END</th>
                  </Fragment>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {segments.length === 0 ? (
              <tr>
                <td colSpan={17} className="px-6 py-6 text-center text-xs text-muted-foreground">
                  No staff match the current filters.
                </td>
              </tr>
            ) : (
              segments.map(seg => {
                const deptStaff = seg.staff;
                return (
                  <Fragment key={seg.key}>
                    <tr className="sticky top-[40px] z-10">
                      <td
                        colSpan={17}
                        className="bg-muted/95 px-2 py-0.5 text-[10px] font-semibold uppercase leading-4 tracking-widest text-muted-foreground backdrop-blur-sm"
                      >
                        <span className="sticky left-2 inline-block">
                          {seg.label} ({deptStaff.length})
                        </span>
                      </td>
                    </tr>
                    {deptStaff.map(s => {
                      const lieu = rota.lieu(s.id);
                      return (
                        <tr key={s.id} className="border-b border-border align-middle hover:bg-muted/20">
                          <td className="sticky left-0 z-10 whitespace-nowrap border-r border-border bg-card px-2 py-0.5 font-semibold leading-4">
                            {s.name}
                            <div className="text-xs font-normal leading-3 text-muted-foreground">{s.role}</div>
                          </td>
                          {days.map(d => {
                            const isToday = d === today;
                            const code = rota.get(s.id, d);
                            const c = rota.codes.get(code);
                            const bg = c?.colorHex ? { backgroundColor: c.colorHex } : undefined;
                            if (c?.isWorkingShift)
                              return (
                                <Fragment key={d}>
                                  <td
                                    className={cn(
                                      'border-l border-border px-0.5 text-center font-mono leading-4 tabular-nums text-neutral-800',
                                      isToday && !bg && 'bg-primary/5',
                                    )}
                                    style={bg}
                                  >
                                    {c.startTime}
                                  </td>
                                  <td
                                    className={cn(
                                      'px-0.5 text-center font-mono leading-4 tabular-nums text-neutral-800',
                                      isToday && !bg && 'bg-primary/5',
                                    )}
                                    style={bg}
                                  >
                                    {c.endTime}
                                  </td>
                                </Fragment>
                              );
                            return (
                              <td
                                key={d}
                                colSpan={2}
                                className={cn(
                                  'border-l border-border px-0.5 text-center text-xs font-semibold uppercase leading-4 text-neutral-700',
                                  isToday && !bg && 'bg-primary/5',
                                )}
                                style={bg}
                              >
                                {code || '—'}
                              </td>
                            );
                          })}
                          <td
                            className={cn(
                              'border-l border-border px-1.5 text-center font-mono font-semibold leading-4 tabular-nums',
                              lieu.balance > data.settings.phLieuAlert && 'text-destructive',
                            )}
                          >
                            {lieu.balance.toFixed(1)}
                          </td>
                          <td className="whitespace-nowrap border-l border-border px-1.5 text-xs text-muted-foreground">
                            {s.phoneNotes.replace(/^Tel:\s*/, '') || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
