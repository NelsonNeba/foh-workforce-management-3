import { z } from 'zod';
import { ZitePdf } from 'zitejs/pdf';
import { signedInFn, ZiteError } from 'zitejs/start';
import { requireAdmin } from './data.server';
import { BRANCHES, HEADS } from './petty-cash';
import { pettyCashHtml } from './petty-cash-export';
import {
  appendReceipt,
  createCash,
  deleteCash,
  dropReceipt,
  loadCash,
  loadOpening,
  saveOpening,
  updateCash,
} from './petty-cash.server';

/**
 * Petty cash is money. Every call here is manager-only, and the gate is on the server rather than on the tab: a
 * hidden tab is not a permission.
 */

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.');
const month = z.string().regex(/^\d{4}-\d{2}$/, 'Use a YYYY-MM month.');

export const getPettyCash = signedInFn({
  method: 'GET',
  description: 'Loads the petty cash ledger for a month and its opening balance',
})
  .validator(z.object({ from: iso, to: iso, ym: month }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    if (data.to < data.from) throw new ZiteError('BAD_REQUEST', 'The end date is before the start date.');
    const [entries, opening] = await Promise.all([loadCash(data.from, data.to), loadOpening(data.ym)]);
    return { entries, opening };
  });

const cashInput = z.object({
  id: z.string().optional(),
  date: iso,
  purpose: z.string().trim().min(2, 'Say what the money was for.').max(200),
  branch: z.enum(BRANCHES).nullable(),
  head: z.enum(HEADS).nullable(),
  paidTo: z.string().trim().max(80).nullable(),
  payIn: z.number().min(0).max(10_000_000),
  payOut: z.number().min(0).max(10_000_000),
  note: z.string().trim().max(200).nullable(),
});

/**
 * Entries are one-sided in practice: money comes in when the box is topped up and goes out when it is spent. A row
 * that moves nothing is a note, not a transaction, and is refused rather than stored as a zero line.
 */
const movement = (input: z.infer<typeof cashInput>) => {
  if (input.payIn <= 0 && input.payOut <= 0) {
    throw new ZiteError('BAD_REQUEST', 'Enter either money in or money out.');
  }
};

export const saveCashEntry = signedInFn({
  method: 'POST',
  description: 'Adds a petty cash entry, or updates one when an id is given',
})
  .validator(cashInput)
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    movement(data);
    const input = {
      date: data.date,
      purpose: data.purpose,
      branch: data.branch,
      head: data.head,
      paidTo: data.paidTo || null,
      in: data.payIn,
      out: data.payOut,
      note: data.note || null,
    };
    if (data.id) {
      await updateCash(data.id, input);
      return { id: data.id };
    }
    return { id: await createCash(input) };
  });

export const deleteCashEntry = signedInFn({
  method: 'POST',
  description: 'Deletes a petty cash entry, receipts and all',
})
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    await deleteCash(data.id);
  });

export const addCashReceipt = signedInFn({
  method: 'POST',
  description: 'Attaches an uploaded receipt to a petty cash entry',
})
  .validator(
    z.object({
      id: z.string().min(1),
      url: z.string().url(),
      filename: z.string().trim().min(1).max(160),
    }),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    // Only files this platform uploaded are accepted: an arbitrary URL would put a stranger's link in the books.
    if (!/^https:\/\/[a-z0-9-]+\.zite\.com\//i.test(data.url)) {
      throw new ZiteError('BAD_REQUEST', 'That is not an uploaded file.');
    }
    return { receipts: await appendReceipt(data.id, { url: data.url, filename: data.filename }) };
  });

export const removeCashReceipt = signedInFn({
  method: 'POST',
  description: 'Detaches one receipt from a petty cash entry',
})
  .validator(z.object({ id: z.string().min(1), url: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    return { receipts: await dropReceipt(data.id, data.url) };
  });

export const setCashOpening = signedInFn({
  method: 'POST',
  description: 'Sets or clears the opening balance for a month',
})
  .validator(z.object({ ym: month, amount: z.number().min(0).max(10_000_000).nullable() }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    await saveOpening(data.ym, data.amount);
  });

/**
 * The statement as a PDF, rendered by the platform from our own HTML: the same figures as the screen, in a shape that
 * can be signed and filed. Kept on the server so the document cannot be edited by the browser that asks for it.
 */
export const downloadPettyCashPdf = signedInFn({
  method: 'POST',
  description: 'Renders the petty cash statement for a month as a PDF',
})
  .validator(z.object({ ym: month }))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.user);
    const [year, mon] = data.ym.split('-').map(Number);
    const from = data.ym + '-01';
    // Day 0 of the next month is the last day of this one, without pulling a date library into the Worker.
    const to = new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
    const [entries, opening] = await Promise.all([loadCash(from, to), loadOpening(data.ym)]);
    const { url } = await ZitePdf.renderHtml({
      html: pettyCashHtml({ ym: data.ym, entries, opening: opening.amount, preparedBy: context.user.email }),
      filename: 'Onelife_Petty_Cash_' + data.ym + '.pdf',
    });
    return { url };
  });
