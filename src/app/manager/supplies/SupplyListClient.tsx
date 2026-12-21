'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowRightLeft, CheckCircle2, Clock, PackageCheck, Truck, XCircle } from 'lucide-react';
import { acceptSupply, rejectSupply, recordStockTransfer } from '@/app/actions/supplies';
import type { PendingSupplyView } from '@/lib/types';
import { Button, Card, EmptyState, Field, NumberInput, Segmented, Select, cx, inputClass } from '@/components/ui/primitives';
import { ConfirmSheet, Sheet } from '@/components/ui/Sheet';
import { LiveRefresh } from '@/components/LiveRefresh';
import { formatDate } from '@/lib/dates';
import { litres } from '@/lib/format';

export type ReceivedSupply = { id: string; litres: number; supplier: string; date: string; status: 'accepted' | 'rejected'; productName: string };

export default function SupplyListClient({ pending, history, products, preview = false }: {
  pending: PendingSupplyView[]; history: ReceivedSupply[]; products: { id: string; name: string }[]; preview?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'pending' | 'history'>('pending');
  const [accepting, setAccepting] = useState<PendingSupplyView | null>(null);
  const [rejecting, setRejecting] = useState<PendingSupplyView | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  async function decide(kind: 'accept' | 'reject', supply: PendingSupplyView) {
    setBusy(true);
    const res = kind === 'accept'
      ? await acceptSupply({ supplyId: supply.id })
      : await rejectSupply({ supplyId: supply.id, reason: reason.trim() || undefined });
    setBusy(false);
    setAccepting(null);
    setRejecting(null);
    setReason('');
    if (!res.ok) { toast.error(res.error); return; }
    toast.success(kind === 'accept' ? `${litres(supply.litres)} ${supply.productName} added to stock.` : 'Delivery rejected. The sender has been told.');
    router.refresh();
  }

  return (
    <div>
      {!preview && <LiveRefresh channel="manager-supplies" tables={['supply_transactions']} />}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[{ value: 'pending', label: `Waiting (${pending.length})` }, { value: 'history', label: 'History' }]}
        />
        <Button variant="secondary" onClick={() => setTransferOpen(true)}>
          <ArrowRightLeft size={16} aria-hidden /> Record a transfer out
        </Button>
      </div>

      {tab === 'pending' ? (
        pending.length === 0 ? (
          <EmptyState icon={PackageCheck} title="No deliveries waiting">When admin sends fuel to your station it will appear here for you to accept.</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pending.map((s) => (
              <Card as="li" key={s.id} className="flex flex-col gap-4 p-4">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-status-yellow-soft text-status-yellow"><Clock size={20} aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="figure text-2xl font-bold">{litres(s.litres)}</p>
                    <p className="font-semibold">{s.productName}</p>
                    <p className="text-sm text-ink-muted">From {s.supplier || 'supplier not given'} · sent {formatDate(s.date)}</p>
                  </div>
                </div>
                <div className="mt-auto grid grid-cols-2 gap-2">
                  <Button variant="danger" onClick={() => setRejecting(s)}><XCircle size={16} aria-hidden /> Reject</Button>
                  <Button onClick={() => setAccepting(s)}><CheckCircle2 size={16} aria-hidden /> Accept</Button>
                </div>
              </Card>
            ))}
          </ul>
        )
      ) : history.length === 0 ? (
        <EmptyState icon={Truck} title="No past deliveries yet" />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {history.map((h) => (
            <li key={h.id} className="flex items-center gap-3 p-4">
              <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', h.status === 'accepted' ? 'bg-status-green-soft text-status-green' : 'bg-alert-red-soft text-alert-red')}>
                {h.status === 'accepted' ? <CheckCircle2 size={18} aria-hidden /> : <XCircle size={18} aria-hidden />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold"><span className="figure">{litres(h.litres)}</span> {h.productName}</p>
                <p className="truncate text-sm text-ink-muted">{h.supplier || 'Supplier not given'} · {formatDate(h.date)}</p>
              </div>
              <span className={cx('text-sm font-semibold capitalize', h.status === 'accepted' ? 'text-status-green' : 'text-alert-red')}>{h.status}</span>
            </li>
          ))}
        </ul>
      )}

      <ConfirmSheet
        open={!!accepting}
        onClose={() => setAccepting(null)}
        onConfirm={() => accepting && decide('accept', accepting)}
        title="Accept this delivery?"
        confirmLabel="Yes, add to stock"
        busy={busy}
      >
        {accepting && <>Confirm that <strong className="figure">{litres(accepting.litres)}</strong> of <strong>{accepting.productName}</strong> has been fully offloaded into your tank. Stock goes up as soon as you accept.</>}
      </ConfirmSheet>

      <Sheet open={!!rejecting} onClose={() => { setRejecting(null); setReason(''); }} title="Reject this delivery?">
        {rejecting && (
          <form onSubmit={(e) => { e.preventDefault(); decide('reject', rejecting); }} className="space-y-4">
            <p className="text-sm text-ink-soft">
              <strong className="figure">{litres(rejecting.litres)}</strong> of <strong>{rejecting.productName}</strong> will not be added to stock. The admin who sent it will be told.
            </p>
            <Field id="reject-reason" label="Reason (helps the admin)" hint="For example: short delivery, wrong product, contaminated.">
              <textarea id="reject-reason" value={reason} maxLength={300} rows={3} onChange={(e) => setReason(e.target.value)} className={cx(inputClass, 'py-3')} />
            </Field>
            <div className="flex flex-col-reverse gap-2 xs:flex-row xs:justify-end">
              <Button variant="secondary" onClick={() => { setRejecting(null); setReason(''); }}>Keep it pending</Button>
              <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-alert-red px-4 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Rejecting…' : 'Reject delivery'}
              </button>
            </div>
          </form>
        )}
      </Sheet>

      <TransferSheet open={transferOpen} onClose={() => setTransferOpen(false)} products={products} onDone={() => router.refresh()} />
    </div>
  );
}

