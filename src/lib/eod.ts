import { z } from 'zod';
import { addDays, isIsoDate, todayInLagos } from './dates';

/** Expense lines every EOD log shows, in this order (client-mandated categories). */
export const EXPENSE_CATEGORIES = [
  'Solar Remittance',
  'POS Charges',
  'Fuel to Generator',
  'Repairs and Maintenance',
  'Transportation',
  'Data Subscription',
  'Others',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** How far back a manager may file a log. Older fixes go through an admin correction. */
export const EOD_BACKDATE_LIMIT_DAYS = 14;

const MAX_LITRES = 10_000_000;
const MAX_MONEY = 100_000_000_000;

const litres = z.number().finite().min(0).max(MAX_LITRES);
const money = z.number().finite().min(0).max(MAX_MONEY);

export const eodBatchSchema = z
  .object({
    startMeter: z.number().finite().min(0).nullable(),
    closeMeter: z.number().finite().min(0).nullable(),
    litres: litres.positive('Enter the litres sold.'),
    pricePerLitre: money.positive('Enter the selling price per litre.'),
  })
  .superRefine((b, ctx) => {
    if (b.startMeter !== null && b.closeMeter !== null && b.closeMeter < b.startMeter) {
      ctx.addIssue({ code: 'custom', path: ['closeMeter'], message: 'Close meter is lower than start meter.' });
    }
  });

export const eodProductSchema = z.object({
  productId: z.string().min(1),
  dipVolume: litres,
  batches: z.array(eodBatchSchema).max(50),
});

export const eodExpenseSchema = z
  .object({
    type: z.enum(EXPENSE_CATEGORIES),
    amount: money,
    description: z.string().trim().max(500).nullable(),
  })
  .superRefine((e, ctx) => {
    if (e.type === 'Others' && e.amount > 0 && !e.description) {
      ctx.addIssue({ code: 'custom', path: ['description'], message: 'Say what the "Others" expense was for.' });
    }
  });

export function eodPayloadSchema(today: string = todayInLagos()) {
  const earliest = addDays(today, -EOD_BACKDATE_LIMIT_DAYS);
  return z.object({
    /** Client-generated id so a retried submission is never saved twice. */
    submissionId: z.uuid(),
    date: z
      .string()
      .refine(isIsoDate, 'Pick a valid date.')
      .refine((d) => d <= today, 'The report date cannot be in the future.')
      .refine((d) => d >= earliest, `Logs older than ${EOD_BACKDATE_LIMIT_DAYS} days need an admin correction.`),
    products: z.array(eodProductSchema).min(1).max(20),
    expenses: z.array(eodExpenseSchema).max(EXPENSE_CATEGORIES.length),
    pos: money,
    cash: money,
  });
}

export type EodPayload = z.infer<ReturnType<typeof eodPayloadSchema>>;

// ---------------------------------------------------------------------------
// Form draft (what the inputs hold: strings) → payload
// ---------------------------------------------------------------------------

export type EodBatchDraft = { startMeter: string; closeMeter: string; litres: string; pricePerLitre: string };
export type EodProductDraft = { productId: string; dipVolume: string; batches: EodBatchDraft[] };
export type EodExpenseDraft = { type: ExpenseCategory; amount: string; description: string };
export type EodDraft = {
  submissionId: string;
  date: string;
  products: EodProductDraft[];
  expenses: EodExpenseDraft[];
  pos: string;
  cash: string;
};

export const emptyBatch = (): EodBatchDraft => ({ startMeter: '', closeMeter: '', litres: '', pricePerLitre: '' });

export function emptyDraft(productIds: string[], submissionId: string, date: string = todayInLagos()): EodDraft {
  return {
    submissionId,
    date,
    products: productIds.map((productId) => ({ productId, dipVolume: '', batches: [emptyBatch()] })),
    expenses: EXPENSE_CATEGORIES.map((type) => ({ type, amount: '', description: '' })),
    pos: '',
    cash: '',
  };
}

/** Parses a typed number; blank → null; anything unparsable → NaN (caught by the schema). */
export function parseNumberInput(raw: string): number | null {
  const cleaned = raw.replace(/[,\s₦]/g, '');
  if (cleaned === '') return null;
  return Number(cleaned);
}

function isBlankBatch(b: EodBatchDraft) {
  return !b.startMeter.trim() && !b.closeMeter.trim() && !b.litres.trim() && !b.pricePerLitre.trim();
}

/** Litres implied by the meters, when both are filled and valid. */
export function litresFromMeters(b: Pick<EodBatchDraft, 'startMeter' | 'closeMeter'>): number | null {
  const start = parseNumberInput(b.startMeter);
  const close = parseNumberInput(b.closeMeter);
  if (start === null || close === null || !Number.isFinite(start) || !Number.isFinite(close) || close < start) return null;
  return Math.round((close - start) * 100) / 100;
}

/** Converts the form draft into a payload. Completely blank sales rows are dropped. */
export function draftToPayload(draft: EodDraft) {
  const num = (raw: string) => parseNumberInput(raw) ?? 0;
  return {
    submissionId: draft.submissionId,
    date: draft.date,
    products: draft.products.map((p) => ({
      productId: p.productId,
      dipVolume: p.dipVolume.trim() === '' ? NaN : num(p.dipVolume),
      batches: p.batches.filter((b) => !isBlankBatch(b)).map((b) => ({
        startMeter: parseNumberInput(b.startMeter),
        closeMeter: parseNumberInput(b.closeMeter),
        litres: num(b.litres),
        pricePerLitre: num(b.pricePerLitre),
      })),
    })),
    expenses: draft.expenses.map((e) => ({
      type: e.type,
      amount: num(e.amount),
      description: e.description.trim() || null,
    })),
    pos: num(draft.pos),
    cash: num(draft.cash),
  };
}

/** Field errors keyed by a dotted path such as `products.0.batches.1.pricePerLitre`. */
export type FieldErrors = Record<string, string>;

export function validateDraft(draft: EodDraft, today?: string): { ok: true; payload: EodPayload } | { ok: false; errors: FieldErrors } {
  const result = eodPayloadSchema(today).safeParse(draftToPayload(draft));
  if (result.success) return { ok: true, payload: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.');
    if (!errors[key]) errors[key] = friendlyMessage(issue, key);
  }
  return { ok: false, errors };
}

function friendlyMessage(issue: z.core.$ZodIssue, key: string): string {
  if (key.endsWith('dipVolume')) return 'Enter the closing tank dip (0 if empty).';
  if (issue.code === 'invalid_type' || (issue.code === 'custom' && !issue.message)) return 'Enter a valid number.';
  if (issue.code === 'too_big') return 'That number is too large. Check for an extra digit.';
  if (issue.code === 'too_small' && issue.message.startsWith('Too small')) return 'Must be zero or more.';
  return issue.message;
}

/** Running totals shown while the manager types. */
export function draftTotals(draft: EodDraft) {
  const p = draftToPayload(draft);
  const sales = p.products.reduce(
    (sum, prod) => sum + prod.batches.reduce((s, b) => s + (b.litres > 0 && b.pricePerLitre > 0 ? b.litres * b.pricePerLitre : 0), 0),
    0,
  );
  const expenses = p.expenses.reduce((s, e) => s + (Number.isFinite(e.amount) ? e.amount : 0), 0);
  const pos = Number.isFinite(p.pos) ? p.pos : 0;
  const cash = Number.isFinite(p.cash) ? p.cash : 0;
  return { sales, expenses, pos, cash, balanceDue: sales - expenses - pos - cash };
}
