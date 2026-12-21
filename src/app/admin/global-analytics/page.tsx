import Link from 'next/link';
import { ClipboardList } from 'lucide-react';
import { getAuditLog } from '@/app/admin/analytics/auditActions';
import { EmptyState, PageHeader, buttonClass, cx } from '@/components/ui/primitives';
import { formatDateTime } from '@/lib/dates';

export const metadata = { title: 'Activity log' };

const FILTERS = [
  { value: '', label: 'Everything' },
  { value: 'supply_transactions', label: 'Supplies' },
  { value: 'daily_remittance', label: 'EOD logs' },
  { value: 'sales_transactions', label: 'Sale corrections' },
  { value: 'expenses', label: 'Expense corrections' },
  { value: 'users', label: 'Accounts' },
  { value: 'station_assignments', label: 'Assignments' },
];

export default async function ActivityLogPage({ searchParams }: { searchParams: Promise<{ page?: string; type?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const type = FILTERS.some((f) => f.value === sp.type) ? sp.type! : '';
  const { entries, hasMore } = await getAuditLog(page, type);
  const href = (p: number, t = type) => `?${new URLSearchParams({ ...(t ? { type: t } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Activity log" subtitle="Every change made in TAPP, who made it and when. Entries cannot be edited or deleted." />
      <nav aria-label="Filter" className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {FILTERS.map((f) => (
          <Link key={f.value} href={href(1, f.value)} aria-current={type === f.value ? 'page' : undefined}
            className={cx('min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold', type === f.value ? 'border-tycoon-red bg-tycoon-red-soft text-tycoon-red' : 'border-line bg-surface text-ink-muted hover:text-ink')}>
            {f.label}
          </Link>
        ))}
      </nav>
      {entries.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Nothing logged yet" />
      ) : (
        <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-baseline sm:gap-4">
              <time dateTime={e.at} className="figure shrink-0 text-xs text-ink-muted sm:w-40">{formatDateTime(e.at)}</time>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">{e.action}</p>
                <p className="text-xs text-ink-muted">{e.who}{e.role ? ` · ${e.role}` : ''}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-4 flex justify-between">
        <Link href={href(page - 1)} aria-disabled={page <= 1} className={cx(buttonClass('secondary', 'sm'), page <= 1 && 'pointer-events-none opacity-40')}>Newer</Link>
        <Link href={href(page + 1)} aria-disabled={!hasMore} className={cx(buttonClass('secondary', 'sm'), !hasMore && 'pointer-events-none opacity-40')}>Older</Link>
      </div>
    </div>
  );
}
