const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const cache = path.join(process.cwd(), 'node_modules/.cache/foh-day');
fs.mkdirSync(cache, { recursive: true });
esbuild.buildSync({
  stdin: {
    contents:
      'export * from "./apps/d3-foh-roster/src/lib/day-coverage"; export {Rota} from "./apps/d3-foh-roster/src/lib/rota";',
    resolveDir: process.cwd(),
  },
  outfile: path.join(cache, 'coverage.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
});
const {
  coverageIntervals,
  coverageSteps,
  scheduledAt,
  clockLabel,
  Rota,
} = require(path.join(cache, 'coverage.cjs'));
const people = ['a', 'b', 'c', 'absent', 'unknown'].map((id) => ({
  id,
  active: true,
  absenceKind: id === 'absent' ? 'Maternity' : '',
  absenceFrom: '2026-12-01',
  absenceTo: '2026-12-31',
}));
const codes = [
  { code: 'day', startTime: '09:30', endTime: '17:00', isWorkingShift: true },
  { code: 'night', startTime: '22:00', endTime: '02:30', isWorkingShift: true },
  { code: 'untimed', startTime: '', endTime: '', isWorkingShift: true },
];
const rota = new Rota({
  staff: people,
  codes,
  entries: [
    { staffId: 'a', date: '2026-11-30', code: 'night' },
    { staffId: 'a', date: '2026-12-01', code: 'day' },
    { staffId: 'b', date: '2026-12-01', code: 'night' },
    { staffId: 'absent', date: '2026-12-01', code: 'day' },
    { staffId: 'unknown', date: '2026-12-01', code: 'untimed' },
  ],
  settings: {},
  holidays: [],
});
const intervals = coverageIntervals(rota, people, '2026-12-01');
assert.deepEqual(intervals, [
  { staffId: 'a', start: 570, end: 1020 },
  { staffId: 'a', start: 0, end: 150 },
  { staffId: 'b', start: 1320, end: 1440 },
]);
assert.equal(scheduledAt(intervals, 0), 1);
assert.equal(scheduledAt(intervals, 149), 1);
assert.equal(scheduledAt(intervals, 150), 0);
assert.equal(scheduledAt(intervals, 569), 0);
assert.equal(scheduledAt(intervals, 570), 1);
assert.equal(scheduledAt(intervals, 1020), 0);
assert.equal(scheduledAt(intervals, 1439), 1);
assert.equal(
  scheduledAt([...intervals, { staffId: 'a', start: 570, end: 600 }], 580),
  1,
);
assert.deepEqual(coverageSteps([]), [{ start: 0, end: 1440, count: 0 }]);
assert.deepEqual(
  coverageSteps(intervals).map((s) => [s.start, s.end, s.count]),
  [
    [0, 150, 1],
    [150, 570, 0],
    [570, 1020, 1],
    [1020, 1320, 0],
    [1320, 1440, 1],
  ],
);
assert.equal(clockLabel(0), '00:00');
assert.equal(clockLabel(1439), '23:59');
assert.equal(clockLabel(1440), '24:00');
console.log(
  'PASS: exact shift boundaries, half-hour changes, prior-month overnight carry, midnight clipping, absence exclusion, untimed shifts, unique people, empty chart',
);
