import { Fuel } from 'lucide-react';
import type { ProductStockView } from '@/lib/types';
import { daysLeft, litres } from '@/lib/format';
import { StatusPill, cx, statusMeta } from './primitives';

/**
 * Stock shown as a tank gauge (architecture doc, Section 9: "urgency reads as a gauge,
 * not a badge"). Fill = how full the tank is; the label says days left; the pill says
 * Red/Yellow/Green in words.
 */
export function TankGauge({ product, compact = false }: { product: ProductStockView; compact?: boolean }) {
  const meta = statusMeta(product.status);
  const pct = Math.round(product.fill * 100);
  const deficit = product.stock < 0;

  return (
    <div className={cx('flex min-w-0 items-stretch gap-4 rounded-2xl border border-line bg-surface', compact ? 'p-3' : 'p-4')}>
      <div
        role="meter"
        aria-label={`${product.productName} tank level`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct}% full, ${product.status}`}
        className={cx('relative shrink-0 overflow-hidden rounded-lg border-2 border-ink/15 bg-canvas', compact ? 'h-16 w-8' : 'h-24 w-11')}
      >
        <div className={cx('absolute inset-x-0 bottom-0 transition-[height] duration-500', meta.fill)} style={{ height: `${Math.max(pct, product.stock > 0 ? 3 : 0)}%` }} />
        {[25, 50, 75].map((t) => <div key={t} className="absolute inset-x-0 border-t border-ink/10" style={{ bottom: `${t}%` }} />)}
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink">
            <Fuel size={16} className="shrink-0 text-ink-muted" aria-hidden />
            <span className="truncate">{product.productName}</span>
          </span>
          <StatusPill status={product.status} critical={product.critical} />
        </div>
        <div className={cx('figure font-bold leading-none', compact ? 'text-xl' : 'text-2xl xs:text-3xl', deficit ? 'text-alert-red' : 'text-ink')}>
          {litres(product.stock)}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-muted">
          <span className={cx(product.statusByDays !== 'Green' && meta.text, 'font-medium')}>{deficit ? 'Stock deficit, check records' : daysLeft(product.daysRemaining)}</span>
          <span className={cx('figure', product.statusByFill !== 'Green' && product.statusByFill === product.status && meta.text, product.statusByFill !== 'Green' && 'font-medium')}>{pct}% of {litres(product.capacity, { compact: true })}</span>
        </div>
      </div>
    </div>
  );
}
