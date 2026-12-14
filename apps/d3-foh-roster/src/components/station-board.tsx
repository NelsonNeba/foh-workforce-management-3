import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@project/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@project/components/ui/popover';
import { STATIONS, parseSectionsToday } from '../lib/stations';
import { planFromPaste, sectionsMessage, withHolder, withoutHolder, type Holder } from '../lib/deployments';
import { getDeployments, saveDeployments } from '../lib/roster.functions';
import { shortDate, type Rota } from '../lib/rota';

type Row = Holder & { staffName?: string };

/**
 * Who holds each station today, plus a paste box for the message managers actually write.
 * A station with nobody on it says so out loud rather than disappearing: the empty row is the point.
 */
export function StationBoard({ rota, date }: { rota: Rota; date: string }) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['deployments', date], queryFn: () => getDeployments({ data: { date } }) });
  const rows = (query.data ?? []) as Row[];
  const onDuty = useMemo(
    () => rota.staff.filter(s => rota.works(s.id, date)).sort((a, b) => a.name.localeCompare(b.name)),
    [rota, date],
  );
  const nameOf = (staffId: string) => {
    const held = rows.find(r => r.staffId === staffId)?.staffName;
    return held || rota.staff.find(s => s.id === staffId)?.name || staffId;
  };
  const save = useMutation({
    mutationFn: (next: Row[]) =>
      saveDeployments({
        data: { date, rows: next.map(r => ({ station: r.station, staffId: r.staffId, note: r.note ?? '' })) },
      }),
    onSuccess: ({ saved }: { saved: number }) => {
      void client.invalidateQueries({ queryKey: ['deployments', date] });
      toast.success(saved === 1 ? '1 station holder saved' : saved + ' station holders saved');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const [pasteOpen, setPasteOpen] = useState(false);
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<ReturnType<typeof planFromPaste> | null>(null);

  // The message is generated from the board but stays editable: a manager can add a line before sending it.
  const dateLabel = shortDate(date);
  const generated = sectionsMessage(
    rows.map(r => ({ station: r.station, staffName: nameOf(r.staffId) })),
    dateLabel,
  );
  const [draft, setDraft] = useState<string | null>(null);
  const canShare = typeof window !== 'undefined' && 'share' in navigator;
  const message = draft ?? generated;
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success('Sections message copied');
    } catch {
      toast.error('Could not reach the clipboard - select the text and copy it');
    }
  };
  const downloadMessage = () => {
    const blob = new Blob([message], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sections-' + date + '.txt';
    link.click();
    URL.revokeObjectURL(url);
  };
  const shareMessage = () => {
    const nav = navigator as Navigator & { share?: (data: { title: string; text: string }) => Promise<void> };
    if (!nav.share) return;
    void nav.share({ title: 'Sections today', text: message });
  };


  const readPaste = () => {
    const parsed = parseSectionsToday(text);
    setPlan(planFromPaste(parsed, rota.staff.map(s => ({ id: s.id, name: s.name })), id => rota.works(id, date)));
  };

  const applyPaste = () => {
    if (!plan) return;
    save.mutate(plan.rows, {
      onSuccess: () => {
        setPasteOpen(false);
        setPlan(null);
        setText('');
      },
    });
  };
  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Stations</span>
        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={() => { setText(''); setPlan(null); setPasteOpen(true); }}>
          Paste sections
        </Button>
      </div>
      <ul className="divide-y divide-border">
        {STATIONS.map(station => {
          const held = rows.filter(r => r.station === station);
          const free = onDuty.filter(s => !held.some(h => h.staffId === s.id));
          return (
            <li key={station} className="flex items-center gap-2 px-3 py-1.5">
              <span className="w-24 shrink-0 truncate text-[11px] font-semibold">{station}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                {held.length === 0 && <span className="text-[11px] text-muted-foreground">nobody</span>}
                {held.map(h => (
                  <span key={h.staffId} className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px]">
                    {nameOf(h.staffId)}
                    <button type="button" onClick={() => save.mutate(withoutHolder(rows, station, h.staffId))} aria-label={'Remove ' + nameOf(h.staffId) + ' from ' + station} className="text-muted-foreground hover:text-foreground">x</button>
                  </span>
                ))}
              </span>
              {free.length > 0 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <button type="button" aria-label={'Add someone to ' + station} className="shrink-0 rounded-md border border-dashed border-border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted">+</button>
                  </PopoverTrigger>
                  <PopoverContent className="max-h-64 w-48 overflow-auto p-1" align="end">
                    {free.map(s => (
                      <button key={s.id} type="button" onClick={() => save.mutate(withHolder(rows, station, s.id))} className="flex w-full items-center gap-1 rounded px-1.5 py-1 text-left text-[11px] hover:bg-muted">
                        {s.name}
                      </button>
                    ))}
                  </PopoverContent>
                </Popover>
              )}
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border p-2">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Message</span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => setDraft(null)}>
              Regenerate
            </Button>
            <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={copyMessage}>
              Copy
            </Button>
            <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={downloadMessage}>
              Download
            </Button>
            {canShare && (
              <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={shareMessage}>
                Share
              </Button>
            )}
          </div>
        </div>
        <textarea
          value={message}
          onChange={e => setDraft(e.target.value)}
          rows={7}
          aria-label="Sections message"
          className="w-full resize-y rounded-md border border-border bg-background p-2 font-mono text-[11px]"
        />
      </div>
      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent className="max-w-lg">
          <DialogTitle className="text-sm font-semibold">Paste today sections</DialogTitle>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={8}
            placeholder="SECTIONS TODAY"
            className="mt-2 w-full resize-y rounded-md border border-border bg-background p-2 font-mono text-[11px]"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <Button variant="outline" size="sm" onClick={readPaste} disabled={!text.trim()}>
              Read
            </Button>
            <Button size="sm" onClick={applyPaste} disabled={!plan || plan.rows.length === 0}>
              {"Apply " + (plan ? plan.rows.length : 0)}
            </Button>
          </div>
          {plan && (
            <div className="mt-2 space-y-1 text-[11px]">
              {plan.lines.map(line => (
                <div key={line.station}>
                  <span className="font-semibold">{line.station}</span>{' '}
                  <span className="text-muted-foreground">
                    {line.matched.length > 0 ? line.matched.map(m => m.name).join(', ') : 'nobody matched'}
                    {line.offDuty.length > 0 ? ' - off that day: ' + line.offDuty.map(m => m.name).join(', ') : ''}
                    {line.unresolved.length > 0 ? ' - unknown: ' + line.unresolved.length : ''}
                  </span>
                </div>
              ))}
              {plan.announcements.length > 0 && (
                <p className="pt-1 text-muted-foreground">{plan.announcements.length} announcement lines ignored</p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
