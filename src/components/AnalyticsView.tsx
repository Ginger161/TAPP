'use client';

import { useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { Download, Package, Scale, TrendingUp, Wallet } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DateRange, FinancialMetrics, MultiYearSalesData } from '@/app/admin/analytics/actions';
import { exportFinancialReport } from '@/app/admin/analytics/actions';
import { Button, Card, PageHeader, Segmented, SectionTitle, Select, StatTile, cx } from '@/components/ui/primitives';
import { litres, naira } from '@/lib/format';

export type AnalyticsData = {
  stations: { id: string; name: string }[];
  stationId: string;
  range: DateRange;
  financials: FinancialMetrics;
  years: string[];
  availableYears: string[];
  yearly: MultiYearSalesData[];
};

const RANGES: { value: DateRange; label: string }[] = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'MTD', label: 'This month' },
  { value: 'YTD', label: 'This year' },
  { value: 'All Time', label: 'All time' },
];
const LINE_COLOURS = ['#8b0000', '#2b2b2b', '#b7791f', '#1f7a45', '#4a6fa5'];

export function AnalyticsView({ data }: { data: AnalyticsData }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [exporting, setExporting] = useState(false);
  const f = data.financials;

  function setParam(key: string, value: string | null) {
    const q = new URLSearchParams(params?.toString());
    if (value) q.set(key, value); else q.delete(key);
    start(() => router.replace(`${pathname}?${q.toString()}`, { scroll: false }));
  }

  function toggleYear(y: string) {
    const next = data.years.includes(y) ? data.years.filter((x) => x !== y) : [...data.years, y];
    if (next.length) setParam('years', next.sort().reverse().join(','));
  }

  async function download() {
    setExporting(true);
    try {
      const { csv, filename } = await exportFinancialReport(data.range, data.stationId || undefined);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: filename });
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Could not build the report. Try again.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className={cx('space-y-7 transition-opacity', pending && 'opacity-60')} aria-busy={pending}>
      <PageHeader
        title="Analytics"
        subtitle="Profit and sales across stations."
        actions={<Button variant="secondary" onClick={download} disabled={exporting}><Download size={16} aria-hidden /> {exporting ? 'Preparing…' : 'Download CSV'}</Button>}
      />

      <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-end">
        <div className="md:w-72">
          <label htmlFor="a-station" className="mb-1.5 block text-sm font-semibold text-ink-soft">Station</label>
          <Select id="a-station" value={data.stationId} onChange={(e) => setParam('station', e.target.value || null)}
            placeholder="All stations" options={data.stations.map((s) => ({ value: s.id, label: s.name }))} />
        </div>
        <div className="min-w-0 md:ml-auto">
          <span className="mb-1.5 block text-sm font-semibold text-ink-soft">Period</span>
          <Segmented label="Period" value={data.range} onChange={(v) => setParam('range', v)} options={RANGES} />
        </div>
      </Card>

      <section aria-labelledby="pnl-title">
        <SectionTitle><span id="pnl-title">Profit and loss</span></SectionTitle>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Sales" icon={TrendingUp} value={naira(f.grossRevenue, { compact: true })} hint={`${litres(f.litresSold)} sold`} />
          <StatTile label="Cost of fuel sold" icon={Package} value={naira(f.cogs, { compact: true })} hint="Litres sold × average cost" />
          <StatTile label="Expenses" icon={Wallet} value={naira(f.totalExpenses, { compact: true })} hint={naira(f.totalExpenses)} />
          <StatTile label="Net profit" icon={Scale} tone={f.netProfit >= 0 ? 'good' : 'bad'} value={naira(f.netProfit, { compact: true })} hint={naira(f.netProfit)} />
        </div>

        {f.productBreakdown.length > 0 && (
          <Card className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <caption className="sr-only">Profit by product</caption>
              <thead className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-muted">
                <tr><th className="px-4 py-3 font-semibold">Product</th><th className="px-4 py-3 text-right font-semibold">Litres</th><th className="px-4 py-3 text-right font-semibold">Sales</th><th className="px-4 py-3 text-right font-semibold">Cost</th><th className="px-4 py-3 text-right font-semibold">Gross profit</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {f.productBreakdown.map((p) => (
                  <tr key={p.productId}>
                    <th scope="row" className="px-4 py-3 text-left font-semibold">{p.productName}</th>
                    <td className="figure px-4 py-3 text-right">{litres(p.litres)}</td>
                    <td className="figure px-4 py-3 text-right">{naira(p.revenue)}</td>
                    <td className="figure px-4 py-3 text-right">{naira(p.cogs)}</td>
                    <td className={cx('figure px-4 py-3 text-right font-semibold', p.revenue - p.cogs < 0 && 'text-alert-red')}>{naira(p.revenue - p.cogs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <section aria-labelledby="yoy-title">
        <SectionTitle aside={
          <div role="group" aria-label="Years shown" className="flex flex-wrap gap-1.5">
            {data.availableYears.map((y) => (
              <button key={y} type="button" aria-pressed={data.years.includes(y)} onClick={() => toggleYear(y)}
                className={cx('min-h-9 rounded-full border px-3 text-sm font-semibold', data.years.includes(y) ? 'border-tycoon-red bg-tycoon-red-soft text-tycoon-red' : 'border-line text-ink-muted hover:text-ink')}>
                {y}
              </button>
            ))}
          </div>
        }>
          <span id="yoy-title">Litres sold by month, year on year</span>
        </SectionTitle>
        <Card className="p-4 sm:p-5">
          <div className="h-72" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.yearly} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6b6b73' }} axisLine={false} tickLine={false} />
                <YAxis width={48} tick={{ fontSize: 11, fill: '#6b6b73' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => Intl.NumberFormat('en-NG', { notation: 'compact' }).format(v)} />
                <Tooltip formatter={(v) => litres(Number(v))} contentStyle={{ borderRadius: 12, border: '1px solid #e4e4e7', fontSize: 13 }} />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                {data.years.map((y, i) => (
                  <Line key={y} type="monotone" dataKey={y} stroke={LINE_COLOURS[i % LINE_COLOURS.length]} strokeWidth={i === 0 ? 3 : 2} strokeDasharray={i === 0 ? undefined : '5 4'} dot={false} connectNulls={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>Litres sold per month</caption>
            <thead><tr><th>Month</th>{data.years.map((y) => <th key={y}>{y}</th>)}</tr></thead>
            <tbody>{data.yearly.map((row) => <tr key={row.name}><th>{row.name}</th>{data.years.map((y) => <td key={y}>{row[y] == null ? '—' : litres(Number(row[y]))}</td>)}</tr>)}</tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
