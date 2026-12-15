import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { getTeamOverview } from '../lib/roster.functions';
import { todayIso } from '../lib/rota';

export type Period = 30 | 90;

export const overviewQuery = (days: Period) => ({
  queryKey: ['team-overview', days] as const,
  queryFn: () => getTeamOverview({ data: { today: todayIso(), days } }),
});

function Delta({ value, invert = false, unit = '' }: { value: number | null; invert?: boolean; unit?: string }) {
  if (value === null) return null;
  const flat = Math.abs(value) < 0.05;
  const good = invert ? value < 0 : value > 0;
  const tone = flat ? 'text-muted-foreground' : good ? 'text-success' : 'text-destructive';
  const sign = value > 0 ? '+' : '';
  return (
    <span className={`font-mono text-xs tabular-nums ${tone}`}>{flat ? '±0' : `${sign}${value.toFixed(1)}${unit}`}</span>
  );
}

function Tile({
  label,
  value,
  hint,
  tone = '',
  delta,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: string;
  delta?: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-w-0 flex-col rounded-lg border border-border bg-card px-3 py-2.5">
      <div className="text-xs font-semibold text-muted-foreground" title={label}>
        {label}
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <span className={`font-mono text-2xl leading-none tabular-nums ${tone}`}>{value}</span>
        {delta}
      </div>
      {hint && (
        <div className="mt-1 line-clamp-2 text-xs leading-4 text-muted-foreground" title={hint}>
          {hint}
        </div>
      )}
    </div>
  );
}

const WorkforceStat = Tile;
function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-3 py-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
      </header>
      <div className="p-3">{children}</div>
    </section>
  );
}

