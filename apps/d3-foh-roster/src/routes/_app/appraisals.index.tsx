import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { ChevronLeft, ChevronRight, ClipboardCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { RouteError, PageHeader, PageSkeleton, Pill, Stat, StatRow, Toolbar } from '../../components/bits';
import { createCheckIns, createReviewCycle, getAppraisals, openCheckIn } from '../../lib/roster.functions';
import { sortStaff, todayIso } from '../../lib/rota';
import { missingCycle, reviewWindow, APPRAISAL_BANDS } from '../../lib/appraisal';
import { visualLayoutQuery } from '../../lib/queries';

const appraisalsQuery = () => ({ queryKey: ['appraisals'] as const, queryFn: () => getAppraisals() });

export const Route = createFileRoute('/_app/appraisals/')({
  validateSearch: z.object({ year: z.coerce.number().optional() }),
  loader: ({ context }) => context.queryClient.ensureQueryData(appraisalsQuery()),
  head: () => ({ meta: [{ title: 'Appraisals · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: AppraisalsPage,
});

const TONE: Record<string, 'good' | 'warn' | 'bad' | 'muted'> = {
  Acknowledged: 'good',
  Discussed: 'good',
  'Manager review': 'warn',
  'Self review': 'muted',
  'Not started': 'muted',
};

function AppraisalsPage() {
  const { data } = useSuspenseQuery(appraisalsQuery());
  const { data: visualLayout } = useQuery(visualLayoutQuery('appraisals'));
  const visualBlocks = visualLayout?.blocks ?? ['summary', 'cycle', 'reviews'];
  const { year: yearParam } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const year = yearParam ?? Number(todayIso().slice(0, 4));
  const cycle = reviewWindow(year);

  const open = data.appraisals.filter(a => a.cycle === cycle.cycle);
  const missing = missingCycle(data.staff, data.appraisals, cycle.cycle);
  const done = open.filter(a => a.status === 'Acknowledged').length;
  const waiting = open.filter(a => a.status === 'Self review' || a.status === 'Not started').length;

  const create = useMutation({
    mutationFn: () => createReviewCycle({ data: { year } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appraisals'] }),
  });

  const [pick, setPick] = useState('');

  const startCheckIn = useMutation({
    mutationFn: (staffId: string) => openCheckIn({ data: { staffId } }),
    onSuccess: res => {
      queryClient.invalidateQueries({ queryKey: ['appraisals'] });
      if (res.id) navigate({ to: '/appraisals/$id', params: { id: res.id } });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const checkIns = useMutation({
    mutationFn: () => createCheckIns(),
    onSuccess: res => {
      toast.success(
        res.created ? `${res.created} check-in${res.created === 1 ? '' : 's'} opened.` : 'No check-ins are due.',
      );
      queryClient.invalidateQueries({ queryKey: ['appraisals'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const byStaff = new Map(open.map(a => [a.staffId, a]));
  const banded = APPRAISAL_BANDS.map(band => ({ band, n: open.filter(a => a.band === band).length })).filter(b => b.n > 0);
  const staffName = new Map(data.staff.map(s => [s.id, s.name]));
  const rows = sortStaff(data.staff).filter(s => s.active && !s.leftOn);

  return (
    <div className="flex flex-col">
      <PageHeader
        title="Appraisals"
        subtitle={`${cycle.cycle} cycle · due ${cycle.due} · ${done} acknowledged of ${open.length || rows.length}`}
      />

      <div data-foh-element="summary" style={{ order: visualBlocks.indexOf('summary') }}><StatRow>
        <Stat label="Reviews" value={String(open.length)} hint={`of ${rows.length} active staff`} />
        <Stat
          label="Awaiting self-review"
          value={String(waiting)}
          hint="not yet written"
          tone={waiting ? 'warn' : undefined}
        />
        <Stat
          label="Acknowledged"
          value={String(done)}
          hint="signed by the person"
          tone={done === open.length && open.length > 0 ? 'good' : undefined}
        />
        <Stat
          label="Not created"
          value={String(missing.length)}
          hint={missing.length ? 'open the cycle' : 'everyone has one'}
        />
      </StatRow></div>

      {banded.length > 0 && (
        <p className="mb-3 text-xs text-muted-foreground">
          Outcomes so far: {banded.map(b => `${b.n} ${b.band.toLowerCase()}`).join(' · ')}
        </p>
      )}

      <Toolbar data-foh-element="cycle" style={{ order: visualBlocks.indexOf('cycle') }}>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate({ search: { year: year - 1 } })}
          aria-label="Previous year"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="text-sm font-semibold tabular-nums">{year}</span>
        <Button variant="outline" size="sm" onClick={() => navigate({ search: { year: year + 1 } })} aria-label="Next year">
          <ChevronRight className="size-4" />
        </Button>
        <span className="flex-1" />
        {missing.length > 0 && (
          <Button size="sm" onClick={() => create.mutate()} disabled={create.isPending}>
            <ClipboardCheck className="size-4" />
            {create.isPending ? 'Creating…' : `Create ${year} reviews for ${missing.length}`}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => checkIns.mutate()} disabled={checkIns.isPending}>
          {checkIns.isPending ? 'Checking…' : 'Open due check-ins'}
        </Button>
        <Select value={pick} onValueChange={setPick}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Check-in for…" />
          </SelectTrigger>
          <SelectContent>
            {rows.map(person => (
              <SelectItem key={person.id} value={person.id}>
                {person.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          disabled={!pick || startCheckIn.isPending}
          onClick={() => startCheckIn.mutate(pick)}
        >
          {startCheckIn.isPending ? 'Opening…' : 'Open check-in'}
        </Button>
      </Toolbar>

      <div className="overflow-auto rounded-lg border border-border bg-card" style={{ order: visualBlocks.indexOf('reviews') }}>
        <table className="w-full text-sm">
          <thead className="border-b border-border text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Name</th>
              <th className="px-3 py-2 text-left font-semibold">Group</th>
              <th className="px-3 py-2 text-left font-semibold">Kind</th>
              <th className="px-3 py-2 text-left font-semibold">Status</th>
              <th className="px-3 py-2 text-left font-semibold">Reviewer</th>
              <th className="px-3 py-2 text-right font-semibold">Due</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map(person => {
              const review = byStaff.get(person.id);
              return (
                <tr key={person.id} className="border-b border-border/60 last:border-0">
                  <td className="px-3 py-2">
                    {review ? (
                      <Link to="/appraisals/$id" params={{ id: review.id }} className="hover:underline">
                        {person.name}
                      </Link>
                    ) : (
                      person.name
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{person.filterGroup || person.role}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{review?.kind || '—'}</td>
                  <td className="px-3 py-2">
                    {review ? (
                      <Pill tone={TONE[review.status] ?? 'muted'}>{review.status}</Pill>
                    ) : (
                      <span className="text-muted-foreground">Not created</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {review?.reviewerId ? (staffName.get(review.reviewerId) ?? '—') : '—'}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{review?.dueDate || '—'}</td>
                  <td className="px-3 py-2 text-right">
                    {review ? (
                      <Link
                        to="/appraisals/$id"
                        params={{ id: review.id }}
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        Review →
                      </Link>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        A review is only ever what was written in it. Nothing here is scored from attendance.
      </p>
    </div>
  );
}
