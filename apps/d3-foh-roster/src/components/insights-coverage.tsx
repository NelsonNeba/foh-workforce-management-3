import { useMemo, useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarCheck2, ChevronLeft, ChevronRight, UserPlus } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { DatePicker } from '@project/components/ui/date-picker';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { Switch } from '@project/components/ui/switch';
import { Label } from '@project/components/ui/label';
import { cn } from '@project/components/lib/utils';
import { Pill, SearchInput, ShiftChip, Stat } from './bits';
import { useMonthRota, useRosterMutation } from '../lib/queries';
import { addDays, DOW, dow, HOURS, monthDays, monthLabel, shortDate, todayIso, toIso, ymOf } from '../lib/rota';
import { saveEntries } from '../lib/roster.functions';
import type { DeptGroupFilter } from '../lib/types';

export function CoveragePanel({
  ym,
  filter,
  date,
  onDate,
  monthly,
  changeMode,
}: {
  ym: string;
  filter: DeptGroupFilter;
  date?: string;
  monthly: boolean;
  changeMode: (monthly: boolean) => void;
  onDate: (d: string) => void;
}) {
  const today = todayIso();
  const { rota } = useMonthRota(ym);

  const mDays = monthDays(ym);
  const activeDays = mDays.filter(d => rota.activeDates.has(d));
  const stats = activeDays.map(d => rota.day(d, filter));

  const selectedDate = useMemo(() => {
    if (date && ymOf(date) === ym) return date;
    if (ymOf(today) === ym) return today;
    return activeDays[0] ?? mDays[0];
  }, [date, ym, today, activeDays, mDays]);

  const selectDate = onDate;

  const avg = stats.length ? stats.reduce((a, s) => a + s.onDuty, 0) / stats.length : 0;
  const lowest = stats.reduce<(typeof stats)[number] | null>((m, s) => (!m || s.onDuty < m.onDuty ? s : m), null);
  const below = stats.filter(s => s.belowTarget).length;
  const fewMgr = stats.filter(s => s.tooFewManagers).length;
  const chart = stats.map(s => ({
    date: s.date,
    day: Number(s.date.slice(8)),
    label: shortDate(s.date),
    onDuty: s.onDuty,
    target: s.target,
    below: s.belowTarget,
    selected: s.date === selectedDate,
  }));
  const maxHourly = Math.max(1, ...stats.flatMap(s => s.hourly));
  const dayStats = rota.day(selectedDate, filter);

  return (
    <div>
      <div className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-4">
        <button className="text-left" onClick={() => changeMode(true)}>
          <Stat label="Avg on duty" value={stats.length ? avg.toFixed(1) : '—'} hint={`${stats.length} rostered days`} />
        </button>
        <button className="text-left" disabled={!lowest} onClick={() => lowest && selectDate(lowest.date)}>
          <Stat label="Lowest day" value={lowest?.onDuty ?? '—'} hint={lowest ? shortDate(lowest.date) : undefined} />
        </button>
        {(['belowTarget', 'tooFewManagers'] as const).map(k => {
          const dates = stats.filter(s => s[k]);
          const count = k === 'belowTarget' ? below : fewMgr;
          return (
            <button
              key={k}
              className="text-left"
              disabled={!dates.length}
              onClick={() => selectDate(dates[(dates.findIndex(s => s.date === selectedDate) + 1) % dates.length].date)}
            >
              <Stat
                label={k === 'belowTarget' ? 'Below target' : 'Manager shortfalls'}
                value={stats.length ? count : '—'}
                hint={count ? 'Next affected day →' : undefined}
                tone={count ? 'bad' : undefined}
              />
            </button>
          );
        })}
      </div>
      <div className="mb-2 flex gap-1 text-xs">
        {['Daily coverage', 'Monthly analysis'].map((label, i) => (
          <button
            key={label}
            aria-pressed={monthly === Boolean(i)}
            className="min-h-11 rounded-full px-3 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => changeMode(Boolean(i))}
          >
            {label}
          </button>
        ))}
      </div>
      {monthly ? (
        <>
          {/* Monthly Daily Staffing Chart + Heatmap */}
          {activeDays.length === 0 ? (
            <p className="mb-4 rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
              No shifts rostered in {monthLabel(ym)} yet.
            </p>
          ) : (
            <div className="mb-5 grid gap-4 xl:grid-cols-[1.15fr_1fr]">
              <div className="rounded-lg border border-border bg-card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold">Daily staffing vs minimum cover</h2>
                  <span className="text-xs text-muted-foreground">Click any bar to inspect day</span>
                </div>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={chart}
                      onClick={state => {
                        const payload = state?.activePayload?.[0]?.payload as { date?: string } | undefined;
                        if (payload?.date) selectDate(payload.date);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} />
                      <Tooltip labelFormatter={(_, items) => items?.[0]?.payload?.label ?? ''} />
                      <Bar dataKey="onDuty" name="On duty" radius={[3, 3, 0, 0]} className="cursor-pointer">
                        {chart.map(c => (
                          <Cell
                            key={c.date}
                            fill={
                              c.selected
                                ? 'hsl(var(--primary))'
                                : c.below
                                  ? 'hsl(var(--destructive))'
                                  : 'hsl(var(--chart-2))'
                            }
                          />
                        ))}
                      </Bar>
                      <Line dataKey="target" name="Target" stroke="currentColor" strokeWidth={2} dot={false} type="step" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="overflow-auto rounded-lg border border-border bg-card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-semibold">Hourly staffing heatmap</h2>
                  <span className="text-xs text-muted-foreground">Click row to drill down</span>
                </div>
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      <th />
                      {HOURS.map(h => (
                        <th key={h} className="min-w-[22px] font-mono font-normal text-muted-foreground">
                          {String(h).padStart(2, '0')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {stats.map(s => {
                      const isSelected = s.date === selectedDate;
                      return (
                        <tr
                          key={s.date}
                          onClick={() => selectDate(s.date)}
                          className={cn(
                            'cursor-pointer transition-colors hover:bg-muted/50',
                            isSelected && 'bg-primary/10 ring-1 ring-inset ring-primary/40',
                          )}
                        >
                          <td
                            className={cn(
                              'whitespace-nowrap py-0.5 pr-2 font-semibold',
                              rota.isHoliday(s.date) && 'text-warning',
                              isSelected && 'text-primary',
                            )}
                          >
                            <button
                              className="min-h-11 min-w-11"
                              onClick={e => {
                                e.stopPropagation();
                                selectDate(s.date);
                              }}
                            >
                              {DOW[dow(s.date)]} {Number(s.date.slice(8))}
                            </button>
                          </td>
                          {s.hourly.map((n, i) => (
                            <td key={i} className="p-px">
                              <div
                                className="grid h-4 place-items-center rounded-lg font-mono text-xs tabular-nums"
                                style={{
                                  backgroundColor: `hsl(var(--chart-1) / ${n ? 0.12 + (n / maxHourly) * 0.78 : 0.03})`,
                                }}
                              >
                                {n || ''}
                              </div>
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Selected Day Drill-Down Header & Controls */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Day Drill-Down</div>
                <div className="flex items-center gap-2 text-base font-semibold tracking-[-0.02em]">
                  <span>{shortDate(selectedDate)}</span>
                  {selectedDate === today && <Pill tone="good">Today</Pill>}
                  {rota.isHoliday(selectedDate) && <Pill tone="warn">Public Holiday</Pill>}
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="rounded-full bg-muted px-2.5 py-0.5 font-mono font-semibold tabular-nums">
                  {dayStats.onDuty}/{dayStats.target} on duty · Shortfall {Math.max(0, -dayStats.gap)}
                </span>
                {dayStats.belowTarget ? <Pill tone="bad">Below target</Pill> : <Pill tone="good">At / above target</Pill>}
                <span
                  className={cn(
                    'rounded-full bg-muted px-2.5 py-0.5 font-normal',
                    dayStats.tooFewManagers && 'bg-danger-subtle font-semibold text-destructive',
                  )}
                >
                  Managers ({dayStats.mod.length}): {dayStats.mod.join(', ') || 'None'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedDate !== today && (
                <Button
                  variant="outline"
                  className="h-11 rounded-full border-primary bg-card px-3.5 text-xs font-normal text-primary hover:bg-primary/5"
                  onClick={() => selectDate(today)}
                >
                  <CalendarCheck2 className="mr-1.5 h-3.5 w-3.5" /> Today
                </Button>
              )}
              <div className="flex h-11 items-center rounded-full border border-border bg-background px-0.5">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 rounded-full"
                  onClick={() => selectDate(addDays(selectedDate, -1))}
                  aria-label="Previous day"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <div className="w-36">
                  <DatePicker
                    value={new Date(`${selectedDate}T12:00:00Z`)}
                    onChange={d => d && selectDate(toIso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))))}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 rounded-full"
                  onClick={() => selectDate(addDays(selectedDate, 1))}
                  aria-label="Next day"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>

          <Timeline st={dayStats} rota={rota} date={selectedDate} />
          <Relief date={selectedDate} filter={filter} rota={rota} />
        </>
      )}
    </div>
  );
}

function Timeline({
  st,
  rota,
  date,
}: {
  st: ReturnType<ReturnType<typeof useMonthRota>['rota']['day']>;
  rota: ReturnType<typeof useMonthRota>['rota'];
  date: string;
}) {
  const people = [...st.on].sort(
    (a, b) => (rota.times(rota.get(a.id, date))?.start ?? 0) - (rota.times(rota.get(b.id, date))?.start ?? 0),
  );
  const max = Math.max(1, ...st.hourly);
  return (
    <div className="mb-4 overflow-auto rounded-lg border border-border bg-card p-4">
      <h2 className="mb-2.5 text-xs font-semibold">Hour-by-hour coverage · {shortDate(date)} (05:00 – 00:00)</h2>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="w-40 text-left" />
            {HOURS.map(h => (
              <th key={h} className="min-w-[26px] text-center font-mono text-xs font-normal text-muted-foreground">
                {String(h).padStart(2, '0')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map(s => (
            <tr key={s.id}>
              <td className="py-0.5 pr-2">
                <span className="font-semibold">{s.name}</span>{' '}
                <span className="text-xs text-muted-foreground">{s.department}</span>
              </td>
              {HOURS.map(h => (
                <td key={h} className="p-px">
                  <div className={cn('h-4 rounded-lg', rota.covers(s.id, date, h) ? 'bg-primary' : 'bg-muted/60')} />
                </td>
              ))}
            </tr>
          ))}
          <tr className="border-t border-border">
            <td className="pt-1.5 font-semibold">Staff per hour</td>
            {st.hourly.map((n, i) => (
              <td key={i} className="p-px pt-1.5">
                <div
                  className="grid h-6 place-items-center rounded-lg font-mono text-xs font-semibold tabular-nums"
                  style={{ backgroundColor: `hsl(var(--chart-1) / ${0.12 + (n / max) * 0.75})` }}
                >
                  {n}
                </div>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {people.length === 0 && (
        <p className="py-4 text-center text-xs text-muted-foreground">Nobody is rostered for this day yet.</p>
      )}
    </div>
  );
}

function Relief({
  date,
  filter,
  rota,
}: {
  date: string;
  filter: DeptGroupFilter;
  rota: ReturnType<typeof useMonthRota>['rota'];
}) {
  const working = rota.data.codes.filter(c => c.isWorkingShift);
  const [code, setCode] = useState(working[0]?.code ?? '');
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [q, setQ] = useState('');

  const assign = useRosterMutation(
    (staffId: string) => saveEntries({ data: { entries: [{ staffId, date, code }] } }),
    'Relief assigned',
  );
  const rawList = code ? rota.reliefCandidates(date, filter, code) : [];
  const eligibleCount = rawList.filter(c => c.eligible).length;
  const list = rawList.filter(c => {
    if (eligibleOnly && !c.eligible) return false;
    if (
      q.trim() &&
      !c.staff.name.toLowerCase().includes(q.trim().toLowerCase()) &&
      !c.staff.department.toLowerCase().includes(q.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold">
          Relief candidates · {shortDate(date)} ({eligibleCount} eligible)
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-11 items-center gap-2 rounded-full border border-border px-3">
            <Switch id="eligible-only" checked={eligibleOnly} onCheckedChange={setEligibleOnly} />
            <Label htmlFor="eligible-only" className="cursor-pointer text-xs font-normal text-muted-foreground">
              Eligible only
            </Label>
          </div>
          <SearchInput value={q} onChange={setQ} placeholder="Search candidate…" className="w-44" />
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            Cover shift
            <Select value={code} onValueChange={setCode}>
              <SelectTrigger className="h-9 w-36 rounded-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {working.map(c => (
                  <SelectItem key={c.id} value={c.code}>
                    {c.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <div className="divide-y divide-border">
        {list.map(c => (
          <div key={c.staff.id} className="flex flex-wrap items-center gap-2 py-2 text-xs">
            <div className="w-32 font-semibold">{c.staff.name}</div>
            <div className="w-24 text-muted-foreground">{c.staff.department}</div>
            <ShiftChip code={c.current} rota={rota} />
            <div className="text-muted-foreground tabular-nums">
              Week → {c.weekDays}/{c.staff.weeklyCapDays}
            </div>
            {c.eligible ? (
              <Pill tone="good">Eligible</Pill>
            ) : (
              <span className="text-destructive">{c.issues.join(' · ')}</span>
            )}
            <Button
              size="sm"
              variant={c.eligible ? 'default' : 'outline'}
              className={cn(
                'ml-auto h-11 sm:h-11 rounded-full px-3 text-xs font-normal',
                !c.eligible && 'border-primary text-primary',
              )}
              disabled={assign.isPending}
              title={assign.isPending ? 'Assigning…' : 'Assign this person to the selected day'}
              onClick={() => assign.mutate(c.staff.id)}
            >
              <UserPlus className="mr-1 h-3 w-3" /> Assign
            </Button>
          </div>
        ))}
        {list.length === 0 && (
          <p className="py-3 text-center text-xs text-muted-foreground">
            {rawList.length === 0
              ? 'Everyone in this group is already working or absent.'
              : 'No relief candidates match the current filters.'}
          </p>
        )}
      </div>
    </div>
  );
}
