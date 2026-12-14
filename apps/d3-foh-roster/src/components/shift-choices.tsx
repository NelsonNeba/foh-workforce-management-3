import { useMemo } from 'react';
import { cn } from '@project/components/lib/utils';
import { groupedChoices, shiftChoices, shortCode } from '../lib/shift-choices';
import type { Rota } from '../lib/rota';
import type { Staff } from '../lib/types';

/**
 * The one shift picker. Schedule wraps it in a popover on a cell; Auto Schedule wraps it in a dialog.
 * It is deliberately plain buttons: a manager choosing 30 shifts an hour should never wait for a menu.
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
  const choices = useMemo(() => shiftChoices(rota, staff, date), [rota, staff, date]);
  const groups = useMemo(() => groupedChoices(choices), [choices]);
  return (
    <div className="w-full min-w-0 space-y-2 text-xs">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{staff.name}</span>
        <span className="text-[10px] text-muted-foreground">{rota.label(current) || 'empty'}</span>
      </div>
      {groups.map(({ group, items }) => (
        <section key={group}>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">{group}</h3>
          <div className="grid grid-cols-2 gap-1">
            {items.map(c => (
              <button
                key={c.code}
                type="button"
                onClick={() => onSet(c.code)}
                aria-pressed={c.code === current}
                aria-label={[c.code, c.hours > 0 ? `${c.hours} hours` : '', ...c.notes].filter(Boolean).join(', ')}
                title={[c.code, ...c.notes].join(' · ')}
                className={cn(
                  'min-h-9 rounded-md border px-1.5 py-1 text-left leading-tight transition-colors',
                  c.code === current ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:bg-muted',
                )}
              >
                <span className="flex items-center gap-1">
                  <span
                    className="inline-block size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: rota.codes.get(c.code)?.colorHex }}
                  />
                  <span className="truncate font-mono">{shortCode(c.code)}</span>
                  {c.hours > 0 && <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{c.hours}h</span>}
                </span>
                {c.notes.length > 0 && (
                  <span className="mt-0.5 block truncate text-[10px] font-normal text-warning">{c.notes[0]}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      ))}
      <button
        type="button"
        onClick={() => onSet('')}
        className="min-h-9 w-full rounded-md border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted"
      >
        Clear cell
      </button>
    </div>
  );
}
