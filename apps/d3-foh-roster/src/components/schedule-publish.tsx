import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@project/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@project/components/ui/dialog";
import { shortDate } from "../lib/rota";
import { previewPublish } from "../lib/roster.functions";
import type { PublishSummary } from "../lib/publish-summary";

type Summary = PublishSummary;

/**
 * Publish, but only after the edits are actually saved.
 *
 * The old button called flushSaves() and then published in the same tick, so a publish could race the
 * write it was meant to include. This one drains the save queue first, refuses to continue if a write
 * failed, and shows what staff are about to see before anything is published.
 */
export function SchedulePublish({
  pending,
  drain,
  onPublish,
  publishing,
  warningCount,
  view,
  className,
}: {
  pending: number;
  drain: () => Promise<boolean>;
  onPublish: () => Promise<unknown>;
  publishing: boolean;
  warningCount: number;
  view: { from: string; to: string };
  /** Bumped by anything outside this button — the health strip's Unpublished count — to open the review. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);

  const review = async () => {
    setBusy(true);
    try {
      if (!(await drain())) {
        toast.error(
          "Some edits have not saved yet — retry the save, then publish.",
        );
        return;
      }
      setSummary(await previewPublish());
      setOpen(true);
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Could not read the pending changes.",
      );
    } finally {
      setBusy(false);
    }
  };

  // One entry point, one dialog, one drain.
  const confirm = async () => {
    setBusy(true);
    try {
      await onPublish();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const outside =
    !!summary &&
    !!summary.from &&
    !!summary.to &&
    (summary.from < view.from || summary.to > view.to);

  return (
    <>
      <Button
        // The only saturated fill in the header row, and only when there is something to publish.
        variant={pending > 0 ? "default" : "outline"}
        className={className}
        disabled={pending === 0 || publishing || busy}
        onClick={() => void review()}
        title={
          pending === 0
            ? "Nothing to publish"
            : `Review and publish ${pending} change${pending === 1 ? "" : "s"}`
        }
      >
        {busy || publishing ? "Publishing…" : "Publish"}
        {pending > 0 && (
          <span className="ml-1.5 rounded-full bg-primary px-1.5 text-[10px] font-semibold tabular-nums text-primary-foreground">
            {pending > 99 ? "99+" : pending}
          </span>
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-md">
          <DialogHeader>
            <DialogTitle>Publish schedule</DialogTitle>
            <DialogDescription>
              Staff see these changes in My Shifts as soon as you publish.
            </DialogDescription>
          </DialogHeader>
          {summary && (
            <dl className="space-y-1.5 text-xs">
              {[
                ["Shifts changed", String(summary.shifts)],
                ["Days affected", String(summary.days)],
                ["Employees affected", String(summary.employees)],
                [
                  "Departments",
                  summary.departments.length
                    ? summary.departments
                        .map((d) => `${d.name} ${d.people}`)
                        .join(" · ")
                    : "none",
                ],
                [
                  "Date range",
                  summary.from && summary.to
                    ? `${shortDate(summary.from)} → ${shortDate(summary.to)}`
                    : "none",
                ],
                ["Rule warnings in this view", String(warningCount)],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-3"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-mono tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {outside && (
            <p className="rounded-md border border-warning-border bg-warning-subtle px-2 py-1.5 text-xs text-warning">
              This includes changes outside the dates on screen (
              {shortDate(summary!.from!)} → {shortDate(summary!.to!)}).
              Publishing covers every pending change on the roster.
            </p>
          )}
          {warningCount > 0 && (
            <p className="text-xs text-muted-foreground">
              Warnings are advice, not blocks: they are counted for the dates in
              view only and publishing will not stop.
            </p>
          )}
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={busy || publishing}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void confirm()}
              disabled={busy || publishing || !summary?.shifts}
            >
              {publishing || busy
                ? "Publishing…"
                : `Publish ${summary?.shifts ?? ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
