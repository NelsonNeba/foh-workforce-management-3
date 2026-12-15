import { z } from 'zod';
import { signedInFn } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { requireAdmin } from './data.server';

export const SCREEN_BLOCKS = {
  'day-board': ['approvals', 'stats', 'coverage', 'filters', 'staff', 'legend'],
  'weekly-roster': ['toolbar', 'roster'],
  'absence-log': ['summary', 'year', 'alerts', 'filters', 'episodes'],
  'leave-plan': ['calendar', 'guidance'],
  'ph-ledger': ['summary', 'holidays', 'filters', 'balances', 'ledger'],
  timesheet: ['employee', 'timesheet', 'totals'],
  onboarding: ['staff', 'checklist'],
  appraisals: ['summary', 'cycle', 'reviews'],
  insights: ['period', 'tabs', 'metrics', 'charts'],
  setup: ['tabs', 'panel'],
  'auto-schedule': ['controls', 'issues', 'draft'],
  schedule: ['controls', 'health', 'grid'],
  'my-shifts': ['tabs', 'content'],
} as const;
export type VisualScreen = keyof typeof SCREEN_BLOCKS;
const screenSchema = z.enum(Object.keys(SCREEN_BLOCKS) as [VisualScreen, ...VisualScreen[]]);
const defaults = (screen: VisualScreen) => ({ version: 2 as const, blocks: [...SCREEN_BLOCKS[screen]], settings: { width: 'standard' as const, accent: 'blue' as const, primary: '203.8863 88.2845% 37%' } });
const accents = { blue: '203.8863 88.2845% 37%', teal: '173 78% 27%', violet: '263 70% 48%', amber: '32 85% 42%' } as const;

export const getVisualLayout = signedInFn({ method: 'GET', description: 'Loads visual settings configured for a D3 FOH screen' })
  .validator(z.object({ screen: screenSchema }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    const row = await zite.visualLayouts.findOne({ filters: { screen: data.screen } });
    if (!row?.layoutJson) return defaults(data.screen);
    try {
      const value = JSON.parse(row.layoutJson) as { blocks?: unknown; settings?: { width?: unknown; accent?: unknown } };
      const allowed = SCREEN_BLOCKS[data.screen] as readonly string[];
      const blocks = Array.isArray(value.blocks) && value.blocks.length === allowed.length && value.blocks.every(x => typeof x === 'string' && allowed.includes(x)) && new Set(value.blocks).size === allowed.length ? value.blocks : [...allowed];
      const width = value.settings?.width === 'compact' || value.settings?.width === 'wide' ? value.settings.width : 'standard';
      const accent = value.settings?.accent === 'teal' || value.settings?.accent === 'violet' || value.settings?.accent === 'amber' ? value.settings.accent : 'blue';
      return { version: 2 as const, blocks, settings: { width, accent, primary: accents[accent] } };
    } catch { return defaults(data.screen); }
  });

export const getDayBoardVisualLayout = getVisualLayout;