function TransferSheet({ open, onClose, products, onDone }: { open: boolean; onClose: () => void; products: { id: string; name: string }[]; onDone: () => void }) {
  const blank = { productId: products[0]?.id ?? '', litres: '', destination: '', managerInCharge: '', comment: '' };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await recordStockTransfer({ ...form, litres: Number(form.litres.replace(/,/g, '')) });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success('Transfer recorded.');
    setForm(blank);
    setErrors({});
    onClose();
    onDone();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Record a transfer out" description="Fuel moved from your station to another site.">
      <form onSubmit={save} className="space-y-4">
        <Field id="t-product" label="Product" error={errors.productId}>
          <Select id="t-product" value={form.productId} onChange={set('productId')} options={products.map((p) => ({ value: p.id, label: p.name }))} />
        </Field>
        <Field id="t-litres" label="Litres moved" error={errors.litres}>
          <NumberInput id="t-litres" suffix="L" value={form.litres} onChange={set('litres')} error={errors.litres} />
        </Field>
        <Field id="t-dest" label="Taken to" error={errors.destination}>
          <input id="t-dest" className={inputClass} value={form.destination} onChange={set('destination')} maxLength={120} />
        </Field>
        <Field id="t-who" label="Received by" error={errors.managerInCharge}>
          <input id="t-who" className={inputClass} value={form.managerInCharge} onChange={set('managerInCharge')} maxLength={120} />
        </Field>
        <Field id="t-note" label="Note" hint="Optional">
          <textarea id="t-note" rows={2} className={cx(inputClass, 'py-3')} value={form.comment} onChange={set('comment')} maxLength={500} />
        </Field>
        <Button type="submit" full size="lg" disabled={busy}>{busy ? 'Saving…' : 'Save transfer'}</Button>
      </form>
    </Sheet>
  );
}
