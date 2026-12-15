import { signedInFn } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { requireAdmin } from './data.server';

const DEFAULT = ['approvals', 'stats', 'coverage', 'filters', 'staff', 'legend'];
const ALLOWED = new Set(DEFAULT);

export const getDayBoardVisualLayout = signedInFn({
  method: 'GET',
  description: 'Loads the visual section order configured in FOH Visual Builder',
}).handler(async ({ context }) => {
  await requireAdmin(context.user);
  const row = await zite.visualLayouts.findOne({ filters: { screen: 'day-board' } });
  if (!row?.layoutJson) return { blocks: DEFAULT };
  try {
    const value = JSON.parse(row.layoutJson) as { blocks?: unknown };
    const blocks = value.blocks;
    if (!Array.isArray(blocks) || blocks.length !== DEFAULT.length || blocks.some(id => typeof id !== 'string' || !ALLOWED.has(id))) return { blocks: DEFAULT };
    if (new Set(blocks).size !== DEFAULT.length) return { blocks: DEFAULT };
    return { blocks: blocks as string[] };
  } catch {
    return { blocks: DEFAULT };
  }
});
