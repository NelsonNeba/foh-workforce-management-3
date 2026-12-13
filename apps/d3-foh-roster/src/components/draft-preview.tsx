import { Fragment, useEffect, useRef, useState } from "react";
import { Lock, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@project/components/ui/dialog";
import { DEPT_REQUIRED_SKILL, type buildDraft, type Issue } from "../lib/draft";
import {
  absenceOn,
  isPendingOff,
  addDays,
  shortDate,
  sortStaff,
  mondayOf,
  isWeekend,
  todayIso,
} from "../lib/rota";
import { DEPARTMENTS, DEPT_GROUP_FILTERS } from "../lib/types";
type Draft = ReturnType<typeof buildDraft>;
const btn =
  "min-h-11 rounded-full px-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground [@media(pointer:fine)]:min-h-8";
export function DraftPreview({
  draft,
  days,
  edits,
  issues,
  onPick,
  onReset,
  focus,
  full,
}: {
  draft: Draft;
  days: string[];
  edits: Map<string, string>;
  issues: Issue[];
  onPick: (k: string) => void;
  onReset: (id: string) => void;
  focus: (Issue & { serial: number }) | null;
  full: boolean;
}) {
  const { sim } = draft;
  const [dept, D] = useState("All"),
    [q, Q] = useState(""),
    [view, V] = useState("All"),
    [closed, C] = useState<string[]>([]),
    [search, S] = useState(false);
  const head = useRef<HTMLDivElement>(null),
    body = useRef<HTMLDivElement>(null),
    frame = useRef(0);
  const sync = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (head.current && body.current)
        head.current.scrollLeft = body.current.scrollLeft;
    });
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    if (!focus) return;
    D("All");
    Q("");
    V("All");
    C([]);
    const f = requestAnimationFrame(() => {
      const target = body.current?.querySelector<HTMLElement>("[data-target]");
      (target ?? body.current)?.scrollIntoView({
        block: "center",
        inline: "center",
      });
      target?.focus({ preventScroll: true });
      sync();
    });
    return () => cancelAnimationFrame(f);
  }, [focus]);
  const today = todayIso();
  const edited = new Set([...edits.keys()].map((k) => k.split("|")[0]));
  function matches(i: Issue, id: string, d: string) {
    return (
      (!i.staffId || i.staffId === id) &&
      (i.kind === "Cap" ? mondayOf(i.date) === mondayOf(d) : i.date === d)
    );
  }
  const dates = new Set(draft.attention);
  const byPerson = new Map<string, Issue[]>();
  for (const i of issues)
    if (i.staffId) {
      const a = byPerson.get(i.staffId) ?? [];
      a.push(i);
      byPerson.set(i.staffId, a);
    }
  const flags = (id: string, d: string) =>
    byPerson.get(id)?.filter((i) => matches(i, id, d)) ?? [];
  function pass(id: string, d: string) {
    const k = id + "|" + d;
    switch (view) {
      case "Edited":
        return edits.has(k);
      case "Issues":
        return dates.has(d) || flags(id, d).length > 0;
      case "Drafted":
        return draft.cells.has(k);
      case "Existing":
        return !draft.cells.has(k) && !!sim.get(id, d);
      default:
        return true;
    }
  }
  const people = sortStaff(
    sim.staff.filter(
      (s) =>
        (dept === "All" || s.filterGroup === dept) &&
        s.name.toLowerCase().includes(q.trim().toLowerCase()) &&
        days.some((d) => pass(s.id, d)),
    ),
  );
  // Match Master Schedule's short-code layout, independent of the longest configured code.
  const grid = {
    gridTemplateColumns: `var(--staff-col) repeat(${days.length},var(--day-col))`,
  };
  function move(
    e: React.KeyboardEvent<HTMLButtonElement>,
    r: number,
    c: number,
  ) {
    const keys: Record<string, number[]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
    };
    const step = keys[e.key];
    if (!step) return;
    e.preventDefault();
    while (true) {
      r += step[0];
      c += step[1];
      if (r < 0 || r >= people.length || c < 0 || c >= days.length) return;
      const b = body.current?.querySelector<HTMLButtonElement>(
        `[data-pos="${r}-${c}"]`,
      );
      if (b) {
        b.focus({ preventScroll: true });
        b.scrollIntoView({ block: "nearest", inline: "nearest" });
        return;
      }
    }
  }
  const groups = DEPARTMENTS.map((dep) => ({
    dep,
    rows: people.filter((s) => s.department === dep),
  })).filter((g) => g.rows.length);
  const ordered = groups.flatMap((g) => g.rows);
  return (
    <div className="min-w-0 [--staff-col:80px] [--day-col:42px] lg:[--staff-col:124px] lg:[--day-col:56px]">
      <div className="flex flex-wrap items-center gap-1">
        {DEPT_GROUP_FILTERS.map((d) => (
          <button
            className={btn}
            key={d}
            aria-pressed={dept === d}
            onClick={() => D(d)}
          >
            {d}
          </button>
        ))}
        <button
          aria-label="Search staff"
          aria-expanded={search}
          className={btn + " min-w-11"}
          onClick={() => {
            S(!search);
            Q("");
          }}
        >
          <Search className="mx-auto" size={15} />
        </button>
        {search && (
          <input
            type="search"
            aria-label="Employee name"
            className="min-h-11 w-40 rounded-full border bg-card px-3"
            placeholder="Employee name"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
        )}
        <div className="flex max-w-full flex-wrap rounded-lg border bg-card sm:ml-auto">
          {["All", "Drafted", "Issues", "Edited", "Existing"].map((v) => (
            <button
              aria-label={"Preview " + v}
              className={btn}
              key={v}
              aria-pressed={view === v}
              onClick={() => V(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <div
        className={
          "mt-1 sticky z-10 flex rounded-t-lg border bg-card " +
          (full ? "top-0" : "top-14 lg:top-0")
        }
      >
        <div ref={head} className="w-full overflow-hidden">
          <div style={grid} className="grid w-max">
            <strong className="sticky left-0 bg-card whitespace-nowrap px-1.5 py-1.5 lg:px-2.5 lg:py-2">
              Staff · {people.length}
            </strong>
            {days.map((d) => (
              <div
                key={d}
                className={
                  "border-l py-1 text-center text-[10px] lg:text-xs " +
                  (d === mondayOf(d) ? "border-l-2 " : "") +
                  (dates.has(d)
                    ? "bg-danger-subtle text-danger"
                    : sim.isHoliday(d)
                      ? "bg-warning-subtle"
                      : isWeekend(d)
                        ? "bg-muted"
                        : "")
                }
              >
                <div>
                  {shortDate(d).slice(0, 3)}
                  {dates.has(d) && "!"}
                </div>
                <strong
                  className={
                    d === today
                      ? "rounded-full bg-primary px-1 text-primary-foreground"
                      : ""
                  }
                >
                  {d.slice(8)}
                  {sim.isHoliday(d) && " PH"}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div
        ref={body}
        onScroll={sync}
        className="overflow-x-auto rounded-b-lg border border-t-0 bg-card"
      >
        {!groups.length && (
          <p className="p-3">
            No staff match this preview. Try All or clear search.
          </p>
        )}
        <div className="w-max">
          {groups.map(({ dep, rows }) => (
            <Fragment key={dep}>
              <div className="bg-muted">
                <button
                  className="sticky left-0 min-h-6 px-2.5 font-semibold uppercase tracking-widest"
                  aria-expanded={!closed.includes(dep)}
                  onClick={() =>
                    C(
                      closed.includes(dep)
                        ? closed.filter((x) => x !== dep)
                        : [...closed, dep],
                    )
                  }
                >
                  {closed.includes(dep) ? "›" : "⌄"} {dep} · {rows.length}
                </button>
              </div>
              {!closed.includes(dep) &&
                rows.map((s) => (
                  <div
                    key={s.id}
                    style={grid}
                    className="grid min-h-[35px] border-b lg:min-h-[29px]"
                  >
                    <div className="sticky left-0 z-[1] flex items-center justify-between border-r bg-card px-1.5 font-semibold lg:px-2.5">
                      <span className="truncate" title={s.name}>
                        {s.name}
                      </span>
                      {edited.has(s.id) && (
                        <button
                          aria-label={"Reset " + s.name}
                          className="h-7 w-6 shrink-0 text-primary"
                          onClick={() => onReset(s.id)}
                        >
                          ↺
                        </button>
                      )}
                    </div>
                    {days.map((d, c) => {
                      const k = s.id + "|" + d;
                      const cell = draft.cells.get(k);
                      const code = cell ? cell.code : sim.get(s.id, d);
                      const lock = !cell || !!absenceOn(s, d);
                      const hit = focus && matches(focus, s.id, d);
                      const marks = flags(s.id, d);
                      const label = `${s.name}, ${d}: ${code || "empty"} ${lock ? "locked" : ""} ${marks.map((i) => i.reason).join(" ")}`;
                      const color = sim.codes.get(code)?.colorHex;
                      const dark =
                        color &&
                        /^#[0-9a-f]{6}$/i.test(color) &&
                        parseInt(color.slice(1, 3), 16) * 0.299 +
                          parseInt(color.slice(3, 5), 16) * 0.587 +
                          parseInt(color.slice(5), 16) * 0.114 <
                          140;
                      return (
                        <div
                          key={d}
                          className={
                            "flex items-center p-0.5 " +
                            (mondayOf(d) === d ? "bg-muted " : "") +
                            (hit
                              ? "bg-primary/20"
                              : isWeekend(d)
                                ? "bg-muted/60"
                                : "")
                          }
                        >
                          {pass(s.id, d) && (
                            <button
                              data-pos={`${ordered.indexOf(s)}-${c}`}
                              data-target={hit ? "yes" : undefined}
                              aria-disabled={lock}
                              aria-label={label}
                              title={label}
                              onKeyDown={(e) => move(e, ordered.indexOf(s), c)}
                              onClick={() => {
                                if (!lock) onPick(k);
                              }}
                              style={{
                                backgroundColor: color,
                                color: dark
                                  ? "white"
                                  : color
                                    ? "#181818"
                                    : undefined,
                              }}
                              className={
                                "relative h-[30px] min-w-0 w-full scroll-mt-32 scroll-mb-40 scroll-ml-20 overflow-hidden whitespace-nowrap rounded-md px-0.5 font-mono text-[11px] leading-none focus-visible:outline-2 focus-visible:outline-primary lg:h-[24px] lg:scroll-ml-32 lg:px-1 lg:text-xs " +
                                (lock ? "cursor-default " : "") +
                                (hit ? "ring-2 ring-primary" : "")
                              }
                            >
                              {isPendingOff(code)
                                ? "Pend."
                                : code?.replace(/:00/g, "") || "–"}
                              {lock && code && (
                                <Lock
                                  size={9}
                                  className="absolute left-0 top-0 bg-card text-foreground"
                                />
                              )}
                              {edits.has(k) && (
                                <span className="absolute right-0 top-0 size-2 rounded-full bg-primary" />
                              )}
                              {cell?.swapped && (
                                <span className="absolute bottom-0 left-0 size-2 rounded-full bg-orange-500" />
                              )}
                              {marks.length > 0 && (
                                <span className="absolute bottom-0 right-0 bg-card text-[9px] font-bold leading-none text-danger">
                                  {marks
                                    .map((i) =>
                                      i.kind === "Skills"
                                        ? "△"
                                        : i.kind === "Cap"
                                          ? "C"
                                          : "!",
                                    )
                                    .join("")}
                                </span>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
            </Fragment>
          ))}
          <div
            className="grid bg-muted py-1 text-center text-[11px] font-semibold lg:text-xs"
            style={grid}
          >
            <span className="sticky left-0 bg-muted">Duty / target</span>
            {days.map((d) => {
              const st = sim.day(d);
              return (
                <span className={dates.has(d) ? "text-danger" : ""} key={d}>
                  {st.onDuty}/{st.target}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      <p className="text-muted-foreground">
        Lock: protected · Blue dot: edited · Orange: adjusted · ! rest · C cap ·
        △ skill · Totals cover all staff
      </p>
    </div>
  );
}

/**
 * Auto Schedule's picker. It cannot share ShiftChoices: that one reads a Rota, this one reads a draft
 * simulation (codes, paid hours and hours come from sim, before anything is written). The layout and
 * the group headings are kept deliberately identical so the two read as one control, and the targets
 * stay 44px because this one lives in a dialog rather than a cell popover.
 */
export function DraftPicker({
  draft,
  cellKey,
  onChange,
  onClose,
}: {
  draft: Draft;
  cellKey: string;
  onChange: (c: string | null) => void;
  onClose: () => void;
}) {
  const [id, date] = cellKey.split("|");
  const { sim } = draft;
  const s = draft.withPattern.find((x) => x.id === id);
  const cell = draft.cells.get(cellKey);
  if (!s || !cell || absenceOn(s, date)) return null;
  const prev = sim.times(sim.get(id, addDays(date, -1))),
    next = sim.times(sim.get(id, addDays(date, 1)));
  const skill = DEPT_REQUIRED_SKILL[s.department];
  const choices = sim.data.codes.map((c) => {
    const t = sim.times(c.code);
    const group = !sim.isWork(c.code)
      ? "Non-working"
      : !t
        ? "Other"
        : t.end >= 22 * 60
          ? "Closing"
          : t.start < 10 * 60
            ? "Opening"
            : "Mid";
    const notes: string[] = [];
    if (t && prev && 1440 + t.start - prev.end < sim.settings.minRestHours * 60)
      notes.push("Short rest before");
    if (t && next && 1440 + next.start - t.end < sim.settings.minRestHours * 60)
      notes.push("Short rest after");
    if (sim.isWork(c.code) && skill && !s.skills.includes(skill))
      notes.push("Missing " + skill);
    return { c, group, notes };
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85dvh] overflow-auto max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none"
      >
        <DialogTitle>
          {s.name} · {shortDate(date)}
        </DialogTitle>
        <p className="text-xs">
          Current: {cell.code || "Empty"} · Minimum rest{" "}
          {sim.settings.minRestHours}h
        </p>
        {["Opening", "Mid", "Closing", "Other", "Non-working"].map((g) => {
          const items = choices.filter((x) => x.group === g);
          return items.length ? (
            <section key={g}>
              <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                {g}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {items.map(({ c, notes }) => (
                  <button
                    key={c.id}
                    className="min-h-11 rounded-lg border p-2 text-left text-xs aria-pressed:ring-2 aria-pressed:ring-primary"
                    aria-pressed={c.code === cell.code}
                    onClick={() => onChange(c.code)}
                  >
                    <span className="flex items-center gap-1">
                      <span
                        className="inline-block size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: c.colorHex }}
                      />
                      <span className="truncate font-mono">{c.code}</span>
                      {sim.isWork(c.code) && (
                        <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
                          {sim.paid(c.code)}h
                        </span>
                      )}
                    </span>
                    {notes.length > 0 && (
                      <span className="mt-0.5 block truncate text-[10px] font-normal text-warning">
                        {notes.join(" · ")}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          ) : null;
        })}
        <div className="flex justify-between text-xs">
          <button className="min-h-11" onClick={() => onChange("")}>
            Clear cell
          </button>
          <button
            className="min-h-11 text-primary"
            onClick={() => onChange(null)}
          >
            Revert to generated
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
