import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';

export const SCREEN_BLOCKS = {
  "day-board": [
    "approvals",
    "stats",
    "coverage",
    "filters",
    "staff",
    "legend"
  ],
  "weekly-roster": [
    "toolbar",
    "roster"
  ],
  "absence-log": [
    "summary",
    "year",
    "alerts",
    "filters",
    "episodes"
  ],
  "leave-plan": [
    "calendar",
    "guidance"
  ],
  "ph-ledger": [
    "summary",
    "holidays",
    "filters",
    "balances",
    "ledger"
  ],
  "timesheet": [
    "employee",
    "timesheet",
    "totals"
  ],
  "onboarding": [
    "staff",
    "checklist"
  ],
  "appraisals": [
    "summary",
    "cycle",
    "reviews"
  ],
  "insights": [
    "period",
    "tabs",
    "metrics",
    "charts"
  ],
  "setup": [
    "tabs",
    "panel"
  ],
  "auto-schedule": [
    "controls",
    "issues",
    "draft"
  ],
  "schedule": [
    "controls",
    "health",
    "grid"
  ],
  "my-shifts": [
    "tabs",
    "content"
  ]
} as const;
export type VisualScreen = keyof typeof SCREEN_BLOCKS;
export type VisualSettings = { width: 'compact' | 'standard' | 'wide'; accent: 'blue' | 'teal' | 'violet' | 'amber' };
export type VisualLayout = { version: 2; blocks: string[]; settings: VisualSettings };
export const DEFAULT_SETTINGS: VisualSettings = { width: 'standard', accent: 'blue' };

async function requireBuilderAdmin(email: string) {
  const admin = await zite.appAdmins.findOne({ filters: { email: email.toLowerCase() } });
  if (!admin) throw new ZiteError('FORBIDDEN', 'Only a D3 FOH manager can edit the app layout.');
}

function defaults(screen: VisualScreen): VisualLayout {
  return { version: 2, blocks: [...SCREEN_BLOCKS[screen]], settings: DEFAULT_SETTINGS };
}
function parseLayout(screen: VisualScreen, raw?: string | null): VisualLayout {
  if (!raw) return defaults(screen);
  try {
    const value = JSON.parse(raw) as { blocks?: unknown; settings?: Partial<VisualSettings> };
    const allowed = SCREEN_BLOCKS[screen] as readonly string[];
    const blocks = Array.isArray(value.blocks) && value.blocks.length === allowed.length && value.blocks.every(id => typeof id === 'string' && allowed.includes(id)) && new Set(value.blocks).size === allowed.length ? value.blocks as string[] : [...allowed];
    return { version: 2, blocks, settings: {
      width: value.settings?.width === 'compact' || value.settings?.width === 'wide' ? value.settings.width : 'standard',
      accent: value.settings?.accent === 'teal' || value.settings?.accent === 'violet' || value.settings?.accent === 'amber' ? value.settings.accent : 'blue',
    } };
  } catch { return defaults(screen); }
}
const screenSchema = z.enum(Object.keys(SCREEN_BLOCKS) as [VisualScreen, ...VisualScreen[]]);
const saveSchema = z.object({ screen: screenSchema, layout: z.object({ version: z.literal(2), blocks: z.array(z.string()).min(1).max(10), settings: z.object({ width: z.enum(['compact','standard','wide']), accent: z.enum(['blue','teal','violet','amber']) }) }) });

export const getVisualLayout = signedInFn({ method: 'GET', description: 'Loads a screen layout configured in FOH Visual Builder' })
  .validator(z.object({ screen: screenSchema }))
  .handler(async ({ data, context }) => {
    await requireBuilderAdmin(context.user.email);
    const row = await zite.visualLayouts.findOne({ filters: { screen: data.screen } });
    return parseLayout(data.screen, row?.layoutJson);
  });

export const saveVisualLayout = signedInFn({ method: 'POST', description: 'Saves a validated visual layout used by D3 FOH' })
  .validator(saveSchema)
  .handler(async ({ data, context }) => {
    await requireBuilderAdmin(context.user.email);
    const allowed = SCREEN_BLOCKS[data.screen] as readonly string[];
    if (data.layout.blocks.length !== allowed.length || data.layout.blocks.some(id => !allowed.includes(id)) || new Set(data.layout.blocks).size !== allowed.length) throw new ZiteError('BAD_REQUEST', 'This screen layout contains an unsupported component.');
    await zite.visualLayouts.bulkCreate({ records: [{ screen: data.screen, layoutJson: JSON.stringify(data.layout), updatedBy: context.user.email.toLowerCase() }], matchOn: ['screen'] });
    return { success: true, updatedBy: context.user.email };
  });
