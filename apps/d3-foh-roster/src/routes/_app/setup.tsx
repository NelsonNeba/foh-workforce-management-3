import { createFileRoute } from '@tanstack/react-router';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CheckCircle2, Trash2, XCircle } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@project/components/ui/tabs';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Switch } from '@project/components/ui/switch';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { cn } from '@project/components/lib/utils';
import { RouteError, PageHeader, PageSkeleton } from '../../components/bits';
import { CodesTab, StaffTab } from '../../components/setup-parts';
import { monthQuery, useMonthRota, useRosterMutation } from '../../lib/queries';
import { addDays, monthDays, todayIso, unclassifiedRuns, type Rota } from '../../lib/rota';
import { failingRuns } from '../../lib/automation-log';
import { automationHealthQuery } from '../../lib/queries';
import { addAdmin, listAdmins, removeAdmin, saveSettings } from '../../lib/roster.functions';
import { LIEU_TYPES } from '../../lib/types';

export const Route = createFileRoute('/_app/setup')({
  validateSearch: (s: Record<string, unknown>): { person?: string } =>
    typeof s.person === 'string' ? { person: s.person } : {},
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.query(monthQuery(todayIso().slice(0, 7))),
      context.queryClient.query(automationHealthQuery),
      context.queryClient.query(adminsQuery),
    ]),
  head: () => ({ meta: [{ title: 'Setup · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: SetupPage,
});

function SetupPage() {
  const { person } = Route.useSearch();
  const ym = todayIso().slice(0, 7);
  const { rota } = useMonthRota(ym);
  return (
    <div>
      <PageHeader title="Setup" subtitle="Staff, shift codes, rules, coverage targets and data health." />
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Tabs defaultValue="staff" className="min-w-0">
          <TabsList className="mb-4 h-11 max-w-full justify-start overflow-x-auto rounded-lg border border-border bg-card p-1">
            <TabsTrigger
              value="staff"
              className="min-h-11 shrink-0 rounded-full px-3 text-xs font-normal sm:min-h-9 sm:px-4 sm:text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Staff
            </TabsTrigger>
            <TabsTrigger
              value="codes"
              className="min-h-11 shrink-0 rounded-full px-3 text-xs font-normal sm:min-h-9 sm:px-4 sm:text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Shift codes
            </TabsTrigger>
            <TabsTrigger
              value="rules"
              className="min-h-11 shrink-0 rounded-full px-3 text-xs font-normal sm:min-h-9 sm:px-4 sm:text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Rules & targets
            </TabsTrigger>
            <TabsTrigger
              value="access"
              className="min-h-11 shrink-0 rounded-full px-3 text-xs font-normal sm:min-h-9 sm:px-4 sm:text-sm data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Manager access
            </TabsTrigger>
          </TabsList>
          <TabsContent value="staff" className="mt-0">
            <StaffTab key={person} rota={rota} person={person} />
          </TabsContent>
          <TabsContent value="codes" className="mt-0">
            <CodesTab rota={rota} />
          </TabsContent>
          <TabsContent value="rules" className="mt-0">
            <RulesTab rota={rota} />
          </TabsContent>
          <TabsContent value="access" className="mt-0">
            <AccessTab />
          </TabsContent>
        </Tabs>
        <Checklist rota={rota} days={monthDays(ym)} />
      </div>
    </div>
  );
}

const RULES: [string, string][] = [
  ['minRestHours', 'Minimum rest between shifts (hours)'],
  ['maxConsecutiveDays', 'Maximum consecutive working days'],
  ['minManagersPerDay', 'Minimum managers on duty per day'],
  ['phLieuRate', 'PH lieu days earned per PH worked'],
  ['phLieuAlert', 'Flag lieu balance above (days)'],
];
const COVER = ['Floor', 'Coffee', 'Bar', 'Total'];

function RulesTab({ rota }: { rota: Rota }) {
  const st = rota.settings;
  const [v, setV] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {};
    for (const [k] of RULES) o[k] = String(st[k as keyof typeof st]);
    o.utcOffset = String(st.utcOffset);
    o.swapPostingEnabled = st.swapPostingEnabled ? '1' : '0';
    for (const c of COVER)
      for (const p of ['weekday', 'weekend'] as const) o[`cover.${c}.${p}`] = String(st.cover[c]?.[p] ?? 0);
    return o;
  });
  // The UTC offset is the one value that may legitimately be negative.
  const invalid = Object.entries(v).some(
    ([k, x]) => x === '' || !Number.isFinite(Number(x)) || (k !== 'utcOffset' && Number(x) < 0),
  );
  const save = useRosterMutation(
    () => saveSettings({ data: { values: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)])) } }),
    'Rules saved',
  );
  const field = (k: string, accessibleName = k) => (
    <Input
      type="number"
      step="0.5"
      id={`rule-${k}`}
      value={v[k]}
      aria-label={accessibleName}
      onChange={e => setV({ ...v, [k]: e.target.value })}
      className="h-9 w-24 rounded-full text-center font-mono"
    />
  );
  return (
    <div className="space-y-6 rounded-lg border border-border bg-card p-4 sm:p-6">
      <div className="grid gap-3 sm:grid-cols-2">
        {RULES.map(([k, label]) => (
          <div key={k} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3.5">
            <Label htmlFor={`rule-${k}`} className="min-w-0 flex-1 text-sm font-normal">{label}</Label>
            {field(k, label)}
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3.5 sm:col-span-2">
          <div>
            <Label htmlFor="rule-utcOffset" className="text-sm font-normal">Venue UTC offset (hours, Dubai = 4)</Label>
            <p className="text-xs text-muted-foreground">
              Decides when "today" turns over - for the server and for every browser.
            </p>
          </div>
          <Input
            type="number"
            step="0.5"
            min={-12}
            max={14}
            id="rule-utcOffset"
            value={v.utcOffset}
            onChange={e => setV({ ...v, utcOffset: e.target.value })}
            className="h-9 w-24 rounded-full text-center font-mono"
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3.5 sm:col-span-2">
          <div>
            <Label className="text-sm font-normal">Staff may post shifts to the Open Shift board</Label>
            <p className="text-xs text-muted-foreground">
              Off: "Post as Open Shift" is disabled and the server refuses new board posts. Direct 1-to-1 swaps stay
              available, and offers already on the board can still be claimed.
            </p>
          </div>
          <Switch
            checked={v.swapPostingEnabled === '1'}
            onCheckedChange={c => setV({ ...v, swapPostingEnabled: c ? '1' : '0' })}
            aria-label="Allow staff to post shifts to the Open Shift board"
          />
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-sm font-semibold">Minimum daily cover</h3>
        <div className="-mx-1 overflow-x-auto px-1">
        <table className="min-w-[20rem] text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="pr-6 text-left font-semibold">Department</th>
              <th className="px-2 font-semibold">Weekday</th>
              <th className="px-2 font-semibold">Sat–Sun</th>
            </tr>
          </thead>
          <tbody>
            {COVER.map(c => (
              <tr key={c}>
                <td className="py-1.5 pr-6 font-semibold">{c === 'Total' ? 'Total (all departments)' : c}</td>
                <td className="px-2">{field(`cover.${c}.weekday`, `${c} weekday minimum cover`)}</td>
                <td className="px-2">{field(`cover.${c}.weekend`, `${c} weekend minimum cover`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
      {invalid && <p className="text-xs text-destructive">Every value must be a number of 0 or more.</p>}
      <Button
        className="h-9 rounded-full px-6 text-sm font-normal"
        disabled={invalid || save.isPending}
        title={invalid ? 'Every value must be a number of 0 or more' : undefined}
        onClick={() => save.mutate(undefined)}
      >
        {save.isPending ? 'Saving…' : 'Save rules'}
      </Button>
    </div>
  );
}

const adminsQuery = queryOptions({ queryKey: ['admins'], queryFn: () => listAdmins() });

function AccessTab() {
  const qc = useQueryClient();
  const { data: admins } = useSuspenseQuery(adminsQuery);
  const isLoading = false;
  const [email, setEmail] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['admins'] });
  const add = useMutation({
    mutationFn: () => addAdmin({ data: { email, name: '' } }),
    onSuccess: async () => {
      await refresh();
      setEmail('');
      toast.success('Manager access granted');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeAdmin({ data: { id } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const valid = /^\S+@\S+\.\S+$/.test(email);
  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <p className="mb-4 text-sm text-muted-foreground">
        People listed here see the manager admin modules. Everyone else who signs in only sees their own shifts (matched by
        the login email on their staff profile).
      </p>
      <div className="mb-5 flex flex-wrap gap-2.5">
        <Input
          placeholder="manager@example.com"
          value={email}
          onChange={e => setEmail(e.target.value)}
          className="h-9 max-w-xs rounded-full px-4"
        />
        <Button
          className="h-9 rounded-full px-5 text-sm font-normal"
          disabled={!valid || add.isPending}
          title={!valid ? 'Enter a full email address' : undefined}
          onClick={() => add.mutate()}
        >
          Grant access
        </Button>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {admins.map(a => (
            <li key={a.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
              {a.email}
              <Button
                aria-label={`Remove manager access for ${a.email}`}
                size="icon"
                variant="ghost"
                className="h-9 w-9 rounded-full"
                onClick={() => remove.mutate(a.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Checklist({ rota, days }: { rota: Rota; days: string[] }) {
  const { data } = rota;
  // Fetched separately from the roster: the log is not part of the roster payload.
  const { data: health } = useSuspenseQuery(automationHealthQuery);
  const ids = new Set(data.staff.map(s => s.id));
  const codes = new Set(data.codes.map(c => c.code));
  const monthEntries = data.entries.filter(e => e.date >= days[0] && e.date <= days[days.length - 1]);
  const names = data.staff.map(s => s.name.trim().toLowerCase());
  const checks: [string, number][] = [
    [
      'Staff in Setup but missing from the Schedule',
      rota.staff.filter(s => !monthEntries.some(e => e.staffId === s.id && e.code)).length,
    ],
    [
      'Schedule rows for people not in Setup',
      new Set(monthEntries.filter(e => !ids.has(e.staffId)).map(e => e.staffId)).size,
    ],
    [
      'Shift codes in the rota not in SHIFT CODES',
      new Set(monthEntries.filter(e => e.code && !codes.has(e.code)).map(e => e.code)).size,
    ],
    ['Duplicate staff names', names.length - new Set(names).size],
    ['Staff without a department', data.staff.filter(s => !s.department).length],
    [
      'PH log rows with unknown name, bad date or amount',
      data.lieu.filter(l => !ids.has(l.staffId) || !l.date || !Number.isFinite(l.amount) || l.amount === 0).length,
    ],
    ['Staff who took more PH lieu than they hold', rota.staff.filter(s => rota.lieu(s.id).balance < 0).length],
    ['Departments without a filter group', data.staff.filter(s => s.department && !s.filterGroup).length],
    [
      'Log rows with an unrecognised Type',
      data.lieu.filter(l => !(LIEU_TYPES as readonly string[]).includes(l.type)).length,
    ],
    ['Sick days on the Schedule not yet classified', unclassifiedRuns(rota, days).length],
    ['Automations whose last run failed to send', failingRuns(health).length],
    ['Staff with no email (alerts do not reach them)', rota.staff.filter(x => x.active && !x.email.trim()).length],
    [
      'Certificates expired or expiring within 30 days',
      rota.staff.filter(x => x.certExpiryDate && x.certExpiryDate <= addDays(days[days.length - 1], 30)).length,
    ],
  ];
  const ok = checks.filter(c => c[1] === 0).length;
  return (
    <aside className="h-fit rounded-lg border border-border bg-card">
      <div className="border-b border-border px-5 py-3.5">
        <div className="text-sm font-semibold">Data integrity checklist</div>
        <div className={cn('text-xs', ok === checks.length ? 'text-success' : 'text-destructive')}>
          {ok} / {checks.length} OK · this month
        </div>
      </div>
      <ul className="divide-y divide-border">
        {checks.map(([label, n]) => (
          <li key={label} className="flex items-start gap-2.5 px-5 py-2.5 text-xs">
            {n === 0 ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            )}
            <span className="flex-1">{label}</span>
            <span className={cn('font-mono font-semibold tabular-nums', n ? 'text-destructive' : 'text-muted-foreground')}>
              {n}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  );
}
