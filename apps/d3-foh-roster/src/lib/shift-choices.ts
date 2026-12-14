import { addDays, Rota } from './rota';
import type { Staff } from './types';

export type ShiftGroup = 'Recent' | 'Opening' | 'Mid' | 'Closing' | 'Other' | 'Non-working';
export type ShiftChoice = {
  code: string;
  label: string;
  group: ShiftGroup;
  hours: number;
  notes: string[];
};

export const SHIFT_GROUP_ORDER: ShiftGroup[] = ['Recent', 'Opening', 'Mid', 'Closing', 'Other', 'Non-working'];

/**
 * A time code reads as "07-18" in the picker: the column is ~120px wide and the section heading already
 * says the time of day. Anything that is not a clock range (Off, Sick, Pending OFF) is returned untouched.
 */
export const shortCode = (code: string) => (code.includes(':') ? code.replace(/:00/g, '') : code);

/** Where a shift sits in the day, read from its own hours — never from its label. */
export function groupOfTimes(t: { start: number; end: number } | null): ShiftGroup {
  if (!t) return 'Other';
  if (t.end >= 22 * 60) return 'Closing';
  if (t.start < 10 * 60) return 'Opening';
  return 'Mid';
}

/** The codes this person actually worked lately, newest first — the fastest tap on a phone. */
export function recentCodes(rota: Rota, staff: Staff, date: string, limit = 3): string[] {
  const row = rota.grid.get(staff.id);
  if (!row) return [];
  const seen: string[] = [];
  for (let i = 1; i <= 21 && seen.length < limit; i++) {
    const code = row.get(addDays(date, -i));
    if (!code || seen.includes(code)) continue;
    if (!rota.codes.get(code)) continue;
    seen.push(code);
  }
  return seen;
}

/**
 * Every choice the picker shows, with the cost of taking it already worked out. The panel never
 * asks the manager to imagine what a shift does to rest, runs, cap or skills — it says so first.
 */
export function shiftChoices(rota: Rota, staff: Staff, date: string): ShiftChoice[] {
  const recent = recentCodes(rota, staff, date);
  return rota.data.codes.map(c => {
    const t = rota.times(c.code);
    return {
      code: c.code,
      label: c.label || c.code,
      group: recent.includes(c.code) ? 'Recent' : c.isWorkingShift ? groupOfTimes(t) : 'Non-working',
      hours: c.isWorkingShift ? rota.paid(c.code) : 0,
      notes: rota.previewIssues(staff, date, c.code),
    };
  });
}

/** Groups in display order, dropping the ones with nothing in them. */
export function groupedChoices(choices: ShiftChoice[]) {
  return SHIFT_GROUP_ORDER.map(group => ({ group, items: choices.filter(c => c.group === group) })).filter(
    g => g.items.length > 0,
  );
}
