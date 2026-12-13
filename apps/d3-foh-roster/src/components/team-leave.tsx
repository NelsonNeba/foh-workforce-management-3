import { Pill } from './bits';
import { dow, shortDate, todayIso, type Rota } from '../lib/rota';
import type { Staff } from '../lib/types';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/**
 * F4: the month at a glance, so three people off the same weekend is visible before it is approved
 * rather than after. Reads the rota's own classifier, so what counts as away is whatever Kind says.
 */
export function TeamLeaveStrip({ rota, days }: { rota: Rota; days: string[] }) {
  const staff = rota.staff.filter(s => s.active);
  const byDay = new Map(days.map(d => [d, staff.filter(s => ['Vacation', 'Sick'].includes(rota.kind(rota.get(s.id, d))))]));
  const busiest = Math.max(0, ...[...byDay.values()].map(list => list.length));
  const lead = (dow(days[0]) + 6) % 7;

  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold">Team leave at a glance</h2>
        <p className="text-xs text-muted-foreground">
          {busiest === 0
            ? 'Nobody is off this month.'
            : `Busiest day: ${busiest} away${busiest >= 3 ? ' — check cover' : ''}.`}
        </p>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-[10px] text-muted-foreground sm:gap-1">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
          <div key={d} className="text-center">
            {d}
          </div>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-0.5 sm:gap-1">
        {Array.from({ length: lead }, (_, i) => (
          <div key={`pad${i}`} />
        ))}
        {days.map(d => {
          const away = byDay.get(d) ?? [];
          const heavy = away.length >= 3;
          return (
            <div
              key={d}
              className={`min-h-[52px] rounded-md border p-1 ${heavy ? 'border-warning-border bg-warning-subtle dark:bg-warning/30' : 'border-border bg-background'}`}
              title={away.length ? `${shortDate(d)}: ${away.map(s => s.name).join(', ')}` : shortDate(d)}
            >
              <div className="font-mono text-[10px] text-muted-foreground">{Number(d.slice(8, 10))}</div>
              <div className="flex flex-wrap gap-0.5">
                {away.slice(0, 4).map(s => (
                  <span key={s.id} className="rounded-lg bg-foreground/10 px-1 text-[10px] font-semibold leading-4">
                    {initials(s.name)}
                  </span>
                ))}
                {away.length > 4 && <span className="text-[10px] text-muted-foreground">+{away.length - 4}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * F5: certificates the rota can't see. Expired or expiring within 30 days, nearest first.
 * Surfaced, not enforced: whether an expired certificate stops a shift is a policy call.
 */
export function CertWatch({ staff }: { staff: Staff[] }) {
  const today = todayIso();
  const diff = (iso: string) =>
    Math.round((new Date(`${iso}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86_400_000);
  const rows = staff
    .filter(s => s.active && /^\d{4}-\d{2}-\d{2}$/.test(s.certExpiryDate))
    .map(s => ({ s, days: diff(s.certExpiryDate) }))
    .filter(x => x.days <= 30)
    .sort((a, b) => a.days - b.days);

  return (
    <section className="overflow-auto rounded-lg border border-border bg-card">
      <h2 className="border-b border-border px-4 py-2.5 text-xs font-semibold">
        Certificates — expired or expiring within 30 days
      </h2>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-xs text-muted-foreground">
          None. {staff.filter(s => s.active && !s.certExpiryDate).length} staff have no certificate date on file, so they
          can't appear here either.
        </p>
      ) : (
        <table className="w-full text-xs">
          <thead className="border-b border-border text-left text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-semibold">Staff</th>
              <th className="px-4 py-2 font-semibold">Department</th>
              <th className="px-4 py-2 font-semibold">Expires</th>
              <th className="px-4 py-2 text-right font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, days }) => (
              <tr key={s.id} className="border-b border-border/60 last:border-0">
                <td className="px-4 py-2">{s.name}</td>
                <td className="px-4 py-2 text-muted-foreground">{s.department}</td>
                <td className="px-4 py-2 font-mono">{s.certExpiryDate}</td>
                <td className="px-4 py-2 text-right">
                  <Pill tone={days < 0 ? 'bad' : days <= 14 ? 'warn' : 'muted'}>
                    {days < 0 ? `${-days} days ago` : days === 0 ? 'today' : `in ${days} days`}
                  </Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
