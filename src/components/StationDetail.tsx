'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowLeft, CheckCircle2, History, Package, Pencil, Scale, TrendingUp, Truck, Wallet, ReceiptText } from 'lucide-react';
import type { LedgerDay, StationDetailData } from '@/lib/types';
import { TIMEFRAMES, TIMEFRAME_LABELS, type Timeframe } from '@/lib/timeframe';
import { Button, Card, EmptyState, Field, NumberInput, Segmented, SectionTitle, StatTile, StatusPill, cx, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { TankGauge } from '@/components/ui/TankGauge';
import SalesChart from '@/components/SalesChart';
import { LiveRefresh } from '@/components/LiveRefresh';
import { acceptSupply } from '@/app/actions/supplies';
import { correctRecord } from '@/app/actions/corrections';
import { formatDate, formatDateTime } from '@/lib/dates';
import { litres, naira } from '@/lib/format';
import { parseNumberInput } from '@/lib/eod';

type Correction = { kind: 'sale' | 'expense'; id: string; label: string; current: number };

export function StationDetail({ data, basePath, canCorrect, preview = false }: {
  data: StationDetailData; basePath: '/admin' | '/viewer'; canCorrect: boolean; preview?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [loadingTf, startTf] = useTransition();
  const [accepting, setAccepting] = useState<StationDetailData['pendingSupplies'][number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const p = data.profit;

  function setTimeframe(tf: Timeframe) {
    const q = new URLSearchParams(params?.toString());
    q.set('tf', tf);
    startTf(() => router.replace(`${pathname}?${q.toString()}`, { scroll: false }));
  }

  async function confirmAccept() {
    if (!accepting) return;
    setBusy(true);
    const res = await acceptSupply({ supplyId: accepting.id });
    setBusy(false);
    setAccepting(null);
    if (res.ok) { toast.success('Supply accepted on behalf of the station.'); router.refresh(); } else toast.error(res.error);
  }

  return (
    <div className="space-y-7">
      {!preview && <LiveRefresh channel={`station-${data.station.id}`} tables={['supply_transactions', 'sales_transactions', 'expenses']} filter={`station_id=eq.${data.station.id}`} />}

      <div>
        <Link href={`${basePath}/dashboard`} className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink-muted hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> All stations
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{data.station.name}</h1>
          <StatusPill status={data.status} critical={data.stock.some((s) => s.critical)} />
        </div>
        {data.station.location && <p className="text-sm text-ink-muted">{data.station.location}</p>}
      </div>

      <section aria-labelledby="stock-title">
        <SectionTitle><span id="stock-title">Stock in the tanks</span></SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.stock.map((s) => <TankGauge key={s.productId} product={s} />)}
        </div>
      </section>

      {data.pendingSupplies.length > 0 && (
        <section aria-labelledby="pending-title">
          <SectionTitle><span id="pending-title">Deliveries waiting for the station</span></SectionTitle>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {data.pendingSupplies.map((s) => (
              <Card as="li" key={s.id} className="flex items-center gap-3 p-4">
                <Truck size={20} className="shrink-0 text-status-yellow" aria-hidden />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold"><span className="figure">{litres(s.litres)}</span> {s.productName}</p>
                  <p className="text-ink-muted">{s.supplier || 'Supplier not given'} · {formatDate(s.date)}</p>
                </div>
                {canCorrect && <Button size="sm" variant="secondary" onClick={() => setAccepting(s)}><CheckCircle2 size={16} aria-hidden /> Accept</Button>}
              </Card>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="money-title" className={cx('transition-opacity', loadingTf && 'opacity-60')} aria-busy={loadingTf}>
        <SectionTitle aside={
          <Segmented label="Period" value={data.timeframe} onChange={setTimeframe}
            options={TIMEFRAMES.map((t) => ({ value: t, label: t }))} />
        }>
          <span id="money-title">Money, {TIMEFRAME_LABELS[data.timeframe].toLowerCase()}</span>
        </SectionTitle>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Sales" icon={TrendingUp} value={naira(p.revenue, { compact: true })} hint={naira(p.revenue)} />
          <StatTile label="Cost of fuel sold" icon={Package} value={naira(p.cogs, { compact: true })} hint="Litres sold × average cost" />
          <StatTile label="Expenses" icon={Wallet} value={naira(p.expenses, { compact: true })} hint={naira(p.expenses)} />
          <StatTile label="Net profit" icon={Scale} tone={p.netProfit >= 0 ? 'good' : 'bad'} value={naira(p.netProfit, { compact: true })} hint={`Gross ${naira(p.grossProfit, { compact: true })}`} />
        </div>
        <Card className="mt-3 p-4 sm:p-5">
          <h3 className="mb-3 text-sm font-semibold text-ink-muted">Litres sold</h3>
          <SalesChart data={data.trend} />
        </Card>
      </section>

      <div className="split-panes wide-left">
        <section aria-labelledby="ledger-title">
          <SectionTitle><span id="ledger-title">Daily records, last 30 days</span></SectionTitle>
          {data.ledger.length === 0 ? (
            <EmptyState icon={History} title="No records in the last 30 days" />
          ) : (
            <div className="space-y-2">
              {data.ledger.map((day, i) => <LedgerDayCard key={day.date} day={day} open={i === 0} canCorrect={canCorrect} onCorrect={setCorrection} />)}
            </div>
          )}
        </section>

        <section aria-labelledby="remit-title">
          <SectionTitle><span id="remit-title">Latest remittance</span></SectionTitle>
          {data.lastRemittance ? (
            <Card className="p-5">
              <p className="mb-3 text-sm text-ink-muted">EOD log for {formatDate(data.lastRemittance.date)}{data.lastRemittance.duplicate && <span className="ml-2 rounded-full bg-status-yellow-soft px-2 py-0.5 text-xs font-semibold text-status-yellow">Second log for this date</span>}</p>
              <dl className="space-y-2 text-sm">
                {([
                  ['Total sales', naira(data.lastRemittance.grossRevenue)],
                  ['Expenses', `− ${naira(data.lastRemittance.expenses)}`],
                  ['POS to account', `− ${naira(data.lastRemittance.pos)}`],
                  ['Cash to bank', `− ${naira(data.lastRemittance.cash)}`],
                ] as const).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3"><dt className="text-ink-muted">{k}</dt><dd className="figure font-medium">{v}</dd></div>
                ))}
                <div className="flex justify-between gap-3 border-t border-line pt-2">
                  <dt className="font-semibold">Balance due</dt>
                  <dd className={cx('figure text-lg font-bold', data.lastRemittance.balanceDue > 0 && 'text-alert-red')}>{naira(data.lastRemittance.balanceDue)}</dd>
                </div>
              </dl>
            </Card>
          ) : (
            <EmptyState icon={ReceiptText} title="No EOD logs yet" />
          )}
        </section>
      </div>

      <ConfirmSheet open={!!accepting} onClose={() => setAccepting(null)} onConfirm={confirmAccept} busy={busy}
        title="Accept on the station's behalf?" confirmLabel="Accept delivery">
        Only do this if the manager cannot, and you have confirmed the fuel was offloaded. It is recorded in the audit log under your name.
      </ConfirmSheet>

      <CorrectionSheet correction={correction} onClose={() => setCorrection(null)} onDone={() => { setCorrection(null); router.refresh(); }} />
    </div>
  );
}

function LedgerDayCard({ day, open, canCorrect, onCorrect }: { day: LedgerDay; open: boolean; canCorrect: boolean; onCorrect: (c: Correction) => void }) {
  return (
    <details open={open} className="group rounded-2xl border border-line bg-surface">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-semibold">{formatDate(day.date)}</span>
        <span className="ml-auto flex flex-wrap justify-end gap-x-3 text-xs text-ink-muted">
          <span>Sales <span className="figure font-semibold text-ink">{naira(day.salesTotal, { compact: true })}</span></span>
          <span>Expenses <span className="figure font-semibold text-ink">{naira(day.expensesTotal, { compact: true })}</span></span>
        </span>
        <svg className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div className="space-y-3 border-t border-line px-4 py-3">
        {day.sales.length > 0 && (
          <ul className="space-y-1">
            {day.sales.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-canvas">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{s.productName}: <span className="figure">{litres(s.litres)}</span> at <span className="figure">{naira(s.pricePerLitre)}</span>/L</p>
                  <p className="text-xs text-ink-muted">Sent {formatDateTime(s.createdAt)}
                    {s.edited && <> · <span className="text-status-yellow">corrected by {s.edited.by ?? 'admin'}{s.edited.originalLitres != null && ` (was ${litres(s.edited.originalLitres)})`}</span></>}
                  </p>
                </div>
                <span className="figure text-sm font-semibold">{naira(s.total)}</span>
                {canCorrect && (
                  <button type="button" aria-label={`Correct ${s.productName} sale on ${formatDate(s.date)}`}
                    onClick={() => onCorrect({ kind: 'sale', id: s.id, label: `${s.productName} sale on ${formatDate(s.date)}`, current: s.litres })}
                    className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface hover:text-tycoon-red"><Pencil size={16} aria-hidden /></button>
                )}
              </li>
            ))}
          </ul>
        )}
        {day.expenses.length > 0 && (
          <ul className="space-y-1 border-t border-line pt-3">
            {day.expenses.map((e) => (
              <li key={e.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-canvas">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{e.type}</p>
                  <p className="truncate text-xs text-ink-muted">{e.description || 'No note'}
                    {e.edited && <> · <span className="text-status-yellow">corrected by {e.edited.by ?? 'admin'}{e.edited.originalAmount != null && ` (was ${naira(e.edited.originalAmount)})`}</span></>}
                  </p>
                </div>
                <span className="figure text-sm font-semibold text-alert-red">− {naira(e.amount)}</span>
                {canCorrect && (
                  <button type="button" aria-label={`Correct ${e.type} expense on ${formatDate(e.date)}`}
                    onClick={() => onCorrect({ kind: 'expense', id: e.id, label: `${e.type} expense on ${formatDate(e.date)}`, current: e.amount })}
                    className="grid size-10 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface hover:text-tycoon-red"><Pencil size={16} aria-hidden /></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

function CorrectionSheet({ correction, onClose, onDone }: { correction: Correction | null; onClose: () => void; onDone: () => void }) {
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (correction && correction.id !== lastId) {
    setLastId(correction.id);
    setValue(String(correction.current));
    setReason('');
    setErrors({});
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!correction) return;
    setBusy(true);
    const res = await correctRecord({ kind: correction.kind, recordId: correction.id, newValue: parseNumberInput(value) ?? NaN, reason });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success('Correction saved. The original is kept in the audit log.');
    onDone();
  }

  const isSale = correction?.kind === 'sale';
  return (
    <Sheet open={!!correction} onClose={onClose} title="Correct a record" description={correction?.label}>
      <form onSubmit={save} className="space-y-4">
        <Field id="c-value" label={isSale ? 'Correct litres' : 'Correct amount'} error={errors.newValue}
          hint={correction ? `Currently ${isSale ? litres(correction.current) : naira(correction.current)}.${isSale ? ' The sale total is recalculated at the same price.' : ''}` : undefined}>
          <NumberInput id="c-value" value={value} onChange={(e) => setValue(e.target.value)} error={errors.newValue} {...(isSale ? { suffix: 'L' } : { prefix: '₦' })} />
        </Field>
        <Field id="c-reason" label="Reason" error={errors.reason} hint="Kept in the audit log, e.g. 'Manager confirmed meter misread'.">
          <textarea id="c-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={cx(inputClass, 'py-3')} aria-invalid={errors.reason ? true : undefined} />
        </Field>
        <Button type="submit" size="lg" full disabled={busy}>{busy ? 'Saving…' : 'Save correction'}</Button>
      </form>
    </Sheet>
  );
}
