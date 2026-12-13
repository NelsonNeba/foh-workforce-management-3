import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { Textarea } from '@project/components/ui/textarea';
import { RouteError, PageSkeleton, PageHeader, Pill } from '../../components/bits';
import { CheckInForm } from '../../components/check-in-form';
import {
  addShiftNote,
  getAppraisalDetail,
  saveCheckInAnswer,
  saveGoal,
  saveManagerReview,
  saveRating,
  saveStationSignoff,
} from '../../lib/roster.functions';
import { GOAL_MARKS, SHIFT_NOTE_KINDS, STATIONS, STATION_LEVELS, needsSecondReviewer } from '../../lib/appraisal';
import { CATEGORY_DEFINITIONS, anchorFor, groupCriteria, levelsFor } from '../../lib/appraisal-criteria';
import { todayIso } from '../../lib/rota';
import { VENUE_NAME, niceDate } from '../../lib/venue';
import { FormSection, PdfButton, ReviewSteps, SignOff } from '../../components/appraisal-parts';

const detailQuery = (id: string) => ({
  queryKey: ['appraisal', id] as const,
  queryFn: () => getAppraisalDetail({ data: { id } }),
});

export const Route = createFileRoute('/_app/appraisals/$id')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(detailQuery(params.id)),
  head: () => ({ meta: [{ title: 'Appraisal · Onelife Kitchen & Cafe' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: AppraisalDetail,
});

const TONE_TEXT: Record<string, string> = {
  good: 'text-emerald-600',
  warn: 'text-amber-600',
  bad: 'text-red-600',
};

type CriterionView = { id: string; criterion: string; category: string; order: number; anchors: string[] };
type RatingView = { id: string; criterionId: string; level: string; comment: string };

/**
 * The assessment in six categories, each criterion answered by picking one of its anchors. The anchor statement
 * is the answer; the level behind it only exists so the overall can be worked out from the answers.
 */
function CriteriaSection({
  criteria,
  ratings,
  onRate,
}: {
  criteria: CriterionView[];
  ratings: RatingView[];
  onRate: (criterionId: string, level: string, comment: string, id?: string) => void;
}) {
  const byCriterion = new Map(ratings.map(r => [r.criterionId, r]));
  return (
    <div className="space-y-5">
      {groupCriteria(criteria).map(group => (
        <div key={group.category}>
          <h3 className="text-xs uppercase tracking-wide text-muted-foreground">{group.category}</h3>
          {CATEGORY_DEFINITIONS[group.category] && (
            <p className="mb-2 text-xs text-muted-foreground">{CATEGORY_DEFINITIONS[group.category]}</p>
          )}
          <div className="space-y-2">
            {group.items.map(criterion => {
              const rating = byCriterion.get(criterion.id);
              const levels = levelsFor(criterion.anchors);
              return (
                <div key={criterion.id} className="rounded-lg border border-border bg-card p-3">
                  <div className="text-sm font-medium">{criterion.criterion}</div>
                  <Select
                    value={rating?.level || 'none'}
                    onValueChange={value => {
                      if (value === 'none') return;
                      onRate(criterion.id, value, rating?.comment ?? '', rating?.id);
                    }}
                  >
                    <SelectTrigger className="mt-2 w-full" aria-label="Choose the answer that fits">
                      <SelectValue placeholder="Choose the answer that fits" />
                    </SelectTrigger>
                    <SelectContent className="max-w-[44rem]">
                      <SelectItem value="none">Not answered</SelectItem>
                      {levels.map((level, index) => (
                        <SelectItem key={level} value={level}>
                          {criterion.anchors[index] ?? level}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {rating?.level && (
                    <p className="mt-1 text-xs text-muted-foreground">{anchorFor(criterion, rating.level)}</p>
                  )}
                  <Input
                    className="mt-2"
                    defaultValue={rating?.comment ?? ''}
                    placeholder="Evidence or example (optional)"
                    onBlur={e => {
                      const next = e.target.value.trim();
                      if (!rating?.level || next === rating.comment) return;
                      onRate(criterion.id, rating.level, next, rating.id);
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One row of the evidence panel. A measure with no value says so rather than showing a zero. */
function Measure({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'good' | 'warn' | 'bad';
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${tone ? TONE_TEXT[tone] : ''}`}>{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

function AppraisalDetail() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(detailQuery(id));
  const queryClient = useQueryClient();
  const { appraisal, person, evidence, reviewerName } = data;

  const [goalMark, setGoalMark] = useState(appraisal.goalMark);
  const [strengths, setStrengths] = useState(appraisal.strengths);
  const [development, setDevelopment] = useState(appraisal.development);
  const [second, setSecond] = useState(appraisal.secondReviewerId || 'none');
  const [accomplishments, setAccomplishments] = useState(appraisal.accomplishments);

  const [goalTitle, setGoalTitle] = useState('');
  const [goalDue, setGoalDue] = useState('');
  const [station, setStation] = useState<string>(STATIONS[0]);
  const [level, setLevel] = useState<string>(STATION_LEVELS[1]);
  const [noteKind, setNoteKind] = useState<string>(SHIFT_NOTE_KINDS[0]);
  const [noteDate, setNoteDate] = useState(todayIso());
  const [noteMinutes, setNoteMinutes] = useState('');
  const [noteText, setNoteText] = useState('');

  useEffect(() => {
    setGoalMark(appraisal.goalMark);
    setStrengths(appraisal.strengths);
    setDevelopment(appraisal.development);
    setSecond(appraisal.secondReviewerId || 'none');
    setAccomplishments(appraisal.accomplishments);
  }, [
    appraisal.id,
    appraisal.band,
    appraisal.goalMark,
    appraisal.strengths,
    appraisal.development,
    appraisal.secondReviewerId,
    appraisal.accomplishments,
  ]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['appraisal', id] });
    queryClient.invalidateQueries({ queryKey: ['appraisals'] });
  };

  const save = useMutation({
    mutationFn: (status?: 'Discussed') =>
      saveManagerReview({
        data: {
          id,
          goalMark,
          strengths,
          development,
          secondReviewerId: second === 'none' ? undefined : second,
          accomplishments,
          ...(status ? { status, discussedOn: todayIso() } : {}),
        },
      }),
    onSuccess: (res, status) => {
      toast.success(
        status === 'Discussed'
          ? `Marked as discussed. Overall: ${res.band} (${res.average.toFixed(2)}).`
          : `Review saved. Overall: ${res.band} (${res.average.toFixed(2)}).`,
      );
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rate = useMutation({
    mutationFn: (vars: { criterionId: string; level: string; comment: string; id?: string }) =>
      saveRating({
        data: {
          appraisalId: id,
          staffId: person.id,
          criterionId: vars.criterionId,
          level: vars.level,
          comment: vars.comment,
          id: vars.id,
        },
      }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const checkIn = useMutation({
    mutationFn: (patch: {
      promptId: string;
      employeeRating?: number;
      supervisorRating?: number;
      employeeComment?: string;
      supervisorComment?: string;
    }) => saveCheckInAnswer({ data: { appraisalId: id, ...patch } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const addGoal = useMutation({
    mutationFn: () =>
      saveGoal({ data: { appraisalId: id, staffId: person.id, title: goalTitle.trim(), dueDate: goalDue || undefined } }),
    onSuccess: () => {
      setGoalTitle('');
      setGoalDue('');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markGoal = useMutation({
    mutationFn: (vars: { goalId: string; title: string; dueDate: string; status: 'Open' | 'Done' | 'Dropped' }) =>
      saveGoal({
        data: {
          id: vars.goalId,
          appraisalId: id,
          staffId: person.id,
          title: vars.title,
          dueDate: vars.dueDate,
          status: vars.status,
        },
      }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const addSignoff = useMutation({
    mutationFn: () =>
      saveStationSignoff({
        data: { staffId: person.id, station, level: level as 'Training' | 'Signed off' | 'Can train others' },
      }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });

  const addNote = useMutation({
    mutationFn: () =>
      addShiftNote({
        data: {
          staffId: person.id,
          kind: noteKind as 'Late arrival' | 'No-show' | 'Praise' | 'Complaint' | 'Extra mile',
          date: noteDate,
          minutes: noteMinutes ? Number(noteMinutes) : undefined,
          note: noteText || undefined,
        },
      }),
    onSuccess: () => {
      setNoteText('');
      setNoteMinutes('');
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const busy = save.isPending;
  const certTone =
    evidence.certDaysLeft === null
      ? undefined
      : evidence.certDaysLeft < 0
        ? 'bad'
        : evidence.certDaysLeft < 30
          ? 'warn'
          : 'good';
  const needsSecond = needsSecondReviewer(data.overall.band);

  const isCheckIn = appraisal.kind === '90-day' || appraisal.kind === 'Probation';
  const summaryDone = [strengths, development, accomplishments].filter(t => t.trim()).length;
  const bandTone =
    data.overall.band === 'Excellent' || data.overall.band === 'Good'
      ? 'good'
      : data.overall.band === 'Adequate'
        ? 'warn'
        : data.overall.band
          ? 'bad'
          : 'muted';

  return (
    <div className="pb-24">
      <Link
        to="/appraisals"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> All appraisals
      </Link>

      <PageHeader
        title={person.name}
        subtitle={`${isCheckIn ? `${appraisal.kind === '90-day' ? '30/60/90 day check-in' : 'Probation check-in'}` : `${appraisal.kind || 'Annual'} appraisal`} · ${niceDate(appraisal.periodFrom)} – ${niceDate(appraisal.periodTo)} · ${VENUE_NAME}`}
        actions={<PdfButton appraisalId={appraisal.id} />}
      />

      <div className="mb-5 rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span>
            <span className="text-muted-foreground">Reviewer</span>{' '}
            <strong className="font-semibold">{reviewerName || 'Not set'}</strong>
          </span>
          {person.role && (
            <span>
              <span className="text-muted-foreground">Role</span> <strong className="font-semibold">{person.role}</strong>
            </span>
          )}
          {person.hireDate && (
            <span>
              <span className="text-muted-foreground">Hired</span>{' '}
              <strong className="font-semibold">{niceDate(person.hireDate)}</strong>
            </span>
          )}
          {appraisal.acknowledgeNote.startsWith('Disagrees') && <Pill tone="bad">Disagreed</Pill>}
        </div>
        <ReviewSteps status={appraisal.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-4">
          {isCheckIn ? (
            <FormSection
              number={1}
              title="Check-in"
              status={`${data.answers.filter(a => a.supervisorRating || a.supervisorComment.trim()).length} of ${data.prompts.length} answered by you`}
            >
              <p className="text-xs text-muted-foreground">
                The employee&apos;s answer sits beside yours. A highlighted gap of 2 or more points is worth talking through.
              </p>
              <CheckInForm
                mode="supervisor"
                editable
                prompts={data.prompts}
                answers={data.answers}
                onSave={patch => checkIn.mutate(patch)}
              />
            </FormSection>
          ) : (
            <>
              <FormSection
                number={1}
                title="Performance ratings"
                status={`${data.summary.rated} of ${data.summary.of} answered`}
                done={data.summary.of > 0 && data.summary.rated === data.summary.of}
              >
                <CriteriaSection
                  criteria={data.criteria}
                  ratings={data.ratings}
                  onRate={(criterionId, level, comment, ratingId) =>
                    rate.mutate({ criterionId, level, comment, id: ratingId })
                  }
                />
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-accent/60 p-4">
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Overall job performance
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <Pill tone={bandTone}>{data.overall.band || 'Not rated yet'}</Pill>
                      {data.overall.complete && (
                        <span className="text-2xl font-semibold tabular-nums">{data.overall.average.toFixed(1)}</span>
                      )}
                    </div>
                  </div>
                  <p className="basis-full text-xs text-muted-foreground">
                    {data.overall.complete
                      ? `Worked out from ${data.overall.rated} answers.`
                      : `Appears once all answers are in (${data.overall.rated} of ${data.overall.of}).`}{' '}
                    Excellent 4.5+ · Good 3.5+ · Adequate 2.5+ · Unsatisfactory below.
                  </p>
                </div>
                {needsSecond && (
                  <div>
                    <Label htmlFor="second">Second reviewer (required)</Label>
                    <Select value={second} onValueChange={setSecond}>
                      <SelectTrigger id="second" aria-label="Pick a manager">
                        <SelectValue placeholder="Pick a manager" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not set</SelectItem>
                        {data.managers
                          .filter(m => m.id !== appraisal.reviewerId)
                          .map(m => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-xs text-muted-foreground">
                      An Excellent or an Unsatisfactory is not one manager&apos;s call.
                    </p>
                  </div>
                )}
              </FormSection>

              <FormSection number={2} title="Summary" status={`${summaryDone} of 3 written`} done={summaryDone === 3}>
                <div>
                  <Label htmlFor="strengths">What are the employee&rsquo;s outstanding and strongest points?</Label>
                  <Textarea
                    id="strengths"
                    rows={3}
                    value={strengths}
                    onChange={e => setStrengths(e.target.value)}
                    placeholder="What they do well, with an example"
                  />
                </div>
                <div>
                  <Label htmlFor="development">
                    What are the employee&rsquo;s most serious shortcomings and weaknesses and what is being done to improve
                    them?
                  </Label>
                  <Textarea
                    id="development"
                    rows={3}
                    value={development}
                    onChange={e => setDevelopment(e.target.value)}
                    placeholder="What needs to change, and the plan"
                  />
                </div>
                <div>
                  <Label htmlFor="accomplishments">
                    List specific accomplishments and progress since last review (or date of employment, if new employee):
                  </Label>
                  <Textarea
                    id="accomplishments"
                    rows={3}
                    value={accomplishments}
                    onChange={e => setAccomplishments(e.target.value)}
                    placeholder="What they actually delivered"
                  />
                </div>
              </FormSection>

              <FormSection
                number={3}
                title="Objectives for the next 12 months"
                status={`${data.goals.length} agreed`}
                done={data.goals.length > 0}
              >
                <p className="text-xs text-muted-foreground">To be completed by supervisor and employee jointly.</p>

                {appraisal.proposedGoals && (
                  <div className="rounded-lg border border-dashed border-border p-2">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">Proposed by {person.name}</div>
                    <p className="whitespace-pre-wrap text-sm">{appraisal.proposedGoals}</p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() =>
                        setGoalTitle(
                          appraisal.proposedGoals
                            .split(String.fromCharCode(10))[0]
                            .replace(/^[-\s]+/, '')
                            .trim(),
                        )
                      }
                    >
                      Use the first line as an objective
                    </Button>
                  </div>
                )}

                {data.goals.length ? (
                  <ul className="space-y-2 text-sm">
                    {data.goals.map(g => (
                      <li key={g.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className={g.status === 'Dropped' ? 'text-muted-foreground line-through' : ''}>{g.title}</span>
                        <span className="flex items-center gap-2 text-xs text-muted-foreground">
                          {g.dueDate ? `due ${niceDate(g.dueDate)}` : 'no date'}
                          <Pill tone={g.status === 'Done' ? 'good' : g.status === 'Dropped' ? 'muted' : 'warn'}>
                            {g.status}
                          </Pill>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              markGoal.mutate({
                                goalId: g.id,
                                title: g.title,
                                dueDate: g.dueDate,
                                status: g.status === 'Done' ? 'Open' : 'Done',
                              })
                            }
                          >
                            {g.status === 'Done' ? 'Reopen' : 'Mark done'}
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No agreed objectives yet.</p>
                )}

                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[10rem] flex-1">
                    <Label htmlFor="goal">New objective</Label>
                    <Input
                      id="goal"
                      value={goalTitle}
                      onChange={e => setGoalTitle(e.target.value)}
                      placeholder="e.g. sign off on bar alone"
                    />
                  </div>
                  <div>
                    <Label htmlFor="goaldue">Due</Label>
                    <Input id="goaldue" type="date" value={goalDue} onChange={e => setGoalDue(e.target.value)} />
                  </div>
                  <Button
                    size="sm"
                    onClick={() => addGoal.mutate()}
                    disabled={addGoal.isPending || goalTitle.trim().length < 2}
                  >
                    Add
                  </Button>
                </div>

                <div>
                  <Label htmlFor="goals">Last cycle&apos;s objectives</Label>
                  <Select value={goalMark || 'none'} onValueChange={v => setGoalMark(v === 'none' ? '' : v)}>
                    <SelectTrigger id="goals" aria-label="Not decided">
                      <SelectValue placeholder="Not decided" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not decided</SelectItem>
                      {GOAL_MARKS.map(m => (
                        <SelectItem key={m} value={m}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </FormSection>
            </>
          )}

          <FormSection number={isCheckIn ? 2 : 4} title="Sign-off" done={appraisal.status === 'Acknowledged'}>
            <div className="grid gap-3 sm:grid-cols-2">
              <SignOff role="Supervisor" name={reviewerName} date={niceDate(appraisal.discussedOn)} />
              <SignOff
                role="Employee"
                name={person.name}
                date={appraisal.status === 'Acknowledged' ? niceDate(appraisal.acknowledgedOn) : ''}
                note={appraisal.acknowledgeNote || undefined}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              The supervisor signs by pressing <em>Mark as discussed</em> after the conversation. The employee then signs in
              My Shifts.
            </p>
          </FormSection>
        </div>

        <aside className="space-y-4">
          <section className="rounded-xl border border-border bg-card p-3">
            <h2 className="mb-2 text-sm font-semibold">Evidence for this period</h2>
            <div className="grid grid-cols-2 gap-2">
              <Measure
                label="Worked days"
                value={String(evidence.workedDays)}
                hint={`of ${evidence.rosteredDays} rostered`}
              />
              <Measure label="Hours on site" value={`${evidence.hours}h`} hint="including paid breaks" />
              <Measure
                label="Sick"
                value={`${evidence.sickDays}d`}
                hint={`${evidence.sickSpells} spell${evidence.sickSpells === 1 ? '' : 's'}`}
                tone={evidence.sickDays > 0 ? 'warn' : undefined}
              />
              <Measure
                label="Stations"
                value={evidence.stationsTotal ? `${evidence.stationsSignedOff}/${evidence.stationsTotal}` : 'None'}
                hint={evidence.stationsTotal ? 'signed off' : 'nothing signed off yet'}
                tone={evidence.stationsTotal && evidence.stationsSignedOff === evidence.stationsTotal ? 'good' : undefined}
              />
              <Measure
                label="Late / no-show"
                value={`${evidence.lateArrivals} / ${evidence.noShows}`}
                hint={evidence.lateMinutes ? `${evidence.lateMinutes} min late in total` : 'nothing recorded'}
                tone={evidence.lateArrivals + evidence.noShows > 0 ? 'warn' : undefined}
              />
              <Measure
                label="Guest moments"
                value={`${evidence.praise + evidence.extraMile} / ${evidence.complaints}`}
                hint="praise / complaints"
                tone={evidence.complaints > evidence.praise ? 'warn' : undefined}
              />
              <Measure
                label="Covered for others"
                value={String(evidence.swapsGiven)}
                hint="shifts picked up"
                tone={evidence.swapsGiven ? 'good' : undefined}
              />
              <Measure label="Swaps given away" value={String(evidence.swapsTaken)} hint="requests raised" />
              <Measure
                label="Certificate"
                value={evidence.certExpiryDate || 'Not recorded'}
                hint={
                  evidence.certDaysLeft === null
                    ? 'no expiry on file'
                    : evidence.certDaysLeft < 0
                      ? `${Math.abs(evidence.certDaysLeft)} days expired`
                      : `${evidence.certDaysLeft} days left`
                }
                tone={certTone}
              />
              <Measure
                label="Last cycle goals"
                value={evidence.goalsTotal ? `${evidence.goalsMet}/${evidence.goalsTotal}` : 'None'}
                hint={evidence.goalsTotal ? 'met' : 'no goals were set'}
              />
            </div>

            {evidence.protectedKind && (
              <p className="mt-3 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                Context: {evidence.protectedKind.toLowerCase()} leave of {evidence.protectedDays} day
                {evidence.protectedDays === 1 ? '' : 's'} in this period. An entitlement, not absence to be held against
                them.
              </p>
            )}
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">Self review</h2>
            <div className="rounded-xl border border-border bg-card p-3 text-sm">
              {appraisal.selfReview ? (
                <>
                  <p className="whitespace-pre-wrap">{appraisal.selfReview}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Submitted {niceDate(appraisal.selfSubmitted) || 'without a date'}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">Not written yet.</p>
              )}
            </div>
          </section>

          <FormSection title="Stations" status={`${data.stations.length} signed off`} defaultOpen={false}>
            <div className="rounded-lg border border-border bg-card p-3 text-sm">
              {data.stations.length ? (
                <ul className="mb-3 space-y-1.5">
                  {data.stations.map(s => (
                    <li key={s.id} className="flex items-center justify-between gap-2">
                      <span>{s.station}</span>
                      <span className="text-xs text-muted-foreground">
                        {s.level} · {niceDate(s.assessedOn) || 'no date'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-3 text-muted-foreground">Nothing signed off yet.</p>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[12rem] flex-1">
                  <Label>Station</Label>
                  <Select value={station} onValueChange={setStation}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATIONS.map(s => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Level</Label>
                  <Select value={level} onValueChange={setLevel}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATION_LEVELS.map(l => (
                        <SelectItem key={l} value={l}>
                          {l}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button size="sm" onClick={() => addSignoff.mutate()} disabled={addSignoff.isPending}>
                  <Plus className="size-4" /> Sign off
                </Button>
              </div>
            </div>
          </FormSection>

          <FormSection title="Shift notes" status={`${data.shiftNotes.length} this period`} defaultOpen={false}>
            <div className="rounded-lg border border-border bg-card p-3 text-sm">
              {data.shiftNotes.length ? (
                <ul className="mb-3 space-y-1.5">
                  {data.shiftNotes.slice(0, 8).map(n => (
                    <li key={n.id} className="flex items-start justify-between gap-2">
                      <span>
                        {n.kind}
                        {n.minutes ? ` · ${n.minutes} min` : ''}
                        {n.note ? ` · ${n.note}` : ''}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{niceDate(n.date)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-3 text-muted-foreground">Nothing logged for this period.</p>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <Label>Kind</Label>
                  <Select value={noteKind} onValueChange={setNoteKind}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SHIFT_NOTE_KINDS.map(k => (
                        <SelectItem key={k} value={k}>
                          {k}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Date</Label>
                  <Input type="date" value={noteDate} onChange={e => setNoteDate(e.target.value)} className="w-40" />
                </div>
                {noteKind === 'Late arrival' && (
                  <div>
                    <Label>Minutes</Label>
                    <Input
                      value={noteMinutes}
                      onChange={e => setNoteMinutes(e.target.value)}
                      inputMode="numeric"
                      className="w-20"
                    />
                  </div>
                )}
                <div className="min-w-[10rem] flex-1">
                  <Label>Note</Label>
                  <Input value={noteText} onChange={e => setNoteText(e.target.value)} placeholder="one line, factual" />
                </div>
                <Button size="sm" onClick={() => addNote.mutate()} disabled={addNote.isPending}>
                  <Plus className="size-4" /> Log
                </Button>
              </div>
            </div>
          </FormSection>
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
          <span className="mr-auto hidden text-xs text-muted-foreground sm:block">
            {busy
              ? 'Saving…'
              : save.isSuccess
                ? 'All changes saved'
                : isCheckIn
                  ? 'Check-in answers save as you go'
                  : 'Ratings save as you go · press Save for the written parts'}
          </span>
          {!isCheckIn && (
            <Button className="flex-1 sm:flex-none" variant="outline" onClick={() => save.mutate(undefined)} disabled={busy}>
              {busy ? 'Saving…' : 'Save draft'}
            </Button>
          )}
          <Button
            className="flex-1 sm:flex-none"
            onClick={() => save.mutate('Discussed')}
            disabled={busy || appraisal.status === 'Acknowledged'}
          >
            Mark as discussed
          </Button>
        </div>
      </div>
    </div>
  );
}
