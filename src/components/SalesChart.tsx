'use client';

import { ResponsiveContainer, BarChart, CartesianGrid, XAxis, YAxis, Tooltip, Bar } from 'recharts';
import { formatDate } from '@/lib/dates';
import { litres } from '@/lib/format';
import type { TrendPoint } from '@/lib/timeframe';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function tickLabel(key: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return formatDate(key).slice(0, 5);
  if (/^\d{4}-\d{2}$/.test(key)) return `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(2, 4)}`;
  return key;
}

function fullLabel(key: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return formatDate(key);
  if (/^\d{4}-\d{2}$/.test(key)) return `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;
  return key;
}

/** Litres sold per day or month. The table below the chart gives screen readers the same data. */
export default function SalesChart({ data, height = 240 }: { data: TrendPoint[]; height?: number }) {
  const total = data.reduce((s, d) => s + d.volume, 0);
  return (
    <figure className="m-0">
      <div style={{ height }} aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6b6b73' }} axisLine={false} tickLine={false} minTickGap={16} tickFormatter={tickLabel} />
            <YAxis width={48} tick={{ fontSize: 11, fill: '#6b6b73' }} axisLine={false} tickLine={false}
              tickFormatter={(v: number) => Intl.NumberFormat('en-NG', { notation: 'compact' }).format(v)} />
            <Tooltip
              labelFormatter={(l) => fullLabel(String(l))}
              formatter={(v) => [litres(Number(v)), 'Sold']}
              cursor={{ fill: '#f4f4f5' }}
              contentStyle={{ borderRadius: 12, border: '1px solid #e4e4e7', fontSize: 13 }}
            />
            <Bar dataKey="volume" fill="#8b0000" radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        Litres sold: {total.toLocaleString()} L in total.
        <table><tbody>{data.map((d) => <tr key={d.date}><th>{fullLabel(d.date)}</th><td>{litres(d.volume)}</td></tr>)}</tbody></table>
      </figcaption>
    </figure>
  );
}
