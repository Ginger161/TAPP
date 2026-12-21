'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowRightLeft, Crown, MapPin, Plus, Store, UserRound } from 'lucide-react';
import { createUser, reassignManager, toggleViewerSupplyPermission, updateUserRole } from './actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/users';
import type { Role } from '@/lib/types';
import { Button, Card, EmptyState, Field, SectionTitle, Select, cx, inputClass } from '@/components/ui/primitives';
import { Sheet } from '@/components/ui/Sheet';

export type UserRow = { id: string; email: string; role: Role; canSupply: boolean; isSuperAdmin: boolean; stationId: string | null };
type Station = { id: string; name: string };

const ROLE_OPTIONS = [
  { value: 'manager', label: 'Manager' },
  { value: 'viewer', label: 'Viewer' },
  { value: 'admin', label: 'Admin' },
];
const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', manager: 'Manager', viewer: 'Viewer' };

export default function UsersClient({ users, stations, canEdit, selfId }: { users: UserRow[]; stations: Station[]; canEdit: boolean; selfId: string }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState<UserRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const stationName = useMemo(() => new Map(stations.map((s) => [s.id, s.name])), [stations]);
  const managersByStation = useMemo(() => {
    const m = new Map<string, UserRow[]>();
    for (const u of users) if (u.role === 'manager' && u.stationId) m.set(u.stationId, [...(m.get(u.stationId) ?? []), u]);
    return m;
  }, [users]);
  const unassigned = users.filter((u) => u.role === 'manager' && !u.stationId);

  async function run(userId: string, fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusyId(userId);
    const res = await fn();
    setBusyId(null);
    if (res.ok) { toast.success(success); router.refresh(); } else toast.error(res.error ?? 'Something went wrong.');
  }

  return (
    <div className="space-y-8">
      <section aria-labelledby="stations-title">
        <SectionTitle aside={unassigned.length > 0 ? <span className="text-sm text-status-yellow">{unassigned.length} manager{unassigned.length > 1 ? 's' : ''} without a station</span> : undefined}>
          <span id="stations-title">Who runs each station</span>
        </SectionTitle>
        {stations.length === 0 ? <EmptyState icon={Store} title="No stations yet" /> : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {stations.map((s) => {
              const managers = managersByStation.get(s.id) ?? [];
              return (
                <Card as="li" key={s.id} className="p-4">
                  <p className="mb-2 flex items-center gap-2 font-bold"><Store size={16} className="text-tycoon-red" aria-hidden /> {s.name}</p>
                  {managers.length === 0 ? <p className="text-sm text-status-yellow">No manager. EOD logs cannot be filed.</p> : (
                    <ul className="space-y-1">
                      {managers.map((m) => (
                        <li key={m.id} className="flex items-center gap-2">
                          <UserRound size={15} className="shrink-0 text-ink-muted" aria-hidden />
                          <span className="min-w-0 flex-1 truncate text-sm">{m.email}</span>
                          {canEdit && <button type="button" onClick={() => setMoving(m)} className="min-h-9 rounded-lg px-2 text-sm font-semibold text-tycoon-red hover:bg-tycoon-red-soft">Move</button>}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="accounts-title">
        <SectionTitle aside={canEdit ? <Button size="sm" onClick={() => setCreating(true)}><Plus size={16} aria-hidden /> New account</Button> : undefined}>
          <span id="accounts-title">Accounts ({users.length})</span>
        </SectionTitle>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {users.map((u) => {
            const locked = !canEdit || u.id === selfId || u.isSuperAdmin;
            return (
              <li key={u.id} className={cx('grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_10rem_minmax(0,14rem)] md:items-center', busyId === u.id && 'opacity-60')}>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-1.5 break-all font-semibold">
                    {u.email}
                    {u.isSuperAdmin && <Crown size={14} className="shrink-0 text-status-yellow" aria-label="Super admin" />}
                    {u.id === selfId && <span className="text-xs font-normal text-ink-muted">(you)</span>}
                  </p>
                  {u.role === 'manager' && (
                    <p className="flex items-center gap-1 text-sm text-ink-muted"><MapPin size={13} aria-hidden /> {u.stationId ? stationName.get(u.stationId) : 'No station'}</p>
                  )}
                </div>
                {locked ? (
                  <span className="text-sm font-semibold">{ROLE_LABEL[u.role]}</span>
                ) : (
                  <Select id={`role-${u.id}`} aria-label={`Role for ${u.email}`} value={u.role} disabled={busyId === u.id} options={ROLE_OPTIONS}
                    onChange={(e) => { const role = e.target.value as Role; run(u.id, () => updateUserRole({ userId: u.id, role }), `${u.email} is now ${ROLE_LABEL[role].toLowerCase()}.`); }} />
                )}
                <div className="text-sm">
                  {u.role === 'viewer' && (
                    <label className="flex min-h-11 cursor-pointer items-center gap-2">
                      <input type="checkbox" className="size-5 accent-tycoon-red" checked={u.canSupply} disabled={!canEdit || busyId === u.id}
                        onChange={(e) => { const canSupply = e.target.checked; run(u.id, () => toggleViewerSupplyPermission({ userId: u.id, canSupply }), canSupply ? 'Can now send supplies.' : 'Can no longer send supplies.'); }} />
                      Can send supplies
                    </label>
                  )}
                  {u.role === 'manager' && canEdit && (
                    <Button size="sm" variant="secondary" onClick={() => setMoving(u)}><ArrowRightLeft size={15} aria-hidden /> {u.stationId ? 'Move station' : 'Assign station'}</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {canEdit && <CreateUserSheet open={creating} onClose={() => setCreating(false)} stations={stations} onDone={() => { setCreating(false); router.refresh(); }} />}
      {canEdit && <MoveManagerSheet manager={moving} stations={stations} onClose={() => setMoving(null)} onDone={() => { setMoving(null); router.refresh(); }} />}
    </div>
  );
}

function CreateUserSheet({ open, onClose, stations, onDone }: { open: boolean; onClose: () => void; stations: Station[]; onDone: () => void }) {
  const blank = { email: '', password: '', role: 'manager' as Role, stationId: '', canSupply: false };
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await createUser({ ...form, stationId: form.role === 'manager' ? form.stationId : '', canSupply: form.role === 'viewer' && form.canSupply });
    setBusy(false);
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(`Account created for ${form.email}. Share the temporary password with them privately.`);
    setForm(blank);
    setErrors({});
    onDone();
  }

  return (
    <Sheet open={open} onClose={onClose} title="New account">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id="u-email" label="Email" error={errors.email}>
          <input id="u-email" type="email" autoComplete="off" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={errors.email ? true : undefined} />
        </Field>
        <Field id="u-pass" label="Temporary password" error={errors.password} hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}>
          <input id="u-pass" type="text" autoComplete="new-password" className={cx(inputClass, 'font-mono')} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} aria-invalid={errors.password ? true : undefined} />
        </Field>
        <Field id="u-role" label="Role" error={errors.role}>
          <Select id="u-role" value={form.role} options={ROLE_OPTIONS} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} />
        </Field>
        {form.role === 'manager' && (
          <Field id="u-station" label="Station" error={errors.stationId}>
            <Select id="u-station" value={form.stationId} placeholder="Choose a station" options={stations.map((s) => ({ value: s.id, label: s.name }))} error={errors.stationId} onChange={(e) => setForm({ ...form, stationId: e.target.value })} />
          </Field>
        )}
        {form.role === 'viewer' && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 accent-tycoon-red" checked={form.canSupply} onChange={(e) => setForm({ ...form, canSupply: e.target.checked })} />
            Allow this viewer to send supplies
          </label>
        )}
        <Button type="submit" size="lg" full disabled={busy}>{busy ? 'Creating…' : 'Create account'}</Button>
      </form>
    </Sheet>
  );
}

function MoveManagerSheet({ manager, stations, onClose, onDone }: { manager: UserRow | null; stations: Station[]; onClose: () => void; onDone: () => void }) {
  const [stationId, setStationId] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (manager && manager.id !== lastId) {
    setLastId(manager.id);
    setStationId(manager.stationId ?? '');
    setPassword('');
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!manager) return;
    setBusy(true);
    const res = await reassignManager({ managerId: manager.id, stationId: stationId || null, adminPassword: password });
    setBusy(false);
    setPassword('');
    if (!res.ok) { setErrors(res.fieldErrors ?? {}); toast.error(res.error); return; }
    toast.success(stationId ? 'Manager moved.' : 'Manager removed from their station.');
    onDone();
  }

  return (
    <Sheet open={!!manager} onClose={onClose} title="Move manager" description={manager?.email}>
      <form onSubmit={submit} className="space-y-4">
        <Field id="m-station" label="Station" error={errors.stationId}>
          <Select id="m-station" value={stationId} placeholder="No station (unassign)" options={stations.map((s) => ({ value: s.id, label: s.name }))} onChange={(e) => setStationId(e.target.value)} />
        </Field>
        <Field id="m-pass" label="Your password" error={errors.adminPassword} hint="Confirms it is you. The move is written to the activity log.">
          <input id="m-pass" type="password" autoComplete="current-password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={errors.adminPassword ? true : undefined} />
        </Field>
        <Button type="submit" size="lg" full disabled={busy || !password || stationId === (manager?.stationId ?? '')}>{busy ? 'Saving…' : 'Confirm move'}</Button>
      </form>
    </Sheet>
  );
}
