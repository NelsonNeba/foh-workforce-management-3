import { useState } from 'react';
import { VisualElement } from './visual-content';
import {
  clockLabel,
  coverageSteps,
  scheduledAt,
  type CoverageInterval,
} from '../lib/day-coverage';
export function ScheduledCoverage({
  intervals,
  nowMinute,
  team,
  unknownTimes,
  overnight,
}: {
  intervals: CoverageInterval[];
  nowMinute: number | null;
  team: string;
  unknownTimes: number;
  overnight: number;
}) {
  const [minute, setMinute] = useState(720);
  const steps = coverageSteps(intervals);
  const peak = Math.max(1, ...steps.map((p) => p.count));
  const x = (m: number) => 42 + (m / 1440) * 530;
  const y = (n: number) => 152 - (n / peak) * 116;
  const path = steps
    .map(
      (p, i) =>
        (i ? 'L' : 'M') + x(p.start) + ' ' + y(p.count) + ' H' + x(p.end),
    )
    .join(' ');
  const count = scheduledAt(intervals, minute);
  return (
    <VisualElement
      as="details"
      visualId="daily-scheduled-coverage"
      className="day-coverage"
    >
      <VisualElement
        as="summary"
        visualId="daily-coverage-toggle"
        className="day-coverage-summary"
      >
        <span>
          <strong>Scheduled coverage</strong>
          <span className="day-muted">
            {team} · {Math.max(...steps.map((p) => p.count))} at peak
          </span>
        </span>
        <span aria-hidden="true">⌄</span>
      </VisualElement>
      <div className="day-coverage-body">
        <p className="day-muted">
          Target not configured for time intervals. Daily staffing targets are
          not hourly requirements.
        </p>
        <div className="day-chart-legend">
          <span>
            <i className="day-line-key" />
            Scheduled staff
          </span>
          {nowMinute !== null && (
            <span>
              <i className="day-now-key" />
              Now
            </span>
          )}
        </div>
        <svg
          viewBox="0 0 600 175"
          role="img"
          aria-label={
            'Scheduled headcount for ' +
            team +
            '. Peak ' +
            Math.max(...steps.map((p) => p.count)) +
            '. Use the time control below for exact counts.'
          }
        >
          {[0, peak].map((n) => (
            <g key={n}>
              <line
                x1="42"
                x2="572"
                y1={y(n)}
                y2={y(n)}
                stroke="hsl(var(--border))"
              />
              <text
                x="30"
                y={y(n) + 7}
                textAnchor="end"
                fill="currentColor"
                fontSize="23"
              >
                {n}
              </text>
            </g>
          ))}
          <path
            d={path}
            fill="none"
            stroke="hsl(var(--primary))"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
          />
          {nowMinute !== null && (
            <line
              x1={x(nowMinute)}
              x2={x(nowMinute)}
              y1="20"
              y2="152"
              stroke="hsl(var(--foreground))"
              strokeDasharray="4 4"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <line
            x1={x(minute)}
            x2={x(minute)}
            y1="20"
            y2="152"
            stroke="hsl(var(--primary))"
            opacity=".45"
          />
          <circle
            cx={x(minute)}
            cy={y(count)}
            r="5"
            fill="hsl(var(--primary))"
          />
        </svg>
        <div className="day-chart-axis" aria-hidden="true">
          {[0, 360, 720, 1080, 1440].map((m) => (
            <span key={m}>{clockLabel(m)}</span>
          ))}
        </div>
        <label className="day-chart-control">
          <span>Explore coverage</span>
          <input
            type="range"
            min="0"
            max="1439"
            step="1"
            value={minute}
            onChange={(e) => setMinute(Number(e.target.value))}
            aria-label="Coverage time"
            aria-valuetext={
              clockLabel(minute) + ', ' + count + ' scheduled staff'
            }
          />
        </label>
        <output className="day-chart-readout" aria-live="polite">
          {clockLabel(minute)} · <strong>{count} scheduled</strong> · target not
          configured
        </output>
        <p className="day-muted">
          Calendar day, venue time. Includes shifts continuing from yesterday.
          Attendance and breaks are not measured here.
          {overnight > 0
            ? ' ' +
              overnight +
              ' shift' +
              (overnight === 1 ? ' continues' : 's continue') +
              ' into tomorrow.'
            : ''}
          {unknownTimes > 0
            ? ' ' +
              unknownTimes +
              ' working shift' +
              (unknownTimes === 1 ? ' has' : 's have') +
              ' no clock times and cannot be plotted.'
            : ''}
        </p>
      </div>
    </VisualElement>
  );
}
