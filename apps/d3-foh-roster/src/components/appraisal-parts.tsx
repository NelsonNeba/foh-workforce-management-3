import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, FileDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@project/components/ui/button';
import { cn } from '@project/components/lib/utils';
import { downloadAppraisalPdf } from '../lib/roster.functions';

const STEPS = ['Self review', 'Manager review', 'Discussed', 'Acknowledged'] as const;

/** Where the appraisal is, as four steps rather than a paragraph to read. */
export function ReviewSteps({ status }: { status: string }) {
  const at = Math.max(0, STEPS.indexOf((status === 'Not started' ? 'Self review' : status) as (typeof STEPS)[number]));
  return (
    <ol className="flex w-full items-center gap-1 sm:gap-2" aria-label="Appraisal progress">
      {STEPS.map((step, i) => {
        const done = i < at || status === 'Acknowledged';
        const current = i === at && status !== 'Acknowledged';
        return (
          <li key={step} className="flex flex-1 items-center gap-1 sm:gap-2">
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                done && 'border-primary bg-primary text-primary-foreground',
                current && 'border-primary text-primary ring-4 ring-primary/15',
                !done && !current && 'border-border text-muted-foreground',
              )}
            >
              {done ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={cn('hidden text-xs sm:inline', current ? 'font-semibold' : 'text-muted-foreground')}>
              {step}
            </span>
            {i < STEPS.length - 1 && <span className={cn('h-px flex-1', done ? 'bg-primary' : 'bg-border')} />}
          </li>
        );
      })}
    </ol>
  );
}

/** A numbered part of the form that folds away, with its progress in the header. */
export function FormSection({
  number,
  title,
  status,
  done,
  children,
  defaultOpen = true,
}: {
  number?: number;
  title: string;
  status?: string;
  done?: boolean;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-xl border border-border bg-background">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left active:scale-100"
        aria-expanded={open}
      >
        {number !== undefined && (
          <span
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
              done ? 'bg-success-subtle text-success' : 'bg-accent text-accent-foreground',
            )}
          >
            {done ? <Check className="size-4" /> : number}
          </span>
        )}
        <span className="flex-1 text-base font-semibold">{title}</span>
        {status && <span className="text-xs text-muted-foreground">{status}</span>}
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-4 border-t border-border px-4 py-4">{children}</div>}
    </section>
  );
}

/** One signature box: who signs, when, and whether it is done. */
export function SignOff({ role, name, date, note }: { role: string; name: string; date: string; note?: string }) {
  return (
    <div
      className={cn(
        'rounded-xl border p-3',
        date ? 'border-success-border bg-success-subtle/40' : 'border-dashed border-border',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{role}</span>
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[11px] font-semibold',
            date ? 'bg-success-subtle text-success' : 'bg-muted text-muted-foreground',
          )}
        >
          {date ? 'Signed' : 'Waiting'}
        </span>
      </div>
      <div className="mt-2 text-sm font-semibold">{name || 'Not set'}</div>
      <div className="text-xs text-muted-foreground">{date ? `Signed ${date}` : 'Not signed yet'}</div>
      {note && <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">“{note}”</p>}
    </div>
  );
}

/** Builds the appraisal PDF on the server and opens it in a new tab. */
export function PdfButton({ appraisalId }: { appraisalId: string }) {
  const pdf = useMutation({
    mutationFn: () => downloadAppraisalPdf({ data: { id: appraisalId } }),
    onSuccess: ({ url }) => {
      const opened = window.open(url, '_blank', 'noopener');
      if (!opened) window.location.href = url;
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Button variant="outline" size="sm" onClick={() => pdf.mutate()} disabled={pdf.isPending}>
      {pdf.isPending ? <Loader2 className="size-4 animate-spin" /> : <FileDown className="size-4" />}
      {pdf.isPending ? 'Preparing PDF…' : 'Print / PDF'}
    </Button>
  );
}
