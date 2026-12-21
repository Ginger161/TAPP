'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { Send } from 'lucide-react';
import { createSupply, updatePendingSupply } from '@/app/actions/supplies';
import { Button, Field, NumberInput, Select, inputClass } from '@/components/ui/primitives';
import { naira } from '@/lib/format';
import { parseNumberInput } from '@/lib/eod';

type Option = { id: string; name: string };

/**
 * Send fuel to a station (cost entered PER LITRE, total shown live as a check),
 * or edit a pending supply when `editing` is given.
 */
export function SupplyForm({ stations, products, defaultStationId, editing, onDone }: {
  stations: Option[];
  products: Option[];
  defaultStationId?: string;
  editing?: { id: string; stationName: string; productName: string; litres: number; costPerLitre: number };
  onDone?: () => void;
}) {
  const [form, setForm] = useState({
    stationId: defaultStationId ?? '',
    productId: '',
    litres: editing ? String(editing.litres) : '',
    costPerLitre: editing ? String(editing.costPerLitre) : '',
    supplier: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [k]: e.target.value });
    setErrors((e) => { const next = { ...e }; delete next[k]; return next; });
  };

  const litres = parseNumberInput(form.litres) ?? 0;
  const perLitre = parseNumberInput(form.costPerLitre) ?? 0;
  const total = Number.isFinite(litres * perLitre) ? litres * perLitre : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = editing
      ? await updatePendingSupply({ supplyId: editing.id, litres, costPerLitre: perLitre })
      : await createSupply({ stationId: form.stationId, productId: form.productId, litres, costPerLitre: perLitre, supplier: form.supplier });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return;
    }
    toast.success(editing ? 'Supply updated.' : 'Supply sent. The station manager has been asked to accept it.');
    if (!editing) setForm({ stationId: defaultStationId ?? '', productId: '', litres: '', costPerLitre: '', supplier: '' });
    onDone?.();
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {editing ? (
        <p className="rounded-xl bg-canvas p-3 text-sm"><strong>{editing.productName}</strong> to <strong>{editing.stationName}</strong></p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field id="s-station" label="Station" error={errors.stationId}>
            <Select id="s-station" required value={form.stationId} onChange={set('stationId')} placeholder="Choose a station" options={stations.map((s) => ({ value: s.id, label: s.name }))} error={errors.stationId} />
          </Field>
          <Field id="s-product" label="Product" error={errors.productId}>
            <Select id="s-product" required value={form.productId} onChange={set('productId')} placeholder="Choose a product" options={products.map((p) => ({ value: p.id, label: p.name }))} error={errors.productId} />
          </Field>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="s-litres" label="Litres" error={errors.litres}>
          <NumberInput id="s-litres" suffix="L" required value={form.litres} onChange={set('litres')} error={errors.litres} placeholder="e.g. 33,000" />
        </Field>
        <Field id="s-cost" label="Cost per litre" error={errors.costPerLitre} hint="What Tycoon paid per litre, not the delivery total.">
          <NumberInput id="s-cost" prefix="₦" required value={form.costPerLitre} onChange={set('costPerLitre')} error={errors.costPerLitre} placeholder="e.g. 1,150" />
        </Field>
      </div>
      {!editing && (
        <Field id="s-supplier" label="Supplier" error={errors.supplier}>
          <input id="s-supplier" required maxLength={120} className={inputClass} value={form.supplier} onChange={set('supplier')} placeholder="e.g. depot or company name" aria-invalid={errors.supplier ? true : undefined} />
        </Field>
      )}
      <div className="flex items-baseline justify-between rounded-xl border border-line bg-canvas px-4 py-3">
        <span className="text-sm text-ink-muted">Delivery total</span>
        <span className="figure text-lg font-bold">{naira(total)}</span>
      </div>
      <Button type="submit" size="lg" full disabled={busy}>
        <Send size={18} aria-hidden /> {busy ? 'Saving…' : editing ? 'Save changes' : 'Send supply'}
      </Button>
    </form>
  );
}
