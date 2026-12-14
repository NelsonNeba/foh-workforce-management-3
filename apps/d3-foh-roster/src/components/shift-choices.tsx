import { useMemo } from 'react';
import { X } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { shiftChoices, shortCode, type ShiftChoice } from '../lib/shift-choices';
import { shortDate, type Rota } from '../lib/rota';
import type { Staff } from '../lib/types';

/**
 * Shift Codes carry pastel hex fills. Painted inside the popover they need their own ink: in the dark theme the
 * inherited foreground is near-white and measures 1.00-1.15:1 on these fills, while a near-black ink measures
 * 12.4-15.5:1. The note colour is pinned for the same reason (worst case 6.5:1), because --warning flips to a
 * light amber in dark mode and would vanish on a pastel chip.
 */
const FILL_INK = '#171717';
const NOTE_INK = '#7c2d12';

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
  // Work versus status comes from the Shift Codes row, never from paid hours: a zero-hour working code is
  // still a shift, and classifying it by hours would file it under STATUS and take it out of the grid.
  const isWork = (code: string) => rota.codes.get(code)?.isWorkingShift === true;
  const workChoices = choices.filter(c => isWork(c.code));
  const statusChoices = choices.filter(c => !isWork(c.code));
  const currentChoice = choices.find(c => c.code === current);

  const option = (c: ShiftChoice) => {
    const isCurrent = c.code === current;
    const fill = isCurrent ? undefined : rota.codes.get(c.code)?.colorHex;
    return (
      <button
        key={c.code}
        type="button"
        onClick={() => onSet(c.code)}
        aria-pressed={isCurrent}
        aria-label={[c.code, c.hours > 0 ? `${c.hours} hours` : '', ...c.notes].filter(Boolean).join(', ')}
        title={[c.code, c.hours > 0 ? `${c.hours}h` : '', ...c.notes].filter(Boolean).join(' · ')}
        className={cn(
          'flex min-h-9 flex-col justify-center rounded-md border px-1.5 py-1 text-center leading-tight transition-colors',
          isCurrent ? 'border-primary bg-primary/10 font-semibold ring-1 ring-primary' : 'border-border hover:bg-muted',
        )}
        style={{ backgroundColor: fill, color: fill ? FILL_INK : undefined }}
      >
        <span className="flex min-w-0 items-center justify-center gap-1">
          <span className="truncate font-mono">{shortCode(c.code)}</span>
        </span>
        {c.notes.length > 0 && (
          <span
            className={cn('mt-0.5 block truncate text-[10px] font-normal', !fill && 'text-warning')}
            style={fill ? { color: NOTE_INK } : undefined}
          >
            {c.notes[0]}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="w-full min-w-0 space-y-2 text-xs">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1 truncate font-semibold">
          {staff.name} <span className="text-muted-foreground">· {shortDate(date)}</span>
        </div>
        {currentChoice && (
          <span
            className="shrink-0 rounded-md border border-border px-2 py-1 text-[11px] font-medium"
            style={{
              backgroundColor: rota.codes.get(current)?.colorHex,
              color: rota.codes.get(current)?.colorHex ? FILL_INK : undefined,
            }}
            aria-label={`Current: ${currentChoice.label}`}
            title={`Current: ${currentChoice.label}`}
          >
            {shortCode(current)}
          </span>
        )}
        <button
          type="button"
          onClick={() => onSet('')}
          aria-label={`Clear ${staff.name}'s shift on ${shortDate(date)}`}
          title="Clear cell"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1">{workChoices.map(option)}</div>
      {statusChoices.length > 0 && (
        <section aria-label="Status">
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Status</h3>
          <div className="grid grid-cols-3 gap-1">{statusChoices.map(option)}</div>
        </section>
      )}
    </div>
  );
}
