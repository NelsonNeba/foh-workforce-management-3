import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';

const blockIds = ['approvals', 'stats', 'coverage', 'filters', 'staff', 'legend'] as const;
const layoutSchema = z.object({ version: z.literal(1), blocks: z.array(z.enum(blockIds)).length(6) }).refine(v => new Set(v.blocks).size === blockIds.length, 'Every Day Board section must appear exactly once.');
const defaultLayout = { version: 1 as const, blocks: [...blockIds] };

async function requireBuilderAdmin(email: string) {
  const admin = await zite.appAdmins.findOne({ filters: { email: email.toLowerCase() } });
  if (!admin) throw new ZiteError('FORBIDDEN', 'Only a D3 FOH manager can edit the app layout.');
}

export const getDayBoardLayout = signedInFn({ method: 'GET', description: 'Loads the saved Day Board visual layout' }).handler(async ({ context }) => {
  await requireBuilderAdmin(context.user.email);
  const row = await zite.visualLayouts.findOne({ filters: { screen: 'day-board' } });
  if (!row?.layoutJson) return defaultLayout;
  try {
    const parsed = layoutSchema.safeParse(JSON.parse(row.layoutJson));
    return parsed.success ? parsed.data : defaultLayout;
  } catch {
    return defaultLayout;
  }
});

export const saveDayBoardLayout = signedInFn({ method: 'POST', description: 'Saves the Day Board section order used by D3 FOH' })
  .validator(layoutSchema)
  .handler(async ({ data, context }) => {
    await requireBuilderAdmin(context.user.email);
    await zite.visualLayouts.bulkCreate({
      records: [{ screen: 'day-board', layoutJson: JSON.stringify(data), updatedBy: context.user.email.toLowerCase() }],
      matchOn: ['screen'],
    });
    return { success: true, updatedBy: context.user.email };
  });
