'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { AlertTriangle, CloudOff, Droplet, Plus, Send, Trash2, Wallet, Fuel, Banknote } from 'lucide-react';
import { submitEod } from '@/app/actions/eod';
import {
  EOD_BACKDATE_LIMIT_DAYS, draftTotals, emptyBatch, emptyDraft, litresFromMeters, validateDraft,
  type EodDraft, type EodBatchDraft, type FieldErrors,
} from '@/lib/eod';
import { addDays, formatDate } from '@/lib/dates';
import { litres as fmtLitres, naira } from '@/lib/format';
import { Button, Card, Field, NumberInput, cx, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet } from '@/components/ui/Sheet';

type Product = { id: string; name: string };

const draftKey = (stationId: string) => `tapp:eod-draft:${stationId}`;

function newId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (Math.random() * 16) >> (Number(c) / 4)).toString(16));
}

/** True when nothing has been typed yet, so there is nothing worth saving or restoring. */
function isBlank(d: EodDraft): boolean {
  const filled = (v: string | undefined) => !!v && v.trim() !== '';
  return !filled(d.pos) && !filled(d.cash)
    && d.products.every((p) => !filled(p.dipVolume) && p.batches.every((b) => !filled(b.startMeter) && !filled(b.closeMeter) && !filled(b.litres) && !filled(b.pricePerLitre)))
    && d.expenses.every((e) => !filled(e.amount) && !filled(e.description));
}

/** Keeps a saved draft in step with the current product list. */
function reconcile(saved: EodDraft, products: Product[], fresh: EodDraft): EodDraft {
  const byId = new Map(saved.products.map((p) => [p.productId, p]));
  return {
    ...fresh,
    submissionId: saved.submissionId || fresh.submissionId,
    date: saved.date || fresh.date,
    pos: saved.pos ?? '',
    cash: saved.cash ?? '',
    products: products.map((p) => byId.get(p.id) ?? fresh.products.find((f) => f.productId === p.id)!),
    expenses: fresh.expenses.map((e) => saved.expenses?.find((s) => s.type === e.type) ?? e),
  };
}

