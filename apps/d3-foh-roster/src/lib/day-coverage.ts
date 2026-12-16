import { addDays, type Rota } from './rota';
import type { Staff } from './types';
export type CoverageInterval = { staffId: string; start: number; end: number };
export function coverageIntervals(
  rota: Rota,
  staff: Staff[],
  date: string,
): CoverageInterval[] {
  return staff.flatMap((s) =>
    [0, -1].flatMap((offset) => {
      const d = addDays(date, offset);
      if (!rota.works(s.id, d)) return [];
      const time = rota.times(rota.get(s.id, d));
      if (!time) return [];
      const start = Math.max(0, time.start + offset * 1440);
      const end = Math.min(1440, time.end + offset * 1440);
      return end > start ? [{ staffId: s.id, start, end }] : [];
    }),
  );
}
export function scheduledAt(intervals: CoverageInterval[], minute: number) {
  return new Set(
    intervals
      .filter((x) => x.start <= minute && minute < x.end)
      .map((x) => x.staffId),
  ).size;
}
export function coverageSteps(intervals: CoverageInterval[]) {
  const boundaries = [
    ...new Set([0, 1440, ...intervals.flatMap((x) => [x.start, x.end])]),
  ].sort((a, b) => a - b);
  return boundaries
    .slice(0, -1)
    .map((start, i) => ({
      start,
      end: boundaries[i + 1],
      count: scheduledAt(intervals, start),
    }));
}
export function clockLabel(minute: number) {
  return minute === 1440
    ? '24:00'
    : String(Math.floor(minute / 60)).padStart(2, '0') +
        ':' +
        String(minute % 60).padStart(2, '0');
}
