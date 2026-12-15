import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { ListChecks, Pencil, Plus, Search, Trash2, UserPlus } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Checkbox } from '@project/components/ui/checkbox';
import { Input } from '@project/components/ui/input';
import { Badge } from '@project/components/ui/badge';
import { Progress } from '@project/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { cn } from '@project/components/lib/utils';
import { ConfirmButton, PageHeader, PageSkeleton, RouteError } from '../../components/bits';
import { ItemDialog, type ItemDraft } from '../../components/onboarding-item-dialog';
import { addDefaultOnboarding, getOnboarding, removeOnboardingItem, toggleOnboardingStep } from '../../lib/onboarding.functions';
import { visualLayoutQuery } from '../../lib/queries';

const onboardingQuery = queryOptions({ queryKey: ['onboarding'], queryFn: () => getOnboarding() });
type Data = Awaited<ReturnType<typeof getOnboarding>>;
type Person = Data['staff'][number];
type Item = Data['items'][number];

export const Route = createFileRoute('/_app/onboarding')({
  validateSearch: z.object({ staff: z.string().optional() }),
  loader: ({ context }) => context.queryClient.query(onboardingQuery),
  head: () => ({ meta: [{ title: 'Onboarding · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: OnboardingPage,
});

const NEW_DAYS = 90;
const today = () => new Date(new Date().toDateString());
const daysIn = (p: Person) => (p.hireDate ? differenceInCalendarDays(today(), parseISO(p.hireDate)) : null);

function OnboardingPage() {
  const { data } = useSuspenseQuery(onboardingQuery);
  const { data: visualLayout } = useQuery(visualLayoutQuery('onboarding'));
  const visualBlocks = visualLayout?.blocks ?? ['staff', 'checklist'];
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [scope, setScope] = useState<'new' | 'all'>('new');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<ItemDraft | null>(null);

  const done = useMemo(() => {
    const set = new Set<string>();
    data.progress.forEach(p => p.staffId && p.itemId && set.add(`${p.staffId}:${p.itemId}`));
    return set;
  }, [data.progress]);
  const countDone = (p: Person) => data.items.filter(i => done.has(`${p.id}:${i.id}`)).length;

  const people = data.staff
    .filter(p => scope === 'all' || (daysIn(p) !== null && daysIn(p)! >= -30 && daysIn(p)! <= NEW_DAYS) || (p.hireDate && countDone(p) < data.items.length && daysIn(p)! <= NEW_DAYS))
    .filter(p => p.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.hireDate ?? '').localeCompare(a.hireDate ?? ''));
  const selected = data.staff.find(p => p.id === search.staff) ?? people[0];

  return (
    <div>
      <PageHeader
        title="Onboarding"
        subtitle="Get new hires shift-ready: paperwork, kit, access and training in one checklist."
        actions={
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => setEditing({ title: '', section: 'Paperwork', dueDay: 0, details: '' })}>
            <Plus className="mr-1 h-4 w-4" /> Add step
          </Button>
        }
      />
      {data.items.length === 0 ? (
        <EmptyChecklist />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <aside className="space-y-3 rounded-lg border bg-card p-3" data-foh-element="staff" style={{ order: visualBlocks.indexOf('staff') }}>
            <Tabs value={scope} onValueChange={v => setScope(v as 'new' | 'all')}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="new">New hires</TabsTrigger>
                <TabsTrigger value="all">All staff</TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search staff" className="pl-9" />
            </div>
            {people.length === 0 && (
              <p className="px-1 py-6 text-center text-sm text-muted-foreground">
                {scope === 'new' ? `No one hired in the last ${NEW_DAYS} days. Set a hire date on a staff profile in Setup.` : 'No matching staff.'}
              </p>
            )}
            <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
              {people.map(p => (
                <PersonRow key={p.id} person={p} done={countDone(p)} total={data.items.length} active={p.id === selected?.id} onClick={() => navigate({ search: { staff: p.id } })} />
              ))}
            </ul>
          </aside>
          <div data-foh-element="checklist" style={{ order: visualBlocks.indexOf('checklist') }}>{selected ? (
            <Checklist person={selected} items={data.items} done={done} progress={data.progress} onEdit={i => setEditing(i)} />
          ) : (
            <div className="grid place-items-center rounded-lg border bg-card p-10 text-sm text-muted-foreground">Pick someone to see their checklist.</div>
          )}</div>
        </div>
      )}
      <ItemDialog draft={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function PersonRow({ person, done, total, active, onClick }: { person: Person; done: number; total: number; active: boolean; onClick: () => void }) {
  const d = daysIn(person);
  return (
    <li>
      <button type="button" onClick={onClick} className={cn('w-full rounded-lg px-3 py-2 text-left transition-colors', active ? 'bg-primary/10 text-primary' : 'hover:bg-muted')}>
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-semibold">{person.name}</span>
          <span className="shrink-0 text-xs opacity-80">{done}/{total}</span>
        </div>
        <div className="mt-0.5 truncate text-xs opacity-75">
          {[person.role || person.department, d === null ? 'No hire date' : d < 0 ? `Starts in ${-d}d` : `Day ${d + 1}`].filter(Boolean).join(' · ')}
        </div>
        <Progress value={total ? (done / total) * 100 : 0} className="mt-1.5 h-1.5" />
      </button>
    </li>
  );
}

function Checklist({ person, items, done, progress, onEdit }: { person: Person; items: Item[]; done: Set<string>; progress: Data['progress']; onEdit: (i: ItemDraft) => void }) {
  const total = items.length;
  const count = items.filter(i => done.has(`${person.id}:${i.id}`)).length;
  const sections = [...new Set(items.map(i => i.section))];
  return (
    <section className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-center gap-3 border-b p-4">
        <div className="grid h-10 w-10 place-items-center rounded-full bg-primary text-primary-foreground"><UserPlus className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{person.name}</h2>
          <p className="text-sm text-muted-foreground">{person.hireDate ? `Hired ${format(parseISO(person.hireDate), 'd MMM yyyy')}` : 'Add a hire date in Setup to see due dates'}</p>
        </div>
        <div className="w-full sm:w-48">
          <div className="mb-1 text-right text-sm font-semibold">{count === total ? 'All done' : `${count} of ${total} done`}</div>
          <Progress value={total ? (count / total) * 100 : 0} className="h-2" />
        </div>
      </header>
      <div className="divide-y">
        {sections.map(s => (
          <div key={s} className="p-4">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{s}</h3>
            <ul className="space-y-1">
              {items.filter(i => i.section === s).map(i => (
                <StepRow key={i.id} person={person} item={i} checked={done.has(`${person.id}:${i.id}`)} info={progress.find(p => p.staffId === person.id && p.itemId === i.id)} onEdit={() => onEdit(i)} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function StepRow({ person, item, checked, info, onEdit }: { person: Person; item: Item; checked: boolean; info?: Data['progress'][number]; onEdit: () => void }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (next: boolean) => toggleOnboardingStep({ data: { staffId: person.id, itemId: item.id, done: next } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['onboarding'] }),
    onError: e => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => removeOnboardingItem({ data: { id: item.id } }),
    onSuccess: () => { toast('Step removed from the checklist'); return qc.invalidateQueries({ queryKey: ['onboarding'] }); },
    onError: e => toast.error(e.message),
  });
  const shown = toggle.isPending ? toggle.variables : checked;
  const due = person.hireDate ? addDays(parseISO(person.hireDate), item.dueDay) : null;
  const overdue = !shown && due && due < today();
  return (
    <li className="group flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/60">
      <Checkbox id={`${person.id}-${item.id}`} checked={shown} onCheckedChange={v => toggle.mutate(v === true)} className="mt-0.5" />
      <label htmlFor={`${person.id}-${item.id}`} className="min-w-0 flex-1 cursor-pointer">
        <div className={cn('text-sm', shown && 'text-muted-foreground line-through')}>{item.title}</div>
        {item.details && <div className="text-xs text-muted-foreground">{item.details}</div>}
        {shown && info?.completedOn && <div className="text-xs text-muted-foreground">Done {format(parseISO(info.completedOn), 'd MMM')}{info.completedBy ? ` by ${info.completedBy}` : ''}</div>}
      </label>
      {due && !shown && <Badge variant={overdue ? 'destructive' : 'outline'} className="shrink-0">{overdue ? 'Overdue' : `Due ${format(due, 'd MMM')}`}</Badge>}
      <div className="flex shrink-0 gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
        <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-9 sm:w-9" onClick={onEdit} aria-label="Edit step"><Pencil className="h-3.5 w-3.5" /></Button>
        <ConfirmButton
          variant="ghost"
          className="h-11 w-11 rounded-full p-0 sm:h-9 sm:w-9"
          title="Remove this step?"
          description={`"${item.title}" will be removed from every person's checklist.`}
          confirmLabel="Remove step"
          onConfirm={() => remove.mutate()}
          disabled={remove.isPending}
          ariaLabel="Remove step"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </ConfirmButton>
      </div>
    </li>
  );
}

function EmptyChecklist() {
  const qc = useQueryClient();
  const seed = useMutation({
    mutationFn: () => addDefaultOnboarding(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['onboarding'] }),
    onError: e => toast.error(e.message),
  });
  return (
    <div className="grid place-items-center gap-3 rounded-lg border bg-card p-10 text-center">
      <ListChecks className="h-8 w-8 text-muted-foreground" />
      <h2 className="text-sm font-semibold">No onboarding checklist yet</h2>
      <p className="max-w-md text-sm text-muted-foreground">Start with our FOH starter list (contract, visa copies, uniform, POS login, allergen walkthrough and more), then tweak it to fit.</p>
      <Button className="rounded-full" onClick={() => seed.mutate()} disabled={seed.isPending}>{seed.isPending ? 'Adding…' : 'Use the starter checklist'}</Button>
    </div>
  );
}
