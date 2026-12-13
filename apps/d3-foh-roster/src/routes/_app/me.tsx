import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Award,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  FileUp,
  HandHelping,
  LogOut,
  Palmtree,
  Stethoscope,
  X,
} from "lucide-react";
import { useUpload } from "zitejs/upload";
import { logout } from "zitejs/auth";
import { toast } from "sonner";
import { Button } from "@project/components/ui/button";
import { Input } from "@project/components/ui/input";
import { Label } from "@project/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@project/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@project/components/ui/select";
import { Switch } from "@project/components/ui/switch";
import { cn } from "@project/components/lib/utils";
import { DatePicker } from "@project/components/ui/date-picker";
import { format } from "date-fns";
import {
  RouteError,
  PageSkeleton,
  PageHeader,
  Pill,
  Stat,
  StatRow,
} from "../../components/bits";
import { MyReviews } from "../../components/my-reviews";
import { useRosterMutation } from "../../lib/queries";
import {
  addDays,
  isPendingOff,
  mondayOf,
  monthCap,
  monthDays,
  monthEnd,
  monthLabel,
  monthStart,
  shortDate,
  todayIso,
} from "../../lib/rota";
import {
  cancelLeaveRequest,
  cancelShiftSwap,
  acknowledgeRosterChanges,
  cancelDayOff,
  claimOpenShift,
  getMyPortal,
  postShiftSwap,
  requestDayOff,
  requestLeave,
  submitSickCertificate,
} from "../../lib/roster.functions";
import {
  defaultLeaveDays,
  leaveEndDate,
  LEAVE_LAW_NOTES,
} from "../../lib/leave";
import { LEAVE_TYPES, type Entry, type ShiftCode } from "../../lib/types";

const portalQuery = (today: string) =>
  queryOptions({
    queryKey: ["portal", today],
    queryFn: () =>
      getMyPortal({
        data: {
          from: today,
          to: addDays(today, 42),
          monthFrom: monthStart(today.slice(0, 7)),
          monthTo: monthEnd(today.slice(0, 7)),
        },
      }),
  });

