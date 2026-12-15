import { Textarea } from '@project/components/ui/textarea';
import { cn } from '@project/components/lib/utils';
import { AlertTriangle } from 'lucide-react';
import { CHECK_IN_SCALE, groupPrompts, type AnswerRow, type PromptRow } from '../lib/check-in';
import { withVenue } from '../lib/venue';

type Patch = {
  promptId: string;
  employeeRating?: number;
  supervisorRating?: number;
  employeeComment?: string;
  supervisorComment?: string;
};

const ASCENDING = [...CHECK_IN_SCALE].sort((a, b) => a.value - b.value);

/** Five tappable scores, each with its label, instead of a dropdown: quicker, and easy on a phone. */
function Rating({
  value,
  onChange,
  disabled,
  readOnly,
}: {
  value: number | null;
  onChange?: (n: number) => void;
  disabled?: boolean;
  readOnly?: boolean;
}) {
  return (
    <div className="grid grid-cols-5 gap-1" role="radiogroup">
      {ASCENDING.map(s => {
        const on = value === s.value;
        return (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled || readOnly}
            onClick={() => onChange?.(s.value)}
            className={cn(
              'flex min-h-[3.25rem] flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center transition-colors active:scale-100',
              on
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background hover:border-primary/50',
              (disabled || readOnly) && !on && 'opacity-50',
              readOnly && 'cursor-default',
            )}
          >
            <span className="text-base font-semibold tabular-nums leading-none">{s.value}</span>
            <span
              className={cn('mt-1 text-[10px] leading-tight', on ? 'text-primary-foreground/90' : 'text-muted-foreground')}
            >
              {s.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const SECTION_TITLE: Record<string, string> = {
  'Category rating': 'Performance ratings (1–5)',
  Statement: 'How true is this? (1–5)',
  Question: 'In your own words',
};

/**
 * The 30/60/90 check-in, in the template's three parts. Employee mode writes their column; supervisor mode writes
 * theirs and sees the employee's beside it - the gap between the two ratings is what the conversation is for.
 */
export function CheckInForm({
  mode,
  editable,
  prompts,
  answers,
  onSave,
}: {
  mode: 'employee' | 'supervisor';
  editable: boolean;
  prompts: PromptRow[];
  answers: AnswerRow[];
  onSave: (patch: Patch) => void;
}) {
  const byPrompt = new Map(answers.map(a => [a.promptId, a]));
  const meLabel = mode === 'employee' ? 'You' : 'Supervisor (you)';
  const themLabel = mode === 'employee' ? 'Supervisor' : 'Employee';
  return (
    <div className="space-y-6">
      {groupPrompts(prompts).map(group => (
        <section key={group.section}>
          <h3 className="mb-2 text-sm font-semibold">{SECTION_TITLE[group.section] ?? group.section}</h3>
          <div className="space-y-2">
            {group.items.map(prompt => {
              const answer = byPrompt.get(prompt.id);
              const mine = mode === 'employee' ? (answer?.employeeRating ?? null) : (answer?.supervisorRating ?? null);
              const theirs = mode === 'employee' ? (answer?.supervisorRating ?? null) : (answer?.employeeRating ?? null);
              const myComment = mode === 'employee' ? (answer?.employeeComment ?? '') : (answer?.supervisorComment ?? '');
              const theirComment = mode === 'employee' ? (answer?.supervisorComment ?? '') : (answer?.employeeComment ?? '');
              const gap = mine && theirs ? Math.abs(mine - theirs) : 0;

              return (
                <div
                  key={prompt.id}
                  className={cn(
                    'rounded-xl border bg-card p-3 sm:p-4',
                    gap >= 2 ? 'border-warning-border' : 'border-border',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">{withVenue(prompt.prompt)}</div>
                      {prompt.definition && <p className="mt-0.5 text-xs text-muted-foreground">{prompt.definition}</p>}
                    </div>
                    {gap >= 2 && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-semibold text-warning">
                        <AlertTriangle className="size-3" /> {gap}-point gap
                      </span>
                    )}
                  </div>

                  {group.section === 'Question' ? (
                    <div className="mt-3 grid gap-2 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-xs font-semibold text-muted-foreground">{themLabel}</div>
                        <p className="min-h-[3.5rem] whitespace-pre-wrap rounded-lg border border-dashed border-border bg-background p-2 text-sm">
                          {theirComment || <span className="text-muted-foreground">No answer yet</span>}
                        </p>
                      </div>
                      <div>
                        <div className="mb-1 text-xs font-semibold text-muted-foreground">{meLabel}</div>
                        <Textarea
                          rows={2}
                          defaultValue={myComment}
                          disabled={!editable}
                          placeholder={mode === 'employee' ? 'Your answer' : 'Your note on this'}
                          onBlur={e => {
                            const next = e.target.value.trim();
                            if (next === myComment) return;
                            onSave(
                              mode === 'employee'
                                ? { promptId: prompt.id, employeeComment: next }
                                : { promptId: prompt.id, supervisorComment: next },
                            );
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-xs font-semibold text-muted-foreground">{themLabel}</div>
                        {theirs ? (
                          <Rating value={theirs} readOnly />
                        ) : (
                          <p className="text-xs text-muted-foreground">Not rated yet</p>
                        )}
                      </div>
                      <div>
                        <div className="mb-1 text-xs font-semibold text-muted-foreground">{meLabel}</div>
                        <Rating
                          value={mine}
                          disabled={!editable}
                          onChange={n =>
                            onSave(
                              mode === 'employee'
                                ? { promptId: prompt.id, employeeRating: n }
                                : { promptId: prompt.id, supervisorRating: n },
                            )
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
