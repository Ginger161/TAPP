'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ChevronRight, ClipboardX, Copy, Droplets, Fuel, Pencil, Store, Truck, UserRound, Wallet } from 'lucide-react';
import type { OverviewData, PendingSupplyView, StationCard } from '@/lib/types';
import { ButtonLink, EmptyState, PageHeader, SectionTitle, StatTile, StatusPill, cx, statusMeta } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';
import { SupplyForm } from '@/components/SupplyForm';
import { LiveRefresh } from '@/components/LiveRefresh';
import { addDays, formatDate } from '@/lib/dates';
import { daysLeft, litres, naira } from '@/lib/format';

/** Admin and viewer home: every station, most urgent first. */
export function StationsOverview({ data, basePath, preview = false }: { data: OverviewData; basePath: '/admin' | '/viewer'; preview?: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<PendingSupplyView | null>(null);
  const yesterday = addDays(data.today, -1);
  const missingEod = data.stations.filter((s) => !s.lastEodDate || s.lastEodDate < yesterday);

  return (
    <div className="space-y-7">
      {!preview && <LiveRefresh channel={`overview-${basePath}`} tables={['supply_transactions', 'sales_transactions', 'daily_remittance']} />}

      <PageHeader
        title="Stations"
        subtitle={`Today, ${formatDate(data.today)}. Most urgent first.`}
        actions={data.canSupply ? <ButtonLink href={`${basePath}/supplies/new`}><Truck size={16} aria-hidden /> Send supply</ButtonLink> : undefined}
      />

      <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Stations in Red" icon={AlertTriangle} tone={data.kpi.stationsRed ? 'bad' : 'good'} value={`${data.kpi.stationsRed} of ${data.kpi.stationsTotal}`} />
        <StatTile label="Litres sold today" icon={Droplets} value={litres(data.kpi.litresToday, { compact: true })} hint={litres(data.kpi.litresToday)} />
        <StatTile label="Sales today" icon={Wallet} value={naira(data.kpi.revenueToday, { compact: true })} hint={naira(data.kpi.revenueToday)} />
        <StatTile label="Deliveries pending" icon={Truck} value={litres(data.kpi.pendingLitres, { compact: true })} hint={`${data.pendingSupplies.length} waiting for acceptance`} />
      </div>

      {(missingEod.length > 0 || data.duplicateEods.length > 0) && (
        <section aria-labelledby="attention-title">
          <SectionTitle><span id="attention-title">Needs attention</span></SectionTitle>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {missingEod.map((s) => (
              <AttentionItem key={`m-${s.id}`} href={`${basePath}/stations/${s.id}`} icon={ClipboardX}
                text={<><strong>{s.name}</strong> has no EOD log for {formatDate(yesterday)}{s.lastEodDate ? ` (last: ${formatDate(s.lastEodDate)})` : ''}.</>} />
            ))}
            {data.duplicateEods.map((d) => (
              <AttentionItem key={`d-${d.id}`} href={`${basePath}/stations/${d.stationId}`} icon={Copy}
                text={<><strong>{d.stationName}</strong> sent a second EOD log for {formatDate(d.date)}. Review both.</>} />
            ))}
          </ul>
        </section>
      )}

      <div className="split-panes wide-left">
        <section aria-labelledby="stations-title">
          <SectionTitle><span id="stations-title">All stations</span></SectionTitle>
          {data.stations.length === 0 ? (
            <EmptyState icon={Store} title="No stations yet">Stations are added in the database during onboarding.</EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {data.stations.map((s) => <StationTile key={s.id} station={s} href={`${basePath}/stations/${s.id}`} />)}
            </ul>
          )}
        </section>

        <section aria-labelledby="pending-title">
          <SectionTitle><span id="pending-title">Deliveries waiting</span></SectionTitle>
          {data.pendingSupplies.length === 0 ? (
            <EmptyState icon={Truck} title="Nothing in transit">Supplies you send appear here until the station accepts them.</EmptyState>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {data.pendingSupplies.map((p) => (
                <li key={p.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.stationName}</p>
                    <p className="text-sm text-ink-muted">
                      <span className="figure">{litres(p.litres)}</span> {p.productName} · <span className="figure">{naira(p.costPerLitre)}</span>/L · {formatDate(p.date)}
                    </p>
                  </div>
                  {data.canSupply && (
                    <button type="button" onClick={() => setEditing(p)} aria-label={`Edit supply to ${p.stationName}`}
                      className="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-canvas hover:text-ink">
                      <Pencil size={18} aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Edit pending supply" description="Fix a typo before the station accepts it.">
        {editing && (
          <SupplyForm
            stations={[]}
            products={[]}
            editing={{ id: editing.id, stationName: editing.stationName, productName: editing.productName, litres: editing.litres, costPerLitre: editing.costPerLitre }}
            onDone={() => { setEditing(null); router.refresh(); }}
          />
        )}
      </Sheet>
    </div>
  );
}

function AttentionItem({ href, icon: Icon, text }: { href: string; icon: typeof Copy; text: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-14 items-center gap-3 rounded-2xl border border-status-yellow/30 bg-status-yellow-soft px-4 py-3 text-sm hover:brightness-[0.98]">
        <Icon size={18} className="shrink-0 text-status-yellow" aria-hidden />
        <span className="min-w-0 flex-1">{text}</span>
        <ChevronRight size={16} className="shrink-0 text-ink-muted" aria-hidden />
      </Link>
    </li>
  );
}

function StationTile({ station, href }: { station: StationCard; href: string }) {
  const meta = statusMeta(station.status);
  return (
    <li>
      <Link href={href} className={cx('group block h-full rounded-2xl border bg-surface p-4 transition-shadow hover:shadow-md', station.status === 'Red' ? 'border-alert-red/40' : 'border-line')}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-bold group-hover:text-tycoon-red">{station.name}</p>
            <p className="flex items-center gap-1 text-sm text-ink-muted"><UserRound size={14} aria-hidden /> {station.managerName ?? 'No manager assigned'}</p>
          </div>
          <StatusPill status={station.status} critical={station.products.some((p) => p.critical)} />
        </div>
        <ul className="space-y-2.5">
          {station.products.map((p) => {
            const m = statusMeta(p.status);
            return (
              <li key={p.productId}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5 font-medium"><Fuel size={14} className="shrink-0 text-ink-muted" aria-hidden /><span className="truncate">{p.productName}</span></span>
                  <span className="figure shrink-0 font-semibold">{litres(p.stock)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-canvas" aria-hidden>
                  <div className={cx('h-full rounded-full', m.fill)} style={{ width: `${Math.max(2, Math.round(p.fill * 100))}%` }} />
                </div>
                <p className={cx('mt-0.5 text-xs', p.status === 'Green' ? 'text-ink-muted' : m.text)}>{p.stock < 0 ? 'Stock deficit' : daysLeft(p.daysRemaining)}
                  {p.stock >= 0 && p.statusByFill !== 'Green' && p.statusByFill === p.status && p.statusByDays !== p.status && ` · tank ${Math.round(p.fill * 100)}% full`}
                  {' · '}{p.status}</p>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-ink-muted">
          <span>Last EOD: {station.lastEodDate ? formatDate(station.lastEodDate) : 'none yet'}</span>
          {station.pendingSupplies > 0 && <span className="font-semibold text-ink">{station.pendingSupplies} delivery pending</span>}
          <span className={cx('sr-only')}>Status {meta.label}</span>
        </div>
      </Link>
    </li>
  );
}
