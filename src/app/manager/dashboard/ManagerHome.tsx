import Link from 'next/link';
import { CheckCircle2, ChevronRight, FileText, Package, TrendingUp, Truck, Wallet, Scale } from 'lucide-react';
import type { ManagerDashboardData } from '@/lib/types';
import { ButtonLink, Card, SectionTitle, StatTile, cx } from '@/components/ui/primitives';
import { TankGauge } from '@/components/ui/TankGauge';
import SalesChart from '@/components/SalesChart';
import { LiveRefresh } from '@/components/LiveRefresh';
import { formatDate } from '@/lib/dates';
import { litres, naira } from '@/lib/format';

export function ManagerHome({ data, preview = false }: { data: ManagerDashboardData; preview?: boolean }) {
  const pending = data.pendingSupplies;
  const p = data.monthProfit;
  return (
    <div className="space-y-6">
      {!preview && <LiveRefresh channel="manager-home" tables={['supply_transactions', 'sales_transactions', 'daily_remittance']} />}

      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{data.stationName}</h1>
        <p className="text-sm text-ink-muted">Today, {formatDate(data.today)}</p>
      </div>

      {/* Primary action: today's log. Biggest thing on screen, per the spec. */}
      {data.todaysLog.submitted ? (
        <Card className="flex items-center gap-3 border-status-green/30 bg-status-green-soft p-4">
          <CheckCircle2 className="shrink-0 text-status-green" size={24} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-status-green">Today&apos;s End-of-Day log is in</p>
            <p className="text-sm text-ink-soft">Thanks. Corrections go through the admin.</p>
          </div>
        </Card>
      ) : (
        <Card className="flex flex-col gap-3 border-tycoon-red/20 p-4 xs:flex-row xs:items-center">
          <FileText className="hidden shrink-0 text-tycoon-red xs:block" size={28} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Today&apos;s End-of-Day log is due</p>
            <p className="text-sm text-ink-muted">Sales, tank dips, expenses and remittance, in one form.</p>
          </div>
          <ButtonLink href="/manager/eod" size="lg" className="w-full xs:w-auto">Start EOD log</ButtonLink>
        </Card>
      )}

      {pending.length > 0 && (
        <Link
          href="/manager/supplies"
          className="flex items-center gap-3 rounded-2xl bg-tycoon-charcoal p-4 text-white shadow-sm transition-colors hover:bg-ink"
        >
          <Truck className="shrink-0" size={24} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{pending.length === 1 ? '1 delivery waiting for you' : `${pending.length} deliveries waiting for you`}</p>
            <p className="truncate text-sm text-white/75">
              {pending.map((s) => `${litres(s.litres)} ${s.productName}`).join(' · ')}
            </p>
          </div>
          <span className="flex items-center gap-1 text-sm font-semibold">Review <ChevronRight size={18} aria-hidden /></span>
        </Link>
      )}

      <section aria-labelledby="stock-title">
        <SectionTitle><span id="stock-title">Stock in the tanks</span></SectionTitle>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.stock.map((prod) => <TankGauge key={prod.productId} product={prod} />)}
        </div>
      </section>

      <div className="split-panes wide-left">
        <section aria-labelledby="trend-title">
          <Card className="p-4 sm:p-5">
            <SectionTitle><span id="trend-title">Litres sold, last 7 days</span></SectionTitle>
            <SalesChart data={data.trend} />
          </Card>
        </section>

        <section aria-labelledby="month-title">
          <SectionTitle><span id="month-title">This month so far</span></SectionTitle>
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
            <StatTile label="Sales" icon={TrendingUp} value={naira(p.revenue, { compact: true })} hint={naira(p.revenue)} />
            <StatTile label="Cost of fuel sold" icon={Package} value={naira(p.cogs, { compact: true })} hint="Litres sold × average cost" />
            <StatTile label="Expenses" icon={Wallet} value={naira(p.expenses, { compact: true })} hint={naira(p.expenses)} />
            <StatTile label="Net profit" icon={Scale} tone={p.netProfit >= 0 ? 'good' : 'bad'} value={naira(p.netProfit, { compact: true })} hint={naira(p.netProfit)} />
          </div>
          {data.lastRemittance && (
            <p className={cx('mt-3 text-sm', data.lastRemittance.balanceDue > 0 ? 'text-alert-red' : 'text-ink-muted')}>
              Last log ({formatDate(data.lastRemittance.date)}): balance due {naira(data.lastRemittance.balanceDue)}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