function Bars({ rows, unit }: { rows: { label: string; value: number }[]; unit: string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <ul className="space-y-1.5">
      {rows.map(r => (
        <li key={r.label} className="grid grid-cols-[7rem_1fr_auto] items-center gap-2 text-xs">
          <span className="truncate text-muted-foreground">{r.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary/70"
              style={{ width: `${Math.round((r.value / max) * 100)}%` }}
            />
          </span>
          <span className="font-mono tabular-nums">
            {r.value} {unit}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TeamPanel({
  days,
  open,
}: {
  days: Period;
  open: (target: 'hours' | 'rest' | 'cover', date?: string) => void;
}) {
  const { data: o } = useQuery(overviewQuery(days));

  if (!o) {
    return (
      <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
        Loading the last {days} days…
      </div>
    );
  }

  const reasonRows = Object.entries(o.off.byKind).sort((a, b) => b[1] - a[1]);
  const absentToday = reasonRows.filter(([k]) => k !== 'Off' && k !== 'Holiday').reduce((a, [, n]) => a + n, 0);
  const restToday = (o.off.byKind.Off ?? 0) + (o.off.byKind.Holiday ?? 0);

  // Six fields a working roster needs: two dates, an address, a rate, an emergency contact and a pattern.
  const completeness = Math.round(
    ((o.coverage.hireDates + o.coverage.birthDates + o.coverage.emails + o.coverage.rates + o.coverage.emergency) /
      Math.max(1, o.coverage.staff * 5)) *
      100,
  );

  const pending = o.pending.leave + o.pending.swaps;
  const action = 'block min-h-11 text-left text-primary hover:underline';
  const fold = 'rounded-lg border border-border bg-card px-3 text-sm';
  const summary = 'cursor-pointer py-3 font-semibold';
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <button onClick={() => open('hours')} className="min-w-0 rounded-lg text-left hover:ring-1 hover:ring-primary">
          {' '}
          <Tile
            label="Labour hours"
            value={o.kpis.scheduledHours.toLocaleString()}
            hint={`${o.kpis.hoursPerPerson.toFixed(0)} h per person`}
            delta={<Delta value={o.deltas.scheduledHours} unit="h" />}
          />
        </button>
        <button onClick={() => open('hours')} className="min-w-0 rounded-lg text-left hover:ring-1 hover:ring-primary">
          {' '}
          <Tile
            label="Capacity used"
            value={`${o.kpis.utilisation.toFixed(0)}%`}
            hint={`of ${o.kpis.capacityHours.toLocaleString()} h`}
            delta={<Delta value={o.deltas.utilisation} unit=" pts" />}
          />
        </button>
        <Link to="/sick" className="min-w-0 rounded-lg text-left hover:ring-1 hover:ring-primary">
          {' '}
          <Tile
            label="Unplanned absence"
            value={`${o.kpis.absenceRate.toFixed(1)}%`}
            hint={`${o.kpis.sickDays} sick · ${o.kpis.unauthorisedDays} unauthorised · ${o.kpis.leaveRate.toFixed(0)}% planned leave`}
            tone={o.kpis.absenceRate > 6 ? 'text-warning' : ''}
            delta={<Delta value={o.deltas.absenceRate} invert unit=" pts" />}
          />
        </Link>
        <button onClick={() => open('rest')} className="min-w-0 rounded-lg text-left hover:ring-1 hover:ring-primary">
          {' '}
          <Tile
            label="Rest breaches"
            value={o.kpis.restBreaches}
            hint={`under ${o.minRestHours}h between shifts`}
            tone={o.kpis.restBreaches > 0 ? 'text-destructive' : ''}
            delta={<Delta value={o.deltas.restBreaches} invert />}
          />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-x-3 rounded-lg border border-border bg-card px-3 text-xs tabular-nums sm:grid-cols-4 [&>*]:flex [&>*]:min-h-11 [&>*]:items-center [&>*]:justify-between">
        <a
          href="#workforce"
          onClick={() => document.querySelector<HTMLDetailsElement>('#workforce')?.setAttribute('open', '')}
        >
          Employees <strong>{o.headcount.active}</strong>
        </a>
        <a href="#absent">
          Off today <strong>{absentToday}</strong>
        </a>
        <Link to="/daily" search={{ approvals: true }} hash="approvals">
          Pending <strong>{pending}</strong>
        </Link>
        <button onClick={() => open('cover', o.upcoming.shortDays[0])}>
          Cover · next {days}d <strong>{o.upcoming.rosteredDays ? `${o.upcoming.coverCompliance.toFixed(0)}%` : '—'}</strong>
        </button>
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        <Panel title="Needs attention">
          <div className="grid text-xs">
            <button className={action} onClick={() => open('cover', o.upcoming.shortDays[0])}>
              Cover shortfalls · {o.upcoming.coverShort} of {o.upcoming.rosteredDays} built days ·{' '}
              {o.upcoming.unrosteredDays} unbuilt →
            </button>
            <button className={action} onClick={() => open('rest')}>
              Rest breaches · {o.kpis.restBreaches} · View this month’s fatigue flags →
            </button>
            <Link
              className="flex min-h-11 items-center text-primary"
              to="/daily"
              search={{ approvals: true }}
              hash="approvals"
            >
              Pending · {o.pending.leave} leave · {o.pending.swaps} swaps →
            </Link>
          </div>
          {o.upcoming.shortDays.length > 0 && (
            <details>
              <summary className={summary}>Shortfall dates</summary>
              <div className="flex flex-wrap">
                {o.upcoming.shortDays.map(d => (
                  <button key={d} className="min-h-11 px-2 text-xs text-primary" onClick={() => open('cover', d)}>
                    {d}
                  </button>
                ))}
              </div>
            </details>
          )}
        </Panel>
        <div id="absent" className="scroll-mt-16">
          <Panel title="Absent today" subtitle={`${restToday} on rest or holiday excluded`}>
            {absentToday === 0 ? (
              <p className="text-xs text-muted-foreground">Nobody is absent today.</p>
            ) : (
              <Bars
                rows={reasonRows
                  .filter(([k]) => k !== 'Off' && k !== 'Holiday')
                  .map(([kind, n]) => ({ label: kind, value: n }))}
                unit="people"
              />
            )}
          </Panel>
        </div>{' '}
        <Panel title="Headcount by department" subtitle="active staff, bands merged back to their department">
          <Bars rows={o.departments.map(d => ({ label: d.department, value: d.people }))} unit="people" />
        </Panel>
        <Panel title="Days off taken this year, by type" subtitle="approved leave requests plus sickness episodes">
          {o.daysOff.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No approved leave or sickness recorded this year yet. Unpaid leave is not counted until it stops painting
              ‘Off’.
            </p>
          ) : (
            <Bars rows={o.daysOff.map(d => ({ label: d.type, value: d.days }))} unit="days" />
          )}
        </Panel>
      </div>
      <details className={fold}>
        <summary className={summary}>Team milestones</summary>
        <div className="grid gap-2 pb-3 lg:grid-cols-2">
          {' '}
          <Panel
            title={`Birthdays - next ${o.window} days`}
            subtitle={o.canSeeBirthdays ? 'date of birth is manager-only' : undefined}
          >
            {!o.canSeeBirthdays ? (
              <p className="text-xs text-muted-foreground">Visible to managers only.</p>
            ) : o.birthdays.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {o.coverage.birthDates === 0
                  ? 'No birth dates recorded yet - add them in Setup.'
                  : `None in the next ${o.window} days.`}
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {o.birthdays.map(b => (
                  <li key={b.name} className="flex items-center justify-between gap-2">
                    <span className="truncate">{b.name}</span>
                    <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                      {b.date.slice(5)} · {b.inDays === 0 ? 'today' : `in ${b.inDays}d`} · turns {b.years}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title={`Work anniversaries - next ${o.window} days`} subtitle="from hire dates">
            {o.anniversaries.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {o.coverage.hireDates === 0
                  ? 'No hire dates recorded yet - add them in Setup.'
                  : `None in the next ${o.window} days.`}
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {o.anniversaries.map(a => (
                  <li key={a.name} className="flex items-center justify-between gap-2">
                    <span className="truncate">{a.name}</span>
                    <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                      {a.date.slice(5)} · {a.inDays === 0 ? 'today' : `in ${a.inDays}d`} · {a.years}{' '}
                      {a.years === 1 ? 'year' : 'years'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </details>
      <details id="workforce" className={fold + ' scroll-mt-16'}>
        <summary className={summary}>Workforce details · {o.coverage.staff} on the books</summary>
        <div className="grid grid-cols-2 gap-2 pb-3">
          {' '}
          <WorkforceStat
            label="Data completeness"
            value={`${completeness}%`}
            hint={`${o.coverage.emails} of ${o.coverage.staff} have an email`}
            tone={completeness < 60 ? 'text-warning' : ''}
          />
          <WorkforceStat
            label="Avg years"
            value={o.tenure.years === null ? '—' : o.tenure.years.toFixed(1)}
            hint={o.tenure.years === null ? 'no hire dates yet' : `over ${o.tenure.coverage} of ${o.tenure.total} people`}
          />
        </div>
      </details>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer py-3">About these figures</summary>Hours and absence compare the last {days} days
        with the preceding period. Cover looks ahead. Monthly reports open on the current month. Labour cost as a percentage
        of revenue is unavailable because revenue is not recorded.
      </details>
    </div>
  );
}
