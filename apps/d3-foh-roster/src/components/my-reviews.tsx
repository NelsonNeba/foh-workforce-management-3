import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { Pill } from './bits';
import { CheckInForm } from './check-in-form';
import { acknowledgeReview, getMyReviews, saveCheckInAnswer, submitSelfReview } from '../lib/roster.functions';

const STATUS_TONE: Record<string, 'good' | 'warn' | 'muted'> = {
  Acknowledged: 'good',
  Discussed: 'warn',
  'Manager review': 'muted',
  'Self review': 'warn',
  'Not started': 'muted',
};

/**
 * The staff side of a review: write your side, then read and sign off what was agreed.
 * Nothing here shows a manager's text before the status says the conversation happened.
 */
export function MyReviews() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['my-reviews'], queryFn: () => getMyReviews() });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [objectives, setObjectives] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['my-reviews'] });

  const submit = useMutation({
    mutationFn: (vars: { id: string; text: string; objectives?: string }) => submitSelfReview({ data: vars }),
    onSuccess: () => {
      toast.success('Your side is with your manager.');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const checkIn = useMutation({
    mutationFn: (patch: { appraisalId: string; promptId: string; employeeRating?: number; employeeComment?: string }) =>
      saveCheckInAnswer({ data: patch }),
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  const acknowledge = useMutation({
    mutationFn: (vars: { id: string; note?: string; disagree?: boolean }) => acknowledgeReview({ data: vars }),
    onSuccess: (_r, vars) => {
      toast.success(vars.disagree ? 'Sent to a second manager.' : 'Review acknowledged.');
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading your reviews…</p>;

  const reviews = data?.appraisals ?? [];
  if (!reviews.length) {
    return (
      <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
        You do not have a review open yet. Your manager opens them near the end of the year.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {reviews.map(review => {
        const goals = (data?.goals ?? []).filter(g => g.appraisalId === review.id);
        const mineToWrite = review.status === 'Self review' || review.status === 'Not started';
        const value = draft[review.id] ?? review.selfReview;

        return (
          <div key={review.id} className="rounded-lg border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">
                  {review.kind === '90-day' ? '90-day check-in' : `${review.cycle} review`}
                </div>
                <div className="text-xs text-muted-foreground">
                  {review.periodFrom} to {review.periodTo}
                  {review.dueDate ? ` · due ${review.dueDate}` : ''}
                </div>
              </div>
              <Pill tone={STATUS_TONE[review.status] ?? 'muted'}>{review.status}</Pill>
            </div>

            {review.kind !== 'Annual' && (
              <div className="mb-4">
                <CheckInForm
                  mode="employee"
                  editable={mineToWrite}
                  prompts={data?.prompts ?? []}
                  answers={(data?.answers ?? []).filter(a => a.appraisalId === review.id)}
                  onSave={patch =>
                    checkIn.mutate({
                      appraisalId: review.id,
                      promptId: patch.promptId,
                      employeeRating: patch.employeeRating,
                      employeeComment: patch.employeeComment,
                    })
                  }
                />
              </div>
            )}

            {mineToWrite && (
              <div className="space-y-2">
                <Label htmlFor={`self-${review.id}`}>
                  {review.kind === 'Annual' ? 'Your side' : 'Anything else before you send it?'}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {review.kind === '90-day'
                    ? 'Six questions, not a form: how is it going, what is hard, what do you need, how is the rota, anything to raise, anything you want to learn.'
                    : 'What went well, what was hard, and what you want to work on. Your manager reads this before writing theirs.'}
                </p>
                <Textarea
                  id={`self-${review.id}`}
                  rows={5}
                  value={value}
                  onChange={e => setDraft(d => ({ ...d, [review.id]: e.target.value }))}
                  placeholder="In your own words"
                />
                <Label htmlFor={`obj-${review.id}`}>Objectives for the next 12 months (optional)</Label>
                <p className="text-xs text-muted-foreground">
                  One per line. The form says objectives are set jointly, so what you write here is what your manager reviews
                  with you - nothing is agreed until you both sign it off.
                </p>
                <Textarea
                  id={`obj-${review.id}`}
                  rows={3}
                  value={objectives[review.id] ?? ''}
                  onChange={e => setObjectives(o => ({ ...o, [review.id]: e.target.value }))}
                  placeholder="e.g. be signed off on bar by March"
                />
                <Button
                  size="sm"
                  disabled={submit.isPending || !value.trim()}
                  onClick={() =>
                    submit.mutate({ id: review.id, text: value, objectives: objectives[review.id] || undefined })
                  }
                >
                  {submit.isPending ? 'Sending…' : 'Send to my manager'}
                </Button>
              </div>
            )}

            {review.status === 'Manager review' && (
              <p className="text-sm text-muted-foreground">
                Sent{review.selfSubmitted ? ` on ${review.selfSubmitted}` : ''}. Your manager is writing their side.
              </p>
            )}

            {(review.status === 'Discussed' || review.status === 'Acknowledged') && (
              <div className="space-y-3">
                {review.band && (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Outcome</span>
                    <span className="font-semibold">{review.band}</span>
                    {review.goalMark && (
                      <span className="text-xs text-muted-foreground">· goals {review.goalMark.toLowerCase()}</span>
                    )}
                  </div>
                )}
                {review.strengths && (
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Strengths</div>
                    <p className="whitespace-pre-wrap text-sm">{review.strengths}</p>
                  </div>
                )}
                {review.development && (
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Development</div>
                    <p className="whitespace-pre-wrap text-sm">{review.development}</p>
                  </div>
                )}

                {goals.length > 0 && (
                  <div>
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Agreed goals</div>
                    <ul className="mt-1 space-y-1 text-sm">
                      {goals.map(g => (
                        <li key={g.id} className="flex items-center justify-between gap-3">
                          <span>{g.title}</span>
                          <span className="text-xs text-muted-foreground">
                            {g.status}
                            {g.dueDate ? ` · ${g.dueDate}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {review.status === 'Discussed' ? (
                  <div className="space-y-2 border-t border-border pt-3">
                    <Label htmlFor={`ack-${review.id}`}>Anything to add? (optional)</Label>
                    <Textarea
                      id={`ack-${review.id}`}
                      rows={2}
                      value={note[review.id] ?? ''}
                      onChange={e => setNote(n => ({ ...n, [review.id]: e.target.value }))}
                      placeholder="Your note is kept with the review"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={acknowledge.isPending}
                        onClick={() => acknowledge.mutate({ id: review.id, note: note[review.id] || undefined })}
                      >
                        {acknowledge.isPending ? 'Saving…' : 'Acknowledge'}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={acknowledge.isPending || !(note[review.id] ?? '').trim()}
                        onClick={() => acknowledge.mutate({ id: review.id, note: note[review.id], disagree: true })}
                      >
                        I don&apos;t agree
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      A disagreement needs a reason in the box above, and goes to a second manager rather than closing the
                      review.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Acknowledged {review.acknowledgedOn || 'without a date'}
                    {review.acknowledgeNote ? ` - “${review.acknowledgeNote}”` : ''}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
