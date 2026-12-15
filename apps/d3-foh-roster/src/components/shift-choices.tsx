import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@project/components/lib/utils';
import { shiftChoices, shortCode, type ShiftChoice } from '../lib/shift-choices';
import { previewGlyphs } from '../lib/flags';
import { shortDate, type Rota } from '../lib/rota';
import type { Staff } from '../lib/types';

/**
 * Shift Codes carry pastel hex fills. Painted inside the popover they need their own ink: in the dark theme the
 * inherited foreground is near-white and measures 1.00-1.15:1 on these fills, while a near-black ink measures
 * 12.4-15.5:1. The rule marks use the grid's own glyphs and tones, so a mark means the same thing here as there.
 */
const FILL_INK = '#171717';

/**
 * The one shift picker. Schedule wraps it in a popover on a cell; Auto Schedule wraps it in a dialog.
 * It is deliberately plain buttons: a manager choosing 30 shifts an hour should never wait for a menu.
 *
 * The chips are the schedule's own chip: 30px with 11px mono below 1024px, 24px with 12px mono above it, so
 * the picker reads as the same material as the grid it edits. A choice that would break a rule wears a marker
 * rather than a sentence: at four columns a chip is ~61px, and "5h rest before" truncates to "5h res..." there.
 * The reason is one hover or focus away, in the line under the grid, and it is always in the button's accessible
 * name so nothing depends on pointing at it.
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
  const flagged = choices.filter(c => c.notes.length > 0);
  // The reason for whichever marked option the pointer or the keyboard is on; null falls back to the count.
  const [hint, setHint] = useState<string | null>(null);

  const option = (c: ShiftChoice) => {
    const isCurrent = c.code === current;
    const fill = isCurrent ? undefined : rota.codes.get(c.code)?.colorHex;
    const reason = c.notes.join(' · ');
    // One plate, exactly as the grid shows one shape per cell. Two plates (~27px) overlapped the centred code on a
    // 61px chip, so the chip carries the highest-priority shape and every rule is named in text and to a reader.
    const allMarks = previewGlyphs(c.notes, 5);
    const marks = allMarks.slice(0, 1);
    return (
      <button
        key={c.code}
        type="button"
        onClick={() => onSet(c.code)}
        onMouseEnter={() => setHint(reason || null)}
        onMouseLeave={() => setHint(null)}
        onFocus={() => setHint(reason || null)}
        onBlur={() => setHint(null)}
        aria-pressed={isCurrent}
        aria-label={[c.code, c.hours > 0 ? `${c.hours} hours` : '', ...c.notes].filter(Boolean).join(', ')}
        title={[c.code, c.hours > 0 ? `${c.hours}h` : '', ...c.notes].filter(Boolean).join(' · ')}
        className={cn(
          // The same chip as a schedule cell: h-30/11px below 1024, h-24/12px above it, mono, leading-none.
          'relative flex h-[30px] items-center justify-center overflow-hidden whitespace-nowrap rounded-md border px-0.5',
          'text-center font-mono text-[11px] leading-none transition-colors lg:h-[24px] lg:px-1 lg:text-xs',
          isCurrent ? 'border-primary bg-primary/10 font-semibold ring-1 ring-primary' : 'border-border hover:bg-muted',
        )}
        style={{ backgroundColor: fill, color: fill ? FILL_INK : undefined }}
      >
        <span className="truncate font-mono">{shortCode(c.code)}</span>
        {marks.length > 0 && (
          <>
            <span aria-hidden="true" className="pointer-events-none absolute -right-0.5 -top-0.5 flex gap-px">
              {marks.map(m => (
                <span
                  key={m.kind}
                  className={cn('rounded-[3px] bg-white px-0.5 text-[10px] font-bold leading-[12px] shadow-sm', m.tone)}
                >
                  {m.char}
                </span>
              ))}
            </span>
            <span className="sr-only">{allMarks.map(m => m.label).join(', ')}</span>
          </>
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
            className="shrink-0 rounded-md border border-border px-2 py-1 text-[11px] font-semibold"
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
      {(hint || flagged.length > 0) && (
        <p className={cn('text-[10px] leading-tight', hint ? 'font-semibold text-warning' : 'text-muted-foreground')}>
          {hint ?? `${flagged.length} of ${choices.length} would break a rule`}
        </p>
      )}
    </div>
  );
}