export const Route = createFileRoute("/_app/me")({
  validateSearch: z.object({
    view: z.enum(["month", "requests", "records", "reviews"]).optional(),
  }),
  loader: ({ context }) => context.queryClient.query(portalQuery(todayIso())),
  head: () => ({ meta: [{ title: "My Shifts · D3 FOH" }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: MePage,
});

function MePage() {
  const today = todayIso();
  const { data } = useSuspenseQuery(portalQuery(today));
  const search = Route.useSearch();
  const view = search.view ?? "month";
  const [dialog, setDialog] = useState<
    "off" | "leave" | "sick" | "swap" | null
  >(null);
  const [swapInitialDate, setSwapInitialDate] = useState<string | undefined>(
    undefined,
  );
  const [workingOnly, setWorkingOnly] = useState(true);
  const [weekOffset, setWeekOffset] = useState(0);
  const [swapFilter, setSwapFilter] = useState<"active" | "all">("active");

  const cancelOff = useRosterMutation(
    (date: string) => cancelDayOff({ data: { date } }),
    "Day-off request withdrawn",
  );
  const ack = useRosterMutation(
    () => acknowledgeRosterChanges(),
    "Thanks — marked as seen",
  );
  const claim = useRosterMutation(
    (swapId: string) => claimOpenShift({ data: { swapId } }),
    "Shift claimed! Awaiting manager approval.",
  );
  const cancel = useRosterMutation(
    (swapId: string) => cancelShiftSwap({ data: { swapId } }),
    "Swap request cancelled",
  );
  const cancelLeave = useRosterMutation(
    (leaveId: string) => cancelLeaveRequest({ data: { leaveId } }),
    "Leave request cancelled",
  );

  if (!data)
    return (
      <div className="mx-auto max-w-md rounded-lg border border-border bg-card p-6 text-center">
        <h1 className="text-xl font-semibold">Almost there</h1>
        <p className="mt-2 text-xs text-muted-foreground">
          Your sign-in email isn't linked to a staff profile yet. Ask your
          manager to add it to your profile in Setup.
        </p>
        <Button
          variant="outline"
          className="mt-4 h-9 rounded-full border-primary px-5 text-xs text-primary"
          onClick={() => logout()}
        >
          <LogOut className="mr-1.5 h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    );

  const codes = new Map(data.codes.map((c) => [c.code, c]));
  const byDate = new Map(data.entries.map((e) => [e.date, e]));
  const hol = new Map(data.holidays.map((h) => [h.date, h.name]));
  const weekStart = mondayOf(today);
  const weekFirst = addDays(weekStart, weekOffset * 7);
  const weekRows = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekFirst, i);
    const e = byDate.get(d);
    const c = e ? codes.get(e.code) : undefined;
    const worked = !!c?.isWorkingShift;
    // A public holiday not worked is still paid - the strip shows what the person is paid, not just what they touch.
    const paidDay = hol.has(d) || c?.kind === "Holiday";
    const hours = worked ? c!.paidHours : paidDay ? data.hours.phPaidHours : 0;
    return { d, e, c, worked, hours };
  });
  const weekHours = weekRows.reduce((a, r) => a + r.hours, 0);
  const weekRange = `${shortDate(weekFirst)} – ${shortDate(addDays(weekFirst, 6))}`;
  const weekHeading =
    weekOffset === 0
      ? "This week"
      : weekOffset === 1
        ? "Next week"
        : weekOffset === -1
          ? "Last week"
          : "Week";
  const weekList = workingOnly ? weekRows.filter((r) => r.worked) : weekRows;
  const goWeek = (delta: number) =>
    setWeekOffset((w) => Math.max(-26, Math.min(26, w + delta)));
  const pendingOffs = data.entries
    .filter((e) => isPendingOff(e.code) && e.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const monthRows = monthDays(today.slice(0, 7)).map((d) => {
    const e = byDate.get(d);
    const c = e ? codes.get(e.code) : undefined;
    const worked = !!c?.isWorkingShift;
    const paidDay = hol.has(d) || c?.kind === "Holiday";
    const hours = worked
      ? c!.paidHours
      : paidDay
        ? data.hours.phPaidHours
        : null;
    return { d, c, worked: worked ? 1 : 0, hours };
  });
  const monthTotals = {
    hours: monthRows.reduce((a, r) => a + (r.hours ?? 0), 0),
    days: monthRows.filter((r) => r.worked).length,
  };
  const ym = today.slice(0, 7);
  const worked = monthDays(ym).filter(
    (d) => codes.get(byDate.get(d)?.code ?? "")?.isWorkingShift,
  ).length;
  // A public holiday on a weekday is not an expected working day; monthCap takes it off the target.
  const cap = monthCap(monthDays(ym), [...hol.keys()], data.me.weeklyCapDays);
  const upcomingHolidays = data.holidays
    .filter((h) => h.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  // "Next shift" means the next one; today's is already on the strip above.
  const next = Array.from({ length: 56 }, (_, i) => addDays(today, i + 1)).find(
    (d) => codes.get(byDate.get(d)?.code ?? "")?.isWorkingShift,
  );

  const visibleSwaps = useMemo(
    () =>
      swapFilter === "active"
        ? data.mySwaps.filter((sw) =>
            ["Open", "Awaiting Manager"].includes(sw.status),
          )
        : data.mySwaps,
    [data.mySwaps, swapFilter],
  );

  const openSwapForDate = (date?: string) => {
    setSwapInitialDate(date);
    setDialog("swap");
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={`Hi ${data.me.name}`}
        subtitle={`${data.me.department} · ${data.me.role}`}
      />

      {data.rosterChanges.length > 0 && (
        <div className="mb-4 rounded-lg border border-warning-border/40 bg-warning/5 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-warning">
              Your roster changed
            </h2>
            <Button
              size="sm"
              variant="ghost"
              className="h-11 px-3 text-xs sm:h-9"
              disabled={ack.isPending}
              onClick={() => ack.mutate(undefined)}
            >
              Got it
            </Button>
          </div>
          <ul className="space-y-1 text-xs">
            {data.rosterChanges.slice(0, 4).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono tabular-nums">
                  {shortDate(c.date)}
                </span>
                <span className="text-muted-foreground line-through">
                  {c.fromCode}
                </span>
                <span className="text-muted-foreground">→</span>
                <span className="font-semibold">{c.toCode}</span>
              </li>
            ))}
          </ul>
          {data.rosterChanges.length > 4 && (
            <p className="mt-1 text-xs text-muted-foreground">
              +{data.rosterChanges.length - 4} more
            </p>
          )}
        </div>
      )}

      {view === "month" && (
        <>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs sm:hidden">
            <span className="font-semibold">
              {next
                ? `${shortDate(next)} · ${byDate.get(next)!.code}`
                : "Nothing rostered"}
            </span>
            <span className="text-muted-foreground">
              {data.leaveSummary.available.toFixed(1)}d leave
            </span>
            <span className="text-muted-foreground">
              {worked}/{cap} days
            </span>
            <span className="text-muted-foreground">
              {data.hours.week}h this week
            </span>
          </div>
          <StatRow className="hidden sm:grid">
            <Stat
              label="Next shift"
              value={
                <span className="text-sm">
                  {next ? byDate.get(next)!.code : "—"}
                </span>
              }
              hint={
                next
                  ? `${shortDate(next)} · ${codes.get(byDate.get(next)!.code)?.paidHours ?? 0}h`
                  : "Nothing rostered"
              }
            />
            <Stat
              label="Annual leave"
              value={`${data.leaveSummary.available.toFixed(1)}d`}
              hint={`${data.leaveSummary.accruedThisYear.toFixed(1)} accrued · ${data.leaveSummary.takenThisYear}d used · ${data.leaveSummary.pendingThisYear}d pend`}
              tone={data.leaveSummary.available <= 0 ? "bad" : undefined}
            />
            <Stat
              label="PH lieu balance"
              value={data.lieu.balance.toFixed(1)}
              hint="days owed"
            />
            <Stat
              label={`Worked · ${monthLabel(ym).split(" ")[0]}`}
              value={`${worked}/${cap}`}
              hint={`days vs cap (PH excluded) · ${data.hours.month}h paid this month · ${data.hours.week}h this week`}
              tone={worked > cap ? "bad" : undefined}
            />
          </StatRow>

          {upcomingHolidays.length > 0 && (
            <p className="mb-4 text-xs text-muted-foreground">
              Next public holiday:{" "}
              <span className="font-semibold text-foreground">
                {upcomingHolidays[0].name}
              </span>{" "}
              on {shortDate(upcomingHolidays[0].date)} · working a PH earns a
              lieu day
            </p>
          )}
        </>
      )}

      {view === "requests" && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Button
              className="h-9 justify-start rounded-full px-3.5 text-xs font-normal sm:justify-center"
              onClick={() => openSwapForDate(undefined)}
            >
              <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              <span>Offer / Swap</span>
            </Button>
            <Button
              variant="outline"
              className="h-9 justify-start rounded-full border-primary bg-card px-3.5 text-xs font-normal text-primary hover:bg-primary/5 hover:text-primary sm:justify-center"
              onClick={() => setDialog("leave")}
            >
              <Palmtree className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              <span>Vacation / Leave</span>
            </Button>
            <Button
              variant="outline"
              className="h-9 justify-start rounded-full border-primary bg-card px-3.5 text-xs font-normal text-primary hover:bg-primary/5 hover:text-primary sm:justify-center"
              onClick={() => setDialog("off")}
            >
              <CalendarOff className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              <span>Day off</span>
            </Button>
            <Button
              variant="outline"
              className="h-9 justify-start rounded-full border-primary bg-card px-3.5 text-xs font-normal text-primary hover:bg-primary/5 hover:text-primary sm:justify-center"
              onClick={() => setDialog("sick")}
            >
              <Stethoscope className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              <span>Sick cert</span>
            </Button>
          </div>

          {(data.me.skills.length > 0 || data.me.certExpiryDate) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Award className="h-3.5 w-3.5 text-primary" />
                <span className="font-semibold">Skills:</span>
                {data.me.skills.length > 0 ? (
                  data.me.skills.map((sk) => (
                    <span
                      key={sk}
                      className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                    >
                      {sk}
                    </span>
                  ))
                ) : (
                  <span className="text-muted-foreground">None tagged</span>
                )}
              </div>
              {data.me.certExpiryDate && (
                <span className="font-mono text-xs text-muted-foreground">
                  Cert exp: {data.me.certExpiryDate}
                </span>
              )}
            </div>
          )}

          {data.openShifts.length > 0 && (
            <section className="mb-5 rounded-lg border border-primary/25 bg-card p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                  <HandHelping className="h-3.5 w-3.5" /> Open Shift Board (
                  {data.me.filterGroup})
                </h2>
                <span className="text-xs text-muted-foreground">
                  {data.openShifts.length} available
                </span>
              </div>
              <div className="space-y-2">
                {data.openShifts.map((sw) => {
                  const sc = codes.get(sw.requesterShiftCode);
                  const isMine = sw.requesterId === data.me.id;
                  return (
                    <div
                      key={sw.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">
                            {shortDate(sw.requesterDate)}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 font-mono text-xs text-neutral-800"
                            style={{
                              backgroundColor:
                                sc?.colorHex ?? "hsl(var(--muted))",
                            }}
                          >
                            {sc
                              ? `${sc.startTime} – ${sc.endTime}`
                              : sw.requesterShiftCode}
                          </span>
                          <span className="text-muted-foreground">
                            from {isMine ? "you" : sw.requesterName}
                          </span>
                        </div>
                        {sw.note && (
                          <div className="mt-0.5 italic text-muted-foreground">
                            "{sw.note}"
                          </div>
                        )}
                        {!isMine && !sw.eligible && (
                          <div className="mt-0.5 text-xs font-semibold text-destructive">
                            {sw.issues.join(" · ")}
                          </div>
                        )}
                      </div>
                      {isMine ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-11 rounded-full px-3 text-xs text-destructive hover:bg-destructive/5 sm:h-9"
                          disabled={cancel.isPending}
                          title={
                            cancel.isPending
                              ? "Withdrawing…"
                              : "Withdraw this request"
                          }
                          onClick={() => cancel.mutate(sw.id)}
                        >
                          Withdraw
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          className="h-11 rounded-full px-3 text-xs font-normal sm:h-9"
                          disabled={!sw.eligible || claim.isPending}
                          onClick={() => claim.mutate(sw.id)}
                          title={
                            sw.eligible
                              ? "Claim shift for manager approval"
                              : sw.issues.join(" · ")
                          }
                        >
                          Claim shift
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {data.myLeave.length > 0 && (
            <section className="mb-5">
              {pendingOffs.length > 0 && (
                <div className="mb-4">
                  <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    My day-off requests
                  </h2>
                  <div className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
                    {pendingOffs.map((e) => (
                      <div
                        key={e.date}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <span className="font-mono tabular-nums">
                            {shortDate(e.date)}
                          </span>
                          <span className="ml-2 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                            Pending
                          </span>
                          {e.note && (
                            <span className="ml-2 text-muted-foreground">
                              {e.note.replace(/\[Prior:[^\]]*\]/, "").trim()}
                            </span>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-11 shrink-0 px-3 text-xs sm:h-9"
                          disabled={cancelOff.isPending}
                          onClick={() => cancelOff.mutate(e.date)}
                        >
                          Withdraw
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                My leave requests
              </h2>
              <div className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
                {data.myLeave.map((lr) => (
                  <div
                    key={lr.id}
                    className="flex items-center justify-between gap-2 px-4 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">
                        {lr.leaveType} · {lr.totalDays}d (
                        {shortDate(lr.fromDate)} → {shortDate(lr.toDate)})
                      </div>
                      {lr.reason && (
                        <div className="truncate text-xs text-muted-foreground">
                          {lr.reason}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Pill
                        tone={
                          lr.status === "Approved"
                            ? "good"
                            : lr.status === "Declined"
                              ? "bad"
                              : lr.status === "Cancelled"
                                ? "muted"
                                : "warn"
                        }
                      >
                        {lr.status}
                      </Pill>
                      {lr.status === "Pending" && (
                        <Button
                          aria-label="Cancel leave request"
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 rounded-full text-muted-foreground hover:text-destructive"
                          title="Cancel leave request"
                          disabled={cancelLeave.isPending}
                          onClick={() => cancelLeave.mutate(lr.id)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {data.mySwaps.length > 0 && (
            <section className="mb-5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  My swap requests
                </h2>
                <div className="flex rounded-full border border-border bg-card p-0.5">
                  {(
                    [
                      ["active", "Active"],
                      ["all", `All (${data.mySwaps.length})`],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={swapFilter === k}
                      onClick={() => setSwapFilter(k)}
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-normal transition-colors",
                        swapFilter === k
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              {visibleSwaps.length === 0 ? (
                <div className="rounded-lg border border-border bg-card px-4 py-4 text-center text-xs text-muted-foreground">
                  No active swap requests. Switch to{" "}
                  <button
                    type="button"
                    onClick={() => setSwapFilter("all")}
                    className="font-semibold text-primary hover:underline"
                  >
                    All
                  </button>{" "}
                  to view history.
                </div>
              ) : (
                <div className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
                  {visibleSwaps.map((sw) => (
                    <div
                      key={sw.id}
                      className="flex items-center justify-between gap-2 px-4 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">
                          {sw.summary}
                        </div>
                        {sw.note && (
                          <div className="truncate text-xs text-muted-foreground">
                            {sw.note}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Pill
                          tone={
                            sw.status === "Approved"
                              ? "good"
                              : sw.status === "Declined"
                                ? "bad"
                                : sw.status === "Cancelled"
                                  ? "muted"
                                  : "warn"
                          }
                        >
                          {sw.status}
                        </Pill>
                        {["Open", "Awaiting Manager"].includes(sw.status) && (
                          <Button
                            aria-label="Cancel request"
                            size="icon"
                            variant="ghost"
                            className="h-9 w-9 rounded-full text-muted-foreground hover:text-destructive"
                            title="Cancel request"
                            disabled={cancel.isPending}
                            onClick={() => cancel.mutate(sw.id)}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}

      {view === "month" && (
        <div className="mb-5">
          <div className="mb-2 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {weekHeading}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {weekRange} · {weekHours}h paid ·{" "}
                {weekRows.filter((r) => r.worked).length} days worked
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {weekOffset !== 0 && (
                <Button
                  variant="outline"
                  className="h-11 rounded-full px-3 text-xs sm:h-9"
                  onClick={() => setWeekOffset(0)}
                >
                  Today
                </Button>
              )}
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 sm:h-9 sm:w-9"
                aria-label="Previous week"
                onClick={() => goWeek(-1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 sm:h-9 sm:w-9"
                aria-label="Next week"
                onClick={() => goWeek(1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="mb-2 mt-3 flex items-center justify-between gap-2">
            <Button
              variant="outline"
              className="h-11 rounded-full border-primary bg-card px-3 text-xs font-normal text-primary hover:bg-primary/5 sm:h-9"
              onClick={() => setDialog("leave")}
            >
              <Palmtree className="mr-1.5 h-4 w-4" /> Request leave
            </Button>
            <div className="flex items-center gap-2">
              <Switch
                id="working-only"
                checked={workingOnly}
                onCheckedChange={setWorkingOnly}
              />
              <Label
                htmlFor="working-only"
                className="cursor-pointer text-xs font-normal text-muted-foreground"
              >
                Working shifts only
              </Label>
            </div>
          </div>

          <div className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
            {weekList.length === 0 ? (
              <div className="px-4 py-6 text-center text-muted-foreground">
                Nothing rostered this week.
              </div>
            ) : (
              weekList.map((r) => (
                <div
                  key={r.d}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 px-4 py-2",
                    r.d === today &&
                      "border-l-2 border-primary bg-primary/5 pl-[14px]",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div
                      className={cn(
                        "w-24 shrink-0 font-semibold",
                        r.d === today && "text-primary",
                      )}
                    >
                      {shortDate(r.d)}
                    </div>
                    <div className="min-w-0 flex-1">
                      {r.e?.code ? (
                        <span
                          className="inline-block rounded-full px-2 py-0.5 font-mono text-xs text-neutral-800"
                          style={{ backgroundColor: r.c?.colorHex }}
                        >
                          {r.c?.isWorkingShift
                            ? `${r.c.startTime} \u2013 ${r.c.endTime}`
                            : r.e.code}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Not rostered yet
                        </span>
                      )}
                      {hol.get(r.d) && (
                        <span className="ml-2 text-xs font-semibold text-warning">
                          {hol.get(r.d)}
                        </span>
                      )}
                      {!hol.get(r.d) && r.c?.kind === "Holiday" && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          PH lieu — day owed, taken
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {isPendingOff(r.e?.code) && (
                      <Pill tone="warn">Awaiting approval</Pill>
                    )}
                    {r.c?.isWorkingShift && (
                      <>
                        <span className="hidden text-xs text-muted-foreground sm:inline">
                          {r.c.label}
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-11 rounded-full px-3 text-xs text-primary hover:bg-primary/10 hover:text-primary sm:h-9"
                          onClick={() => openSwapForDate(r.d)}
                        >
                          Swap
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {view === "reviews" && (
        <div className="mb-5">
          <MyReviews />
        </div>
      )}

      {view === "records" && (
        <div className="mb-5">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {monthLabel(ym)} timesheet
          </h2>
          <div className="overflow-auto rounded-lg border border-border bg-card">
            <table className="w-full text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border">
                  <th className="px-3 py-1.5 text-left font-semibold">Date</th>
                  <th className="px-2 py-1.5 text-left font-semibold">Shift</th>
                  <th className="px-2 py-1.5 text-right font-semibold">
                    Hours
                  </th>
                  <th className="px-2 py-1.5 text-right font-semibold">
                    Worked
                  </th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map((r) => (
                  <tr
                    key={r.d}
                    className="border-b border-dashed border-border last:border-0"
                  >
                    <td className="px-3 py-1 font-mono tabular-nums">
                      {shortDate(r.d)}
                    </td>
                    <td className="px-2 py-1">
                      {r.c?.isWorkingShift
                        ? `${r.c.startTime}–${r.c.endTime}`
                        : (r.c?.label ?? "—")}
                    </td>
                    <td className="px-2 py-1 text-right font-mono tabular-nums">
                      {r.hours ?? ""}
                    </td>
                    <td className="px-2 py-1 text-right font-mono">
                      {r.worked}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {monthTotals.hours}h paid over {monthTotals.days} days worked this
            month — public holidays are included.
          </p>
        </div>
      )}

      {view === "records" && data.sick.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No sickness recorded on your profile.
        </p>
      )}
      {view === "records" && data.sick.length > 0 && (
        <>
          <h2 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            My sick records
          </h2>
          <div className="divide-y divide-border rounded-lg border border-border bg-card text-xs">
            {data.sick.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between px-4 py-2"
              >
                <span>
                  {shortDate(s.fromDate)} → {shortDate(s.toDate)}
                </span>
                <Pill
                  tone={
                    s.status === "Justified"
                      ? "good"
                      : s.status === "Unjustified"
                        ? "bad"
                        : "warn"
                  }
                >
                  {s.status}
                </Pill>
              </div>
            ))}
          </div>
        </>
      )}

      {dialog === "off" && <DayOffDialog onClose={() => setDialog(null)} />}
      {dialog === "leave" && (
        <LeaveDialog
          remainingLeave={data.leaveSummary.available}
          allowance={data.leaveSummary.allowance}
          nextAccrual={data.leaveSummary.nextAccrual}
          plan={data.leavePlan.map((p) => ({ month: p.month, days: p.days }))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "sick" && <SickDialog onClose={() => setDialog(null)} />}
      {dialog === "swap" && (
        <SwapDialog
          initialDate={swapInitialDate}
          canPostOpenShift={data.canPostSwaps}
          myEntries={data.entries}
          codes={data.codes}
          peers={data.peers}
          peerShifts={data.peerShifts}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function LeaveDialog({
  remainingLeave,
  allowance,
  nextAccrual,
  plan,
  onClose,
}: {
  remainingLeave: number;
  allowance: number;
  nextAccrual: string;
  plan: { month: string; days: number | null }[];
  onClose: () => void;
}) {
  // Each type opens at the length the law gives it: annual 30 days, maternity 60, parental 5 working days,
  // bereavement 3 (5 for a spouse). Moving the start keeps that length and only moves the anchor.
  const [fromDate, setFromDate] = useState(addDays(todayIso(), 7));
  const [toDate, setToDate] = useState(
    leaveEndDate("Annual Vacation", addDays(todayIso(), 7), 30),
  );
  const setStart = (d: string) => {
    setFromDate(d);
    setToDate(leaveEndDate(leaveType, d, daysCount));
  };
  const [leaveType, setLeaveType] =
    useState<(typeof LEAVE_TYPES)[number]>("Annual Vacation");
  const [reason, setReason] = useState("");

  const daysCount = useMemo(() => {
    if (!fromDate || !toDate || toDate < fromDate) return 0;
    return (
      Math.round(
        (Date.parse(`${toDate}T00:00:00Z`) -
          Date.parse(`${fromDate}T00:00:00Z`)) /
          86_400_000,
      ) + 1
    );
  }, [fromDate, toDate]);

  const send = useRosterMutation(
    () => requestLeave({ data: { fromDate, toDate, leaveType, reason } }),
    "Leave request submitted for manager approval",
  );

  const valid = Boolean(
    fromDate &&
    toDate &&
    toDate >= fromDate &&
    fromDate >= todayIso() &&
    daysCount <= 90,
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>Request vacation or leave</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label className="text-xs">Leave type</Label>
            <Select
              value={leaveType}
              onValueChange={(v) => {
                const t = v as (typeof LEAVE_TYPES)[number];
                setLeaveType(t);
                setToDate(
                  leaveEndDate(t, fromDate, defaultLeaveDays(t, daysCount)),
                );
              }}
            >
              <SelectTrigger className="h-9 rounded-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAVE_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">From</Label>
              <DatePicker
                value={new Date(`${fromDate}T00:00:00`)}
                onChange={(d) => d && setStart(format(d, "yyyy-MM-dd"))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">To</Label>
              <DatePicker
                value={new Date(`${toDate}T00:00:00`)}
                onChange={(d) => d && setToDate(format(d, "yyyy-MM-dd"))}
              />
            </div>
          </div>
          {LEAVE_LAW_NOTES[leaveType] && (
            <p className="text-xs text-muted-foreground">
              {LEAVE_LAW_NOTES[leaveType]}
            </p>
          )}
          {daysCount > 0 && (
            <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-1.5 text-xs">
              <span>
                Duration: <strong className="font-mono">{daysCount}</strong> day
                {daysCount === 1 ? "" : "s"}
              </span>
              {leaveType === "Annual Vacation" && (
                <span
                  className={cn(
                    daysCount > remainingLeave &&
                      "font-semibold text-destructive",
                  )}
                >
                  Available:{" "}
                  <strong className="font-mono">
                    {remainingLeave.toFixed(1)}d
                  </strong>
                  <span className="opacity-70">
                    {" "}
                    of {allowance}/yr
                    {nextAccrual
                      ? ` · next credit ${shortDate(nextAccrual)}`
                      : ""}
                  </span>
                </span>
              )}
              {leaveType === "Annual Vacation" && (
                <span className="text-xs text-muted-foreground">
                  {plan.length === 0
                    ? "No leave months are open to you yet — ask your manager to assign one in Leave Plan."
                    : `You may book: ${plan
                        .slice(0, 6)
                        .map(
                          (x) =>
                            `${monthLabel(x.month).split(" ")[0]}${x.days == null ? "" : ` (${x.days}d)`}`,
                        )
                        .join(", ")}`}
                </span>
              )}
            </div>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Reason / notes (optional)</Label>
            <Input
              value={reason}
              maxLength={300}
              placeholder="e.g. Family trip, planned holiday"
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="h-9 rounded-full px-4 text-xs font-normal"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full px-4 text-xs font-normal"
            disabled={!valid || send.isPending}
            title={!valid ? "Complete the required fields first" : undefined}
            onClick={() => send.mutate(undefined, { onSuccess: onClose })}
          >
            {send.isPending ? "Submitting…" : "Submit request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SwapDialog({
  initialDate,
  myEntries,
  codes,
  peers,
  peerShifts,
  canPostOpenShift,
  onClose,
}: {
  initialDate?: string;
  myEntries: Entry[];
  codes: ShiftCode[];
  peers: { id: string; name: string; department: string; role: string }[];
  peerShifts: Entry[];
  /** False while management has the Open Shift board closed; direct swaps stay available. */
  canPostOpenShift: boolean;
  onClose: () => void;
}) {
  const today = todayIso();
  const codeMap = new Map(codes.map((c) => [c.code, c]));
  const myUpcomingShifts = myEntries
    .filter((e) => e.date >= today && codeMap.get(e.code)?.isWorkingShift)
    .sort((a, b) => a.date.localeCompare(b.date));

  const [type, setType] = useState<"Open Shift" | "Direct Swap">(
    canPostOpenShift ? "Open Shift" : "Direct Swap",
  );
  const [requesterDate, setRequesterDate] = useState(
    initialDate && myUpcomingShifts.some((s) => s.date === initialDate)
      ? initialDate
      : (myUpcomingShifts[0]?.date ?? ""),
  );
  const [targetStaffId, setTargetStaffId] = useState(peers[0]?.id ?? "");
  const swappableKind = (code: string) => {
    const c = codeMap.get(code);
    const kind = c?.kind || (c?.isWorkingShift ? "Working" : "Off");
    return kind === "Working" || kind === "Off" || kind === "Holiday";
  };
  const teammateShifts = peerShifts
    .filter(
      (e) =>
        e.staffId === targetStaffId && e.date >= today && swappableKind(e.code),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const [targetDate, setTargetDate] = useState(teammateShifts[0]?.date ?? "");
  const targetCode =
    teammateShifts.find((e) => e.date === targetDate)?.code ?? "";
  const targetKind = targetCode ? codeMap.get(targetCode)?.kind || "Off" : "";
  const [note, setNote] = useState("");

  const handlePeerChange = (id: string) => {
    setTargetStaffId(id);
    const firstShift = peerShifts
      .filter(
        (e) => e.staffId === id && e.date >= today && swappableKind(e.code),
      )
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    setTargetDate(firstShift?.date ?? "");
  };

  const send = useRosterMutation(
    () =>
      postShiftSwap({
        data: {
          type,
          requesterDate,
          ...(type === "Direct Swap" ? { targetStaffId, targetDate } : {}),
          note,
        },
      }),
    type === "Open Shift"
      ? "Posted to Open Shift board"
      : "Direct swap sent for manager approval",
  );

  const valid =
    Boolean(requesterDate) &&
    (type === "Open Shift" ||
      (Boolean(targetStaffId) &&
        Boolean(targetDate) &&
        !(
          requesterDate === targetDate &&
          myEntries.find((e) => e.date === requesterDate)?.code ===
            teammateShifts.find((s) => s.date === targetDate)?.code
        )));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>Offer or swap a shift</DialogTitle>
        </DialogHeader>
        {myUpcomingShifts.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            You don't have any upcoming working shifts rostered yet.
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                className="h-9 rounded-full text-xs"
                variant={type === "Open Shift" ? "default" : "outline"}
                disabled={!canPostOpenShift}
                title={
                  !canPostOpenShift
                    ? "The Open Shift board is closed until management approves"
                    : undefined
                }
                onClick={() => setType("Open Shift")}
              >
                Post as Open Shift
              </Button>
              <Button
                type="button"
                className="h-9 rounded-full text-xs"
                variant={type === "Direct Swap" ? "default" : "outline"}
                onClick={() => setType("Direct Swap")}
              >
                1-to-1 Direct Swap
              </Button>
            </div>
            {!canPostOpenShift && (
              <p className="text-xs text-muted-foreground">
                Posting to the Open Shift board is paused until management
                approves — a 1-to-1 swap with a colleague still works.
              </p>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Your shift to give up</Label>
              <Select value={requesterDate} onValueChange={setRequesterDate}>
                <SelectTrigger
                  className="h-9 rounded-full text-xs"
                  aria-label="Choose your shift…"
                >
                  <SelectValue placeholder="Choose your shift…" />
                </SelectTrigger>
                <SelectContent>
                  {myUpcomingShifts.map((s) => {
                    const sc = codeMap.get(s.code);
                    return (
                      <SelectItem key={s.date} value={s.date}>
                        {shortDate(s.date)} ·{" "}
                        {sc
                          ? `${sc.startTime}–${sc.endTime} (${s.code})`
                          : s.code}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {type === "Direct Swap" && (
              <>
                <div className="space-y-1">
                  <Label className="text-xs">Swap with teammate</Label>
                  <Select
                    value={targetStaffId}
                    onValueChange={handlePeerChange}
                  >
                    <SelectTrigger
                      className="h-9 rounded-full text-xs"
                      aria-label="Choose teammate…"
                    >
                      <SelectValue placeholder="Choose teammate…" />
                    </SelectTrigger>
                    <SelectContent>
                      {peers.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} ({p.department})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">
                    Teammate's shift you will take
                  </Label>
                  {teammateShifts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No upcoming shifts or days off rostered for this teammate.
                    </p>
                  ) : (
                    <>
                      <Select value={targetDate} onValueChange={setTargetDate}>
                        <SelectTrigger
                          className="h-9 rounded-full text-xs"
                          aria-label="Choose their day…"
                        >
                          <SelectValue placeholder="Choose their day…" />
                        </SelectTrigger>
                        <SelectContent>
                          {teammateShifts.map((s) => {
                            const sc = codeMap.get(s.code);
                            return (
                              <SelectItem key={s.date} value={s.date}>
                                {shortDate(s.date)} ·{" "}
                                {sc?.isWorkingShift && sc.startTime
                                  ? `${sc.startTime}–${sc.endTime}`
                                  : (sc?.label ?? s.code)}{" "}
                                (${s.code})
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                      {targetKind === "Off" && (
                        <p className="text-xs text-muted-foreground">
                          Their day off: they work your shift and you take the
                          rest day.
                        </p>
                      )}
                      {targetKind === "Holiday" && (
                        <p className="text-xs text-muted-foreground">
                          A public holiday: they work your shift and the paid
                          holiday moves to you.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Note (optional)</Label>
              <Input
                value={note}
                maxLength={200}
                placeholder="e.g. Family commitment, can cover next week"
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            className="h-9 rounded-full px-4 text-xs font-normal"
            onClick={onClose}
          >
            Cancel
          </Button>
          {myUpcomingShifts.length > 0 && (
            <Button
              className="h-9 rounded-full px-4 text-xs font-normal"
              disabled={!valid || send.isPending}
              title={!valid ? "Complete the required fields first" : undefined}
              onClick={() => send.mutate(undefined, { onSuccess: onClose })}
            >
              {send.isPending
                ? "Submitting…"
                : type === "Open Shift"
                  ? "Post Open Shift"
                  : "Request Swap"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DayOffDialog({ onClose }: { onClose: () => void }) {
  const [date, setDate] = useState(addDays(todayIso(), 7));
  const [reason, setReason] = useState("");
  const send = useRosterMutation(
    () => requestDayOff({ data: { date, reason } }),
    "Request sent to your manager",
  );
  const valid = date >= todayIso();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>Request a day off</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label className="text-xs">Date</Label>
            <DatePicker
              value={new Date(`${date}T00:00:00`)}
              onChange={(d) => d && setDate(format(d, "yyyy-MM-dd"))}
            />
          </div>
          {!valid && (
            <p className="text-xs text-destructive">
              Pick today or a future date.
            </p>
          )}
          <div className="space-y-1">
            <Label className="text-xs">Reason (optional)</Label>
            <Input
              value={reason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="h-9 rounded-full px-4 text-xs font-normal"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full px-4 text-xs font-normal"
            disabled={!valid || send.isPending}
            title={!valid ? "Complete the required fields first" : undefined}
            onClick={() => send.mutate(undefined, { onSuccess: onClose })}
          >
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SickDialog({ onClose }: { onClose: () => void }) {
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());
  const [note, setNote] = useState("");
  const [file, setFile] = useState<{ url: string; filename: string } | null>(
    null,
  );
  const { upload, isUploading } = useUpload();
  const send = useRosterMutation(
    () =>
      submitSickCertificate({
        data: {
          fromDate: from,
          toDate: to,
          note,
          url: file!.url,
          filename: file!.filename,
        },
      }),
    "Certificate submitted",
  );
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const { url } = await upload(f);
      setFile({ url, filename: f.name });
    } catch {
      toast.error("Upload failed, please try again.");
    }
  };
  const tooLong = addDays(from, 60) < to;
  const valid = file && to >= from && !tooLong;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-lg">
        <DialogHeader>
          <DialogTitle>Submit a sick certificate</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">From</Label>
              <DatePicker
                value={new Date(`${from}T00:00:00`)}
                onChange={(d) => d && setFrom(format(d, "yyyy-MM-dd"))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">To</Label>
              <DatePicker
                value={new Date(`${to}T00:00:00`)}
                onChange={(d) => d && setTo(format(d, "yyyy-MM-dd"))}
              />
            </div>
          </div>
          {tooLong && (
            <p className="text-xs text-destructive">
              Submit at most 60 days at once.
            </p>
          )}
          {to < from && (
            <p className="text-xs text-destructive">
              The To date must be on or after From.
            </p>
          )}
          <label className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed border-border p-4 text-xs text-muted-foreground hover:border-primary">
            <FileUp className="h-4 w-4" />
            {isUploading ? (
              "Uploading…"
            ) : file ? (
              <span className="font-semibold text-foreground">
                {file.filename}
              </span>
            ) : (
              "Attach certificate (photo or PDF)"
            )}
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={onFile}
              disabled={isUploading}
            />
          </label>
          <div className="space-y-1">
            <Label className="text-xs">
              Note (optional — no medical details)
            </Label>
            <Input
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            className="h-9 rounded-full px-4 text-xs font-normal"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            className="h-9 rounded-full px-4 text-xs font-normal"
            disabled={!valid || send.isPending || isUploading}
            title={
              !valid
                ? "Complete the required fields first"
                : isUploading
                  ? "Uploading the certificate…"
                  : undefined
            }
            onClick={() => send.mutate(undefined, { onSuccess: onClose })}
          >
            Submit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
