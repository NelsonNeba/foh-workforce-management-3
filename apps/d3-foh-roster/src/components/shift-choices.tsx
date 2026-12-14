import { useMemo } from 'react';
import { cn } from '@project/components/lib/utils';
import { shiftChoices, shortCode, type ShiftChoice } from '../lib/shift-choices';
import type { Rota } from '../lib/rota';
import type { Staff } from '../lib/types';

/**
 * The one shift picker. Schedule wraps it in a popover on a cell; Auto Schedule wraps it in a dialog.
 * It is deliberately plain buttons: a manager choosing 30 shifts an hour should never wait for a menu.
 *
 * There are no section headings. The codes are ordered by start time, the three they worked lately come first,
 * and a hairline separates the non-working statuses — five rows of uppercase text and ~70px less to scroll,
 * without hiding anything. The week cap is stated once in the header rather than under every working choice,
 * because on a given date every working choice adds the same day.
 */
export function ShiftChoices({
  rota,
  staff,
  date,
  onSet,
}: {
  rota: Rota;
  staff: Staff;
  date: string;
  onSet: (code: string) => void;
}) {
  const current = rota.get(staff.id, date);
  const week = rota.weekState(staff, date);
  const choices = useMemo(() => shiftChoices(rota, staff, date), [rota, staff, date]);

  // Recent first in the order they were worked, then the rest by start time; statuses keep the codes' order.
  const { shifts, statuses } = useMemo(() => {
    const startOf = (code: string) => rota.times(code)?.start ?? 0;
    const working = choices
      .filter(c => c.group !== 'Non-working')
      .sort((a, b) => {
        const ra = a.group === 'Recent' ? 0 : 1;
        const rb = b.group === 'Recent' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return ra === 0 ? 0 : startOf(a.code) - startOf(b.code);
      });
    return { shifts: working, statuses: choices.filter(c => c.group === 'Non-working') };
  }, [choices, rota]);

  const option = (c: ShiftChoice) => (
    <button
      key={c.code}
      type="button"
      onClick={() => onSet(c.code)}
      aria-pressed={c.code === current}
      aria-label={[c.code, c.hours > 0 ? `${c.hours} hours` : '', ...c.notes].filter(Boolean).join(', ')}
      title={[c.code, c.hours > 0 ? `${c.hours}h` : '', ...c.notes].filter(Boolean).join(' · ')}
      className={cn(
        'picker-row rounded-md border px-1.5 py-1 text-left leading-tight transition-colors',
        c.code === current ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:bg-muted',
      )}
    >
      <span className="flex items-center gap-1">
        <span
          className="inline-block size-2 shrink-0 rounded-full"
          style={{ backgroundColor: rota.codes.get(c.code)?.colorHex }}
        />
        <span className="truncate font-mono">{shortCode(c.code)}</span>
      </span>
      {c.notes.length > 0 && (
        <span className="mt-0.5 block truncate text-[10px] font-normal text-warning">{c.notes[0]}</span>
      )}
    </button>
  );

  return (
    <div className="w-full min-w-0 space-y-2 text-xs">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{staff.name}</span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-[10px] text-muted-foreground">{rota.label(current) || 'empty'}</span>
          <button
            type="button"
            onClick={() => onSet('')}
            aria-label="Clear this cell"
            className="text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Clear
          </button>
        </span>
      </div>
      {week.atCap && (
        <p className="text-[10px] font-medium text-warning">
          {week.total}/{week.cap} days this week — {week.over ? 'over the cap' : 'at the cap'}
        </p>
      )}
      <div className="grid grid-cols-2 gap-1">{shifts.map(option)}</div>
      {statuses.length > 0 && (
        <>
          <div className="border-t border-border" />
          <div className="grid grid-cols-3 gap-1">{statuses.map(option)}</div>
        </>
      )}
    </div>
  );
}
