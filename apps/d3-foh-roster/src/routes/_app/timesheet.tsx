import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { cn } from '@project/components/lib/utils';
import { RouteError, PageHeader, PageSkeleton, ExportMenu, RouteMonthNav } from '../../components/bits';
import { exportBatchTimesheetsExcel, exportIndividualTimesheetExcel } from '../../lib/export-excel';
import { monthQuery, useMonthRota, visualLayoutQuery } from '../../lib/queries';
import { DOW, dow, monthDays, monthLabel, sortStaff, todayIso } from '../../lib/rota';
import { monthSummary, timesheetDay } from '../../lib/timesheet';
import { VENUE_NAME } from '../../lib/types';

export const Route = createFileRoute('/_app/timesheet')({
  validateSearch: z.object({ month: z.string().optional(), staff: z.string().optional() }),
  loaderDeps: ({ search }) => ({ ym: search.month ?? todayIso().slice(0, 7) }),
  loader: ({ context, deps }) => context.queryClient.query(monthQuery(deps.ym)),
  head: () => ({ meta: [{ title: 'Timesheet · D3 FOH' }] }),
  pendingComponent: PageSkeleton,
  errorComponent: RouteError,
  component: TimesheetPage,
});

function TimesheetPage() {
  const search = Route.useSearch();
  const ym = search.month ?? todayIso().slice(0, 7);
  const navigate = useNavigate();
  const { rota } = useMonthRota(ym);
  const { data: visualLayout } = useQuery(visualLayoutQuery('timesheet'));
  const visualBlocks = visualLayout?.blocks ?? ['employee', 'timesheet', 'totals'];
  const days = monthDays(ym);
  // Include leavers who worked this month: deactivating someone must not erase their timesheet.
  const staff = sortStaff(rota.allStaff.filter(st => st.active || days.some(d => rota.get(st.id, d))));
  const s = staff.find(x => x.id === search.staff) ?? staff[0];
  if (!s) return <p>No staff yet.</p>;
  // Every number in the footer comes from one place, shared with both exports.
  const sum = monthSummary(rota, s, days);

  return (
    <div className="flex flex-col">
      <style>{`@media print { @page { size: A4 portrait; margin: 8mm; } html, body { height: auto !important; overflow: visible !important; } }`}</style>
      <PageHeader
        data-foh-element="employee" style={{ order: visualBlocks.indexOf('employee') }}
        title="Timesheet"
        subtitle="One Life Kitchen and Café (d3)"
        nav={<RouteMonthNav ym={ym} />}
        actions={
          <>
            <Select value={s.id} onValueChange={v => navigate({ to: '.', search: { month: search.month, staff: v } })}>
              <SelectTrigger className="h-9 w-48 rounded-full text-xs font-normal">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {staff.map(x => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ExportMenu
              items={[
                {
                  label: `This staff member - ${s.name.split(' ')[0]} (.xlsx)`,
                  onSelect: () => exportIndividualTimesheetExcel(rota, s, ym),
                },
                {
                  label: `All staff - ${staff.length} timesheets (.xlsx)`,
                  onSelect: () => exportBatchTimesheetsExcel(rota, ym),
                },
              ]}
            />
          </>
        }
      />
      <div className="mx-auto max-w-3xl overflow-x-auto rounded-lg border border-border bg-card p-4 sm:p-8 print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:p-0 print:break-inside-avoid" data-foh-element="timesheet" style={{ order: visualBlocks.indexOf('timesheet') }}>
        <div className="mb-6 flex items-start justify-between border-b border-border pb-4 print:mb-2 print:pb-1.5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground print:text-[11px]">
              Employee Name:
            </div>
            <div className="text-[28px] font-semibold leading-tight tracking-[-0.02em] print:text-[18px]">{s.name}</div>
            <div className="text-sm text-muted-foreground print:text-[11px]">
              {s.role} · {s.department}
            </div>
          </div>
          <div className="text-right">
            {/* On screen the shell already shows the venue; on paper the shell is print:hidden, so this is the
                only copy - printed, never doubled up on screen. */}
            <div className="hidden text-xs font-semibold uppercase tracking-widest text-muted-foreground print:block print:text-[11px]">
              {VENUE_NAME}
            </div>
            <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground print:text-[11px]">
              Timesheet
            </div>
            <div className="text-lg font-semibold print:text-sm">{monthLabel(ym)}</div>
          </div>
        </div>
        <table className="w-full min-w-[520px] text-sm print:min-w-0 print:text-[10.5px] print:leading-[1.2]">
          <thead className="text-left text-xs text-muted-foreground print:text-[9.5px]">
            <tr className="border-b border-border">
              <th className="py-2 font-semibold print:py-0.5">Date</th>
              <th className="font-semibold print:py-0.5">Code</th>
              <th className="font-semibold print:py-0.5">Shift</th>
              <th className="text-right font-semibold print:py-0.5">Hours</th>
              <th className="text-right font-semibold print:py-0.5">Worked</th>
            </tr>
          </thead>
          <tbody>
            {!days.some(d => rota.get(s.id, d)) && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                  No shifts on the roster for {monthLabel(ym)} - nothing to invoice yet.
                </td>
              </tr>
            )}
            {days.map(d => {
              const r = timesheetDay(rota, s.id, d, rota.settings.phPaidHours);
              return (
                <tr
                  key={d}
                  className={cn(
                    'border-b border-dashed border-border print:break-inside-avoid',
                    r.ph && 'bg-warning-subtle dark:bg-warning/10',
                  )}
                >
                  <td className="py-1.5 font-mono text-xs tabular-nums print:py-[1px] print:text-[11px]">
                    {DOW[dow(d)]} {Number(d.slice(8, 10))}
                  </td>
                  <td className="font-mono text-xs print:py-[1px] print:text-[11px]">{r.code || '—'}</td>
                  <td className="text-xs print:py-[1px] print:text-[11px]">{r.label}</td>
                  <td className="text-right font-mono tabular-nums print:py-[1px]">{r.hours === null ? '' : r.hours}</td>
                  <td className="text-right font-mono font-semibold tabular-nums print:py-[1px]">{r.worked}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot data-foh-element="totals" className="font-semibold print:text-[10.5px]">
            <tr>
              <td colSpan={3} className="pt-3 print:pt-1">
                Totals
              </td>
              <td className="pt-3 text-right font-mono tabular-nums print:pt-1">{sum.workedHours}</td>
              <td className="pt-3 text-right font-mono tabular-nums print:pt-1">{sum.worked}</td>
            </tr>
            <tr className="text-sm font-normal text-muted-foreground print:text-[11px]">
              <td colSpan={4} className="print:py-0.5">
                Public holidays - {sum.ph.phNotWorked} paid, not worked · {sum.ph.phWorked} worked
              </td>
              <td className="text-right font-mono tabular-nums print:py-0.5">{sum.ph.phIdleHours}</td>
            </tr>
            <tr className="text-sm font-normal text-muted-foreground print:text-[11px]">
              <td colSpan={4} className="print:py-0.5">
                PH lieu taken - {sum.ph.lieuDays} day(s), paid
              </td>
              <td className="text-right font-mono tabular-nums print:py-0.5">{sum.ph.lieuHours}</td>
            </tr>
            <tr className="text-sm print:text-[11px]">
              <td colSpan={4} className="font-semibold print:py-0.5">
                Total hours (on site + paid days off)
              </td>
              <td className="text-right font-mono font-semibold tabular-nums print:py-0.5">{sum.paidHours}</td>
            </tr>
            <tr className="text-sm font-normal text-muted-foreground print:text-[11px]">
              <td colSpan={4} className="print:py-0.5">
                Monthly cap ({s.weeklyCapDays} days/week, public holidays excluded)
              </td>
              <td className="text-right font-mono tabular-nums print:py-0.5">{sum.cap}</td>
            </tr>
            <tr className={cn('text-sm print:text-[11px]', sum.worked > sum.cap ? 'text-destructive' : 'text-success')}>
              <td colSpan={4} className="print:py-0.5">
                Difference vs cap
              </td>
              <td className="text-right font-mono tabular-nums print:py-0.5">
                {sum.worked - sum.cap > 0 ? '+' : ''}
                {sum.worked - sum.cap}
              </td>
            </tr>
            <tr className="text-sm font-normal text-muted-foreground print:text-[11px]">
              <td colSpan={4} className="print:py-0.5">
                Leave taken - {sum.leave.annual} annual · {sum.leave.sick} sick · {sum.leave.absence} absence ·{' '}
                {sum.leave.unauthorised} unauthorised
              </td>
              <td className="text-right font-mono tabular-nums print:py-0.5">
                {sum.leave.annual + sum.leave.sick + sum.leave.absence + sum.leave.unauthorised}
              </td>
            </tr>
            <tr className="text-sm font-normal text-muted-foreground print:text-[11px]">
              <td colSpan={4} className="print:py-0.5">
                PH lieu earned this month
              </td>
              <td className="text-right font-mono tabular-nums print:py-0.5">{sum.ph.lieuEarned}</td>
            </tr>
          </tfoot>
        </table>
        <div className="mt-12 grid grid-cols-2 gap-12 text-xs text-muted-foreground print:mt-4 print:gap-8 print:text-[11px]">
          <div className="border-t border-border pt-2 print:pt-1">Employee signature</div>
          <div className="border-t border-border pt-2 print:pt-1">Manager signature</div>
        </div>
      </div>
    </div>
  );
}