export default function EODClient({ stationId, products, today, loggedDates }: {
  stationId: string; products: Product[]; today: string; loggedDates: string[];
}) {
  const router = useRouter();
  const fresh = useCallback(() => emptyDraft(products.map((p) => p.id), newId(), today), [products, today]);
  const [draft, setDraft] = useState<EodDraft>(fresh);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [restored, setRestored] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [online, setOnline] = useState(true);
  const formRef = useRef<HTMLFormElement>(null);
  const hydrated = useRef(false);

  // Restore a saved draft once, after mount (localStorage is browser-only).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey(stationId));
      if (raw) {
        const saved = JSON.parse(raw) as EodDraft;
        if (!isBlank(saved)) {
          // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time hydration from storage
          setDraft(reconcile(saved, products, fresh()));
          setRestored(true);
        }
      }
    } catch { /* corrupt draft: start fresh */ }
    hydrated.current = true;
    setOnline(navigator.onLine);
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, [stationId, products, fresh]);

  // Save the draft on every change, so a dropped signal or a closed tab loses nothing.
  useEffect(() => {
    if (!hydrated.current) return;
    try {
      if (isBlank(draft)) localStorage.removeItem(draftKey(stationId));
      else localStorage.setItem(draftKey(stationId), JSON.stringify(draft));
    } catch { /* storage full or blocked */ }
  }, [draft, stationId]);

  const totals = useMemo(() => draftTotals(draft), [draft]);
  const productName = useMemo(() => new Map(products.map((p) => [p.id, p.name])), [products]);
  const isDuplicateDate = loggedDates.includes(draft.date);

  const update = (fn: (d: EodDraft) => EodDraft) => setDraft((d) => fn(structuredClone(d)));
  const clearError = (key: string) => setErrors((e) => (key in e ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== key)) : e));

  function setBatch(pi: number, bi: number, field: keyof EodBatchDraft, value: string) {
    update((d) => {
      const batch = d.products[pi].batches[bi];
      const prevAuto = litresFromMeters(batch);
      batch[field] = value;
      // Fill litres from the meters while the litres box is empty or still holds the previous auto value.
      if (field === 'startMeter' || field === 'closeMeter') {
        const auto = litresFromMeters(batch);
        if (auto !== null && (batch.litres.trim() === '' || (prevAuto !== null && Number(batch.litres.replace(/,/g, '')) === prevAuto))) {
          batch.litres = String(auto);
        }
      }
      return d;
    });
    clearError(`products.${pi}.batches.${bi}.${field}`);
  }

  function focusFirstError(errs: FieldErrors) {
    const first = Object.keys(errs)[0];
    if (!first) return;
    const el = formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)
      ?? formRef.current?.querySelector<HTMLElement>(`[data-field^="${first.split('.').slice(0, 2).join('.')}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus({ preventScroll: true });
  }

  async function submit(force = false) {
    const result = validateDraft(draft, today);
    if (!result.ok) {
      setErrors(result.errors);
      toast.error('Some entries need fixing. They are marked in red.');
      focusFirstError(result.errors);
      return;
    }
    if (isDuplicateDate && !force) {
      setConfirmDuplicate(true);
      return;
    }
    setConfirmDuplicate(false);
    if (!navigator.onLine) {
      toast.error('No signal. Your log is saved on this phone. Submit again when you are back online.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitEod(result.payload);
      if (!res.ok) {
        if (res.fieldErrors) { setErrors(res.fieldErrors); focusFirstError(res.fieldErrors); }
        toast.error(res.error);
        return;
      }
      localStorage.removeItem(draftKey(stationId));
      toast.success(res.data.duplicate
        ? 'Saved. This is a second log for that date, so the admin will review both.'
        : `End-of-Day log for ${formatDate(draft.date)} submitted.`);
      router.push('/manager/dashboard');
      router.refresh();
    } catch {
      toast.error('No connection to TAPP. Your log is saved on this phone. Try again in a moment.');
    } finally {
      setSubmitting(false);
    }
  }

  function discardDraft() {
    localStorage.removeItem(draftKey(stationId));
    setDraft(fresh());
    setErrors({});
    setRestored(false);
  }

  const err = (k: string) => errors[k];

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className="split-panes wide-left items-start"
    >
      <div className="space-y-5">
        {!online && (
          <div role="status" className="flex items-start gap-2 rounded-2xl border border-status-yellow/30 bg-status-yellow-soft p-3 text-sm text-ink">
            <CloudOff size={18} className="mt-0.5 shrink-0 text-status-yellow" aria-hidden />
            You are offline. Keep filling in the form: it is saved on this phone and you can submit when the signal is back.
          </div>
        )}
        {restored && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3 text-sm">
            <span>Your unfinished log was restored.</span>
            <button type="button" onClick={discardDraft} className="min-h-9 rounded-lg px-2 font-semibold text-tycoon-red hover:bg-tycoon-red-soft">Start over</button>
          </div>
        )}

        <Card className="p-4 sm:p-5">
          <Field id="eod-date" label="Report date" error={err('date')}
            hint={`Today or up to ${EOD_BACKDATE_LIMIT_DAYS} days back.`}>
            <input
              id="eod-date"
              data-field="date"
              type="date"
              required
              value={draft.date}
              min={addDays(today, -EOD_BACKDATE_LIMIT_DAYS)}
              max={today}
              aria-invalid={err('date') ? true : undefined}
              onChange={(e) => { const v = e.target.value; update((d) => ({ ...d, date: v })); clearError('date'); }}
              className={cx(inputClass, 'figure xs:max-w-xs')}
            />
          </Field>
          {isDuplicateDate && (
            <p className="mt-3 flex items-start gap-2 text-sm text-status-yellow">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
              A log for {formatDate(draft.date)} was already sent. You can still send this one; the admin will review both.
            </p>
          )}
        </Card>

        {draft.products.map((prod, pi) => {
          const name = productName.get(prod.productId) ?? 'Product';
          return (
            <Card key={prod.productId} className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-line bg-canvas/60 px-4 py-3 sm:px-5">
                <Fuel size={18} className="text-tycoon-red" aria-hidden />
                <h2 className="font-bold">{name}</h2>
              </div>
              <div className="space-y-4 p-4 sm:p-5">
                <fieldset className="space-y-3">
                  <legend className="mb-2 text-sm font-bold text-ink">Sales</legend>
                  {prod.batches.map((b, bi) => {
                    const base = `products.${pi}.batches.${bi}`;
                    const fromMeters = litresFromMeters(b);
                    const lineTotal = Number(b.litres.replace(/,/g, '')) * Number(b.pricePerLitre.replace(/[,₦]/g, ''));
                    return (
                      <div key={bi} className="rounded-xl border border-line p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            {prod.batches.length > 1 ? `Price band ${bi + 1}` : 'Sales at one price'}
                          </span>
                          {prod.batches.length > 1 && (
                            <button type="button" aria-label={`Remove price band ${bi + 1} for ${name}`}
                              onClick={() => update((d) => { d.products[pi].batches.splice(bi, 1); return d; })}
                              className="grid size-10 place-items-center rounded-full text-ink-muted hover:bg-alert-red-soft hover:text-alert-red">
                              <Trash2 size={16} aria-hidden />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 xl:grid-cols-4">
                          <Field id={`${base}.startMeter`} label="Start meter" hint="Optional">
                            <NumberInput id={`${base}.startMeter`} data-field={`${base}.startMeter`} value={b.startMeter} onChange={(e) => setBatch(pi, bi, 'startMeter', e.target.value)} placeholder="0" />
                          </Field>
                          <Field id={`${base}.closeMeter`} label="Close meter" hint="Optional" error={err(`${base}.closeMeter`)}>
                            <NumberInput id={`${base}.closeMeter`} data-field={`${base}.closeMeter`} error={err(`${base}.closeMeter`)} value={b.closeMeter} onChange={(e) => setBatch(pi, bi, 'closeMeter', e.target.value)} placeholder="0" />
                          </Field>
                          <Field id={`${base}.litres`} label="Litres sold" error={err(`${base}.litres`)}
                            hint={fromMeters !== null && Number(b.litres.replace(/,/g, '')) !== fromMeters ? `Meters say ${fmtLitres(fromMeters)}` : undefined}>
                            <NumberInput id={`${base}.litres`} data-field={`${base}.litres`} error={err(`${base}.litres`)} suffix="L" value={b.litres} onChange={(e) => setBatch(pi, bi, 'litres', e.target.value)} placeholder="0" />
                          </Field>
                          <Field id={`${base}.pricePerLitre`} label="Price per litre" error={err(`${base}.pricePerLitre`)}>
                            <NumberInput id={`${base}.pricePerLitre`} data-field={`${base}.pricePerLitre`} error={err(`${base}.pricePerLitre`)} prefix="₦" value={b.pricePerLitre} onChange={(e) => setBatch(pi, bi, 'pricePerLitre', e.target.value)} placeholder="0" />
                          </Field>
                        </div>
                        {Number.isFinite(lineTotal) && lineTotal > 0 && (
                          <p className="figure mt-2 text-right text-sm font-semibold text-ink-soft">= {naira(lineTotal)}</p>
                        )}
                      </div>
                    );
                  })}
                  <Button variant="ghost" size="sm" onClick={() => update((d) => { d.products[pi].batches.push(emptyBatch()); return d; })}>
                    <Plus size={16} aria-hidden /> Add another price band
                  </Button>
                </fieldset>

                <div className="border-t border-line pt-4">
                  <Field id={`products.${pi}.dipVolume`} label={<span className="inline-flex items-center gap-1.5"><Droplet size={15} className="text-tycoon-red" aria-hidden />Closing tank dip</span>}
                    error={err(`products.${pi}.dipVolume`)} hint="Litres in the tank at close. Required (enter 0 if empty).">
                    <NumberInput id={`products.${pi}.dipVolume`} data-field={`products.${pi}.dipVolume`} error={err(`products.${pi}.dipVolume`)} suffix="L"
                      value={prod.dipVolume} placeholder="Litres in tank"
                      onChange={(e) => { const v = e.target.value; update((d) => { d.products[pi].dipVolume = v; return d; }); clearError(`products.${pi}.dipVolume`); }} />
                  </Field>
                </div>
              </div>
            </Card>
          );
        })}

        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line bg-canvas/60 px-4 py-3 sm:px-5">
            <Wallet size={18} className="text-tycoon-red" aria-hidden />
            <h2 className="font-bold">Expenses</h2>
          </div>
          <ul className="divide-y divide-line">
            {draft.expenses.map((exp, ei) => (
              <li key={exp.type} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_10rem] sm:px-5 xl:grid-cols-[11rem_10rem_minmax(0,1fr)] xl:items-start">
                <label htmlFor={`expenses.${ei}.amount`} className="pt-3 text-sm font-semibold text-ink">{exp.type}</label>
                <div>
                  <NumberInput id={`expenses.${ei}.amount`} data-field={`expenses.${ei}.amount`} prefix="₦" value={exp.amount} placeholder="0" aria-label={`${exp.type} amount`}
                    error={err(`expenses.${ei}.amount`)}
                    onChange={(e) => { const v = e.target.value; update((d) => { d.expenses[ei].amount = v; return d; }); clearError(`expenses.${ei}.amount`); }} />
                </div>
                <div className="sm:col-span-2 xl:col-span-1">
                  <input
                    id={`expenses.${ei}.description`}
                    data-field={`expenses.${ei}.description`}
                    type="text"
                    value={exp.description}
                    maxLength={500}
                    aria-label={`${exp.type} note`}
                    aria-invalid={err(`expenses.${ei}.description`) ? true : undefined}
                    placeholder={exp.type === 'Others' ? 'What was it for? (required)' : 'Note (optional)'}
                    onChange={(e) => { const v = e.target.value; update((d) => { d.expenses[ei].description = v; return d; }); clearError(`expenses.${ei}.description`); }}
                    className={inputClass}
                  />
                  {err(`expenses.${ei}.description`) && <p role="alert" className="mt-1.5 text-sm font-medium text-alert-red">{err(`expenses.${ei}.description`)}</p>}
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line bg-canvas/60 px-4 py-3 sm:px-5">
            <Banknote size={18} className="text-tycoon-red" aria-hidden />
            <h2 className="font-bold">Remittance</h2>
          </div>
          <div className="grid grid-cols-1 gap-4 p-4 xs:grid-cols-2 sm:p-5">
            <Field id="pos" label="POS to account" error={err('pos')}>
              <NumberInput id="pos" data-field="pos" prefix="₦" value={draft.pos} placeholder="0" error={err('pos')} onChange={(e) => { const v = e.target.value; update((d) => ({ ...d, pos: v })); clearError('pos'); }} />
            </Field>
            <Field id="cash" label="Cash to bank" error={err('cash')}>
              <NumberInput id="cash" data-field="cash" prefix="₦" value={draft.cash} placeholder="0" error={err('cash')} onChange={(e) => { const v = e.target.value; update((d) => ({ ...d, cash: v })); clearError('cash'); }} />
            </Field>
          </div>
        </Card>
      </div>

      {/* Summary: sticky beside the form on wide screens, pinned above the tab bar on phones. */}
      <aside aria-label="Totals" className="lg:sticky lg:top-8 spanned:sticky spanned:top-20">
        <Card className="hidden p-5 lg:block spanned:block">
          <h2 className="mb-4 font-bold">Summary for {formatDate(draft.date)}</h2>
          <dl className="space-y-2 text-sm">
            <Row label="Total sales" value={naira(totals.sales)} />
            <Row label="Expenses" value={`− ${naira(totals.expenses)}`} />
            <Row label="POS to account" value={`− ${naira(totals.pos)}`} />
            <Row label="Cash to bank" value={`− ${naira(totals.cash)}`} />
            <div className="border-t border-line pt-2">
              <Row strong label="Balance due" value={naira(totals.balanceDue)} tone={Math.abs(totals.balanceDue) < 1 ? 'good' : totals.balanceDue > 0 ? 'bad' : undefined} />
            </div>
          </dl>
          <Button type="submit" size="lg" full className="mt-5" disabled={submitting}>
            <Send size={18} aria-hidden /> {submitting ? 'Sending…' : 'Submit End-of-Day log'}
          </Button>
        </Card>
      </aside>

      <div className="fixed inset-x-0 bottom-[calc(var(--app-bottom-nav)+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:bottom-0 md:left-20 lg:hidden spanned:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1 text-xs text-ink-muted">
            <span className="block">Sales <span className="figure font-semibold text-ink">{naira(totals.sales, { compact: true })}</span></span>
            <span className="block">Balance due <span className={cx('figure font-semibold', totals.balanceDue > 0 ? 'text-alert-red' : 'text-ink')}>{naira(totals.balanceDue, { compact: true })}</span></span>
          </div>
          <Button type="submit" size="lg" disabled={submitting} className="shrink-0">
            <Send size={18} aria-hidden /> {submitting ? 'Sending…' : 'Submit'}
          </Button>
        </div>
      </div>
      <div className="h-20 lg:hidden spanned:hidden" aria-hidden />

      <ConfirmSheet
        open={confirmDuplicate}
        onClose={() => setConfirmDuplicate(false)}
        onConfirm={() => submit(true)}
        title="Send a second log for this date?"
        confirmLabel="Send anyway"
        busy={submitting}
      >
        A log for {formatDate(draft.date)} was already submitted. If you send this one too, both are kept and the admin is asked to review them.
        If you picked the wrong date, cancel and change it.
      </ConfirmSheet>
    </form>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'good' | 'bad' }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? 'font-semibold text-ink' : 'text-ink-muted'}>{label}</dt>
      <dd className={cx('figure', strong ? 'text-lg font-bold' : 'font-medium', tone === 'good' && 'text-status-green', tone === 'bad' && 'text-alert-red')}>{value}</dd>
    </div>
  );
}
