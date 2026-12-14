import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@project/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@project/components/ui/dialog';
import { Input } from '@project/components/ui/input';
import { Label } from '@project/components/ui/label';
import { Textarea } from '@project/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { saveOnboardingItem } from '../lib/onboarding.functions';

const SECTIONS = ['Paperwork', 'Uniform & Kit', 'Systems Access', 'Training', 'First Week'] as const;
export type ItemDraft = { id?: string; title: string; section: string; dueDay: number; details: string };

export function ItemDialog({ draft, onClose }: { draft: ItemDraft | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<ItemDraft | null>(draft);
  const [error, setError] = useState('');
  useEffect(() => {
    setForm(draft);
    setError('');
  }, [draft]);
  const save = useMutation({
    mutationFn: (f: ItemDraft) =>
      saveOnboardingItem({ data: { id: f.id, title: f.title, section: f.section as (typeof SECTIONS)[number], dueDay: f.dueDay, details: f.details } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['onboarding'] });
      toast('Checklist updated');
      onClose();
    },
    onError: e => toast.error(e.message),
  });
  if (!form) return null;
  const submit = () => {
    if (!form.title.trim()) return setError('Give the step a name');
    save.mutate(form);
  };
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{form.id ? 'Edit step' : 'Add a step'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="ob-title">Step</Label>
            <Input id="ob-title" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. POS login created" />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Section</Label>
              <Select value={form.section} onValueChange={v => setForm({ ...form, section: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{SECTIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ob-due">Due (days after start)</Label>
              <Input id="ob-due" type="number" min={0} max={365} value={form.dueDay} onChange={e => setForm({ ...form, dueDay: Math.max(0, Math.min(365, Number(e.target.value) || 0)) })} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ob-details">Details (optional)</Label>
            <Textarea id="ob-details" value={form.details} onChange={e => setForm({ ...form, details: e.target.value })} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" className="rounded-full" onClick={onClose}>Cancel</Button>
          <Button className="rounded-full" onClick={submit} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
