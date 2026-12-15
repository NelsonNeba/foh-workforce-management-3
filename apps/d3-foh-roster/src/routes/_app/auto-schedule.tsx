import { createFileRoute, Link, useBlocker } from '@tanstack/react-router';
import { useState, useMemo, useEffect, useRef } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@project/components/ui/dialog';
import { Settings, Maximize, Minimize, Undo2, Redo2 } from 'lucide-react';
import { toast } from 'sonner';
import { RouteMonthNav, PageSkeleton, RouteError } from '../../components/bits';
import { draftIssues, buildDraft, type Issue, type Opts } from '../../lib/draft';
import { DraftPreview, DraftPicker } from '../../components/draft-preview';
import { absenceOn, addDays, mondayOf, monthDays, shortDate, sortStaff, todayIso, weeksTouching } from '../../lib/rota';
import { z } from 'zod';
import { monthQuery, useMonthRota, useRosterMutation } from '../../lib/queries';
import { saveEntries } from '../../lib/roster.functions';

type ApplyPayload = { entries: { staffId: string; date: string; code: string }[] };

export const Route = createFileRoute('/_app/auto-schedule')({
  validateSearch: z.object({ month: z.string().optional() }),
  loaderDeps: ({ search }) => ({ ym: search.month ?? todayIso().slice(0, 7) }),
  loader: ({ context, deps }) => context.queryClient.query(monthQuery(deps.ym)),
  head: () => ({ meta: [{ title: 'Auto Schedule · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: AutoSchedulePage,
});

function AutoSchedulePage() {
  const { month } = Route.useSearch();
  const ym = month ?? todayIso().slice(0, 7);
  return <Editor key={ym} ym={ym} />;
}
const pill =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-2 text-xs font-semibold hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground disabled:opacity-40 sm:px-3 [@media(pointer:fine)]:min-h-9';
const row = 'flex flex-wrap items-center gap-1';
const sheet =
  'max-h-[85dvh] overflow-auto text-sm max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none';
type Edits = Map<string, string>;
function Editor({ ym }: { ym: string }) {
  const { data } = useMonthRota(ym);
  const mDays = monthDays(ym);
  const weekOptions = weeksTouching(mDays);
  const [o, setOState] = useState<Opts>({
    mode: 'month',
    weekStart: weekOptions[1] ?? weekOptions[0],
    rotation: 1,
    // Anchoring the rotation to a fixed date silently skewed every month generated after it;
    // the anchor belongs to the current week unless the manager picks another.
    patternStart: mondayOf(todayIso()),
    enforce: true,
  });
  /** staffId|date -> code. Manual edits on top of the generated draft. */
  const [edits, setEdits] = useState<Map<string, string>>(new Map());

  const [past, P] = useState<Edits[]>([]),
    [future, F] = useState<Edits[]>([]);
  const [panel, show] = useState(''),
    [full, expand] = useState(false),
    [week, preview] = useState(''),
    [pick, select] = useState('');
  const [pending, change] = useState<Opts | null>(null);
  const [focus, jump] = useState<(Issue & { serial: number }) | null>(null);
  const [kind, filter] = useState('');
  const [cursor, move] = useState(0);
  const serial = useRef(0);
  const weekStart = weekOptions.includes(o.weekStart) ? o.weekStart : weekOptions[0];
  const days = o.mode === 'month' ? mDays : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const draft = useMemo(() => buildDraft(data, days, o, edits), [data, days.join(), o, edits]);

  const issues = useMemo(() => draftIssues(draft, days), [draft]);
  const list = issues.filter(i => !kind || i.kind === kind);
  const pos = Math.min(cursor, list.length - 1);
  const current = list[pos];
  const visible = week ? days.filter(d => mondayOf(d) === week) : days;
  const active = Array.from(draft.cells).filter(([, v]) => v.code);
  const affected = new Set(active.map(([k]) => k.split('|')[0])).size;
  const existing = data.entries.filter(e => e.code && days.includes(e.date));
  const adjusted = active.filter(([, v]) => v.swapped);
  function clear() {
    P([]);
    F([]);
    setEdits(new Map());
    jump(null);
    preview('');
    show('');
    change(null);
  }
  function record(next: Edits) {
    P([...past.slice(-99), edits]);
    F([]);
    setEdits(next);
  }
  function undo() {
    if (past.length) {
      F([edits, ...future]);
      setEdits(past[past.length - 1]);
      P(past.slice(0, -1));
    }
  }
  function redo() {
    if (future.length) {
      P([...past, edits]);
      setEdits(future[0]);
      F(future.slice(1));
    }
  }
  function setO(next: Opts) {
    if (edits.size) {
      change(next);
      show('Regenerate draft?');
    } else {
      clear();
      setOState(next);
    }
  }
  const compatible = new Map<string, string>();
  if (pending) {
    const scope = pending.mode === 'month' ? mDays : Array.from({ length: 7 }, (_, i) => addDays(pending.weekStart, i));
    const fresh = buildDraft(data, scope, pending);
    for (const [k, c] of edits) {
      const [id, d] = k.split('|');
      const s = fresh.withPattern.find(x => x.id === id);
      if (s && fresh.generated.has(k) && fresh.generated.get(k) !== c && !absenceOn(s, d) && (!c || fresh.sim.codes.has(c)))
        compatible.set(k, c);
    }
  }
  function locate(i: Issue) {
    if (week) preview(mondayOf(i.date));
    jump({ ...i, serial: ++serial.current });
    show('');
  }
  function review(k = '') {
    filter(k);
    move(0);
    show('Review issues');
  }
  const beforeByKey = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of data.entries) m.set(`${e.staffId}|${e.date}`, e.code ?? '');
    return m;
  }, [data.entries]);

  const applyPayload = (): ApplyPayload => ({
    entries: active.map(([k, v]) => {
      const [staffId, date] = k.split('|');
      return { staffId, date, code: v.code };
    }),
  });
  const undoApply = useRosterMutation(
    (payload: ApplyPayload) => saveEntries({ data: payload }),
    'Draft undone - the roster is back to how it was',
  );

  const publish = useRosterMutation(
    (payload: ApplyPayload) => saveEntries({ data: payload }),
    undefined,
    (_result, payload) => {
      clear();
      const restore: ApplyPayload = {
        entries: payload.entries.map(e => ({
          ...e,
          code: beforeByKey.get(`${e.staffId}|${e.date}`) ?? '',
        })),
      };
      toast.success('Draft applied - empty cells filled, nothing overwritten', {
        duration: 12000,
        action: { label: 'Undo', onClick: () => undoApply.mutate(restore) },
      });
    },
  );

  const busy = publish.isPending || undoApply.isPending;
  useBlocker({
    enableBeforeUnload: !!edits.size || busy,
    shouldBlockFn: () =>
      busy || (!!edits.size && !window.confirm(`Discard ${edits.size} manual edits and leave this draft?`)),
  });
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (panel || pick || busy || (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      if (e.key === 'Escape') expand(false);
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') {
        e.preventDefault();
        if (k === 'y' || e.shiftKey) redo();
        else undo();
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => {
    if (!full) return;
    const prior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prior;
    };
  }, [full]);
  const range = shortDate(days[0]) + ' – ' + shortDate(days[days.length - 1]);
  const stale = [...edits.keys()].some(k => !draft.cells.get(k)?.edited);
  const anchor = o.rotation === 2 && (
    <label>
      A starts{' '}
      <input
        className="min-h-11 rounded-lg border bg-card px-2"
        type="date"
        value={o.patternStart}
        onChange={e => e.target.value && setO({ ...o, patternStart: mondayOf(e.target.value) })}
      />
    </label>
  );
  const patterns = (
    <details>
      <summary>Staff patterns · {draft.withPattern.length}</summary>
      {sortStaff(draft.withPattern).map(s => (
        <p key={s.id}>
          {s.name} · {patternSummary(s.patternA)}
          {o.rotation === 2 && s.patternB.some(Boolean) && ' · B: ' + patternSummary(s.patternB)}
        </p>
      ))}
    </details>
  );
  return (
    <div className={full ? 'fixed inset-0 z-[45] overflow-auto bg-background p-2' : 'min-w-0'}>
      <fieldset
        disabled={busy}
        className="min-w-0 space-y-2 text-xs tabular-nums [&_summary]:cursor-pointer [&_summary]:py-3 [&_summary]:font-semibold"
      >
        <div className="flex flex-wrap items-center gap-1">
          <h1 className="mr-auto text-lg font-semibold sm:text-[22px]">Auto Schedule</h1>
          <div className="order-last w-full sm:order-none sm:w-auto">
            <RouteMonthNav ym={ym} full />
          </div>
          <button className={pill} aria-label="Settings" onClick={() => show('Settings')}>
            <Settings size={16} />
          </button>
          <button className={pill} aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={() => expand(!full)}>
            {full ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </div>
        <div className={row}>
          <div className="rounded-full border bg-card">
            {(['month', 'week'] as const).map(mode => (
              <button
                key={mode}
                className={pill + ' capitalize'}
                aria-pressed={o.mode === mode}
                onClick={() => mode !== o.mode && setO({ ...o, mode, weekStart })}
              >
                {mode}
              </button>
            ))}
          </div>
          {o.mode === 'week' && (
            <select
              aria-label="Generate week starting"
              className="min-h-11 rounded-lg border bg-card"
              value={weekStart}
              onChange={e => setO({ ...o, weekStart: e.target.value })}
            >
              {weekOptions.map(w => (
                <option key={w} value={w}>
                  {shortDate(w)}
                </option>
              ))}
            </select>
          )}
          <div className="rounded-full border bg-card">
            {([1, 2] as const).map(rotation => (
              <button
                className={pill}
                key={rotation}
                aria-pressed={o.rotation === rotation}
                onClick={() => rotation !== o.rotation && setO({ ...o, rotation })}
              >
                {rotation === 1 ? 'Pattern A' : 'A/B'}
              </button>
            ))}
          </div>
          {anchor}
          <span className="ml-auto text-muted-foreground">
            {o.enforce ? `Max ${data.settings.maxConsecutiveDays} days` : 'Run limit off'} · {data.settings.minRestHours}h
            rest
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg border bg-card px-2">
          <span>
            Fill <b>{active.length}</b>
          </span>
          <span>
            Existing <b>{existing.length}</b>
          </span>
          <span>
            Adjusted <b>{adjusted.length}</b>
          </span>
          <button className={pill} onClick={() => show('Draft details')}>
            Details ›
          </button>
        </div>
        <div className={row}>
          {issues.length ? (
            <>
              <button className={pill + ' text-destructive'} onClick={() => review()}>
                {issues.length} issues
              </button>
              {['Coverage', 'Rest', 'Cap', 'Skills'].map(k => {
                const n = issues.filter(i => i.kind === k).length;
                return n ? (
                  <button key={k} className={pill + ' bg-warning-subtle text-warning'} onClick={() => review(k)}>
                    {k} {n}
                  </button>
                ) : null;
              })}
            </>
          ) : (
            <span>✓ All draft checks passed</span>
          )}
          {draft.noPattern.length + draft.unavailable.length + draft.rosteredWeeks.length > 0 && (
            <button className={pill + ' text-warning'} onClick={() => show('Draft details')}>
              {draft.noPattern.length} missing patterns · {draft.unavailable.length} away · {draft.rosteredWeeks.length}{' '}
              weeks skipped
            </button>
          )}
          {o.mode === 'month' && (
            <label className="ml-auto">
              Preview{' '}
              <select
                className="min-h-11 rounded-lg border bg-card"
                value={week}
                onChange={e => {
                  preview(e.target.value);
                  jump(null);
                }}
              >
                <option value="">Full month</option>
                {weekOptions.map(w => (
                  <option key={w} value={w}>
                    Week of {shortDate(w)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {!active.length && (
          <p role="status">Nothing to apply. Rostered weeks are skipped; check patterns and cleared shifts.</p>
        )}
        {stale && <p role="alert">The roster changed. Reset edits before applying.</p>}
        {focus && (
          <div className={row}>
            <span>
              {shortDate(focus.date)} ·{' '}
              {issues.find(i => i.kind === focus.kind && i.date === focus.date && i.staffId === focus.staffId)?.reason ??
                'Resolved'}
            </span>
            <button className={pill} onClick={() => show('Review issues')}>
              Review
            </button>
            <button className={pill} onClick={() => jump(null)}>
              Dismiss
            </button>
          </div>
        )}
        <DraftPreview
          draft={draft}
          days={visible}
          edits={edits}
          issues={issues}
          full={full}
          focus={focus}
          onPick={select}
          onReset={id => {
            if (window.confirm('Reset this employee’s edits?'))
              record(new Map([...edits].filter(([k]) => !k.startsWith(id + '|'))));
          }}
        />
        <div
          className={
            'sticky z-20 flex flex-wrap items-center gap-1 border-t bg-background py-1 ' +
            (full ? 'bottom-0 pb-safe' : 'bottom-14 lg:bottom-0')
          }
        >
          <span>{edits.size} edits</span>
          <button aria-label="Undo" className={pill} disabled={!past.length} onClick={undo}>
            <Undo2 size={16} />
          </button>
          <button aria-label="Redo" className={pill} disabled={!future.length} onClick={redo}>
            <Redo2 size={16} />
          </button>
          {!!edits.size && (
            <button className={pill} onClick={() => window.confirm('Reset all edits?') && record(new Map())}>
              Reset
            </button>
          )}
          <button className={pill + ' text-warning'} onClick={() => review()}>
            {issues.length} issues
          </button>
          <button
            className="ml-auto min-h-11 rounded-full bg-primary px-3 font-semibold text-primary-foreground disabled:opacity-50"
            disabled={!active.length || stale || busy}
            onClick={() => show('Apply full draft?')}
          >
            {busy ? 'Saving…' : `Apply all (${active.length})`}
          </button>
        </div>
      </fieldset>
      {pick && draft.cells.has(pick) && (
        <DraftPicker
          draft={draft}
          cellKey={pick}
          onClose={() => select('')}
          onChange={c => {
            const next = new Map(edits);
            if (c === null || c === draft.generated.get(pick)) next.delete(pick);
            else next.set(pick, c);
            if (next.get(pick) !== edits.get(pick)) record(next);
            select('');
          }}
        />
      )}
      <Dialog
        open={!!panel}
        onOpenChange={v => {
          if (!v) {
            show('');
            change(null);
          }
        }}
      >
        <DialogContent className={sheet + ' [&_summary]:cursor-pointer [&_summary]:py-3'} aria-describedby={undefined}>
          <DialogTitle>{panel}</DialogTitle>
          {panel === 'Settings' && (
            <>
              <label className="py-3">
                <input type="checkbox" checked={o.enforce} onChange={() => setO({ ...o, enforce: !o.enforce })} /> Enforce
                maximum {data.settings.maxConsecutiveDays} consecutive days
              </label>
              {anchor}
              <p>
                Minimum rest: {data.settings.minRestHours}h. Weeks run Monday–Sunday. A/B alternates from the anchor week;
                staff without B repeat A. Existing weeks are skipped in full. Filters only change the preview.
              </p>
              {patterns}
              <p>Arrow keys move · Enter edits · Ctrl+Z / Y undo and redo · Esc closes</p>
            </>
          )}
          {panel === 'Draft details' && (
            <div className="divide-y text-xs [&_p]:py-1">
              {patterns}
              <details>
                <summary>Missing patterns · {draft.noPattern.length}</summary>
                {draft.noPattern.map(s => (
                  <Link key={s.id} className="block py-3 text-primary" to="/setup" search={{ person: s.id }}>
                    {s.name} · Edit in Setup →
                  </Link>
                ))}
              </details>
              <details>
                <summary>Unavailable · {draft.unavailable.length}</summary>
                {draft.unavailable.map(u => (
                  <p key={u.id}>
                    {u.name} · {u.kind} · {u.from} – {u.to}
                  </p>
                ))}
              </details>
              <details>
                <summary>Skipped weeks · {draft.rosteredWeeks.length}</summary>
                {draft.rosteredWeeks.map(w => (
                  <Link key={w} className="block py-3 text-primary" to="/schedule" search={{ view: 'week', week: w }}>
                    {w} →
                  </Link>
                ))}
              </details>
              {[
                ['Protected', existing.map(e => [e.staffId, e.date, e.code])],
                ['Adjusted', adjusted.map(([k, v]) => [...k.split('|'), v.code])],
              ].map(([label, rows]) =>
                typeof rows === 'string' ? null : (
                  <details key={String(label)}>
                    <summary>
                      {String(label)} · {rows.length}
                    </summary>
                    {rows.map(([id, d, c]) => (
                      <p key={id + d}>
                        {data.staff.find(s => s.id === id)?.name} · {d} · {c}
                      </p>
                    ))}
                  </details>
                ),
              )}
            </div>
          )}
          {panel === 'Review issues' && (
            <>
              <div className={row}>
                {['', 'Coverage', 'Rest', 'Cap', 'Skills'].map(k => (
                  <button key={k} className={pill} aria-pressed={kind === k} onClick={() => review(k)}>
                    {k || 'All'}
                  </button>
                ))}
              </div>
              {current ? (
                <>
                  <p>
                    {shortDate(current.date)} · {current.kind} · {current.reason}
                  </p>
                  <div className={row}>
                    <button className={pill} onClick={() => move((pos + list.length - 1) % list.length)}>
                      ‹ Previous
                    </button>
                    {pos + 1}/{list.length}
                    <button className={pill} onClick={() => move((pos + 1) % list.length)}>
                      Next ›
                    </button>
                    <button className={pill + ' text-primary'} onClick={() => locate(current)}>
                      Show in grid →
                    </button>
                  </div>
                </>
              ) : (
                <p>No matching issues.</p>
              )}
            </>
          )}
          {pending && (
            <>
              <p>
                {edits.size} edits will be reset. {compatible.size} are still editable and can be kept. Review the new checks
                after regeneration.
              </p>
              <button
                className={pill}
                onClick={() => {
                  change(null);
                  show('');
                }}
              >
                Keep editing
              </button>
              {!!compatible.size && (
                <button
                  className={pill}
                  onClick={() => {
                    clear();
                    setOState(pending);
                    setEdits(compatible);
                  }}
                >
                  Keep compatible edits
                </button>
              )}
              <button
                className={pill + ' text-destructive'}
                onClick={() => {
                  clear();
                  setOState(pending);
                }}
              >
                Regenerate without edits
              </button>
            </>
          )}
          {panel === 'Apply full draft?' && (
            <>
              <p>{range} · All departments, regardless of preview filters.</p>
              <dl>
                {Object.entries({
                  'Staff affected': affected,
                  'Cells to fill': active.length,
                  'Existing cells protected': existing.length,
                  'Weeks skipped': draft.rosteredWeeks.length,
                  'Manual edits': edits.size,
                  'Left empty': draft.cells.size - active.length,
                  'Outstanding issues': issues.length,
                }).map(([k, v]) => (
                  <div key={k} className="flex justify-between border-b py-2">
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p>Existing shifts are excluded. Skipped weeks remain unchanged.</p>
              <div className={row}>
                <button className={pill} onClick={() => show('')}>
                  Cancel
                </button>
                <button
                  className={pill + ' text-primary'}
                  disabled={busy || stale || !active.length}
                  onClick={() => {
                    show('');
                    publish.mutate(applyPayload());
                  }}
                >
                  Apply all {active.length} cells
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
const PAT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "07-18 Mon–Fri · Off Sat–Sun" - the rotation a reader can sanity-check at a glance. */
function patternSummary(pat: string[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < 7) {
    let j = i;
    while (j + 1 < 7 && (pat[j + 1] ?? 'Off') === (pat[i] ?? 'Off')) j++;
    const label = (pat[i] || 'Off').replace(/:00/g, '');
    out.push(i === j ? `${label} ${PAT_DAYS[i]}` : `${label} ${PAT_DAYS[i]}–${PAT_DAYS[j]}`);
    i = j + 1;
  }
  return out.join(' · ');
}
