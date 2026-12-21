'use client';

import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import toast from 'react-hot-toast';
import { savePushSubscription, sendTestPush } from '@/app/actions/push';
import { Button } from '@/components/ui/primitives';

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

type State = 'unsupported' | 'idle' | 'on' | 'blocked';

/** Lets any user turn on phone/desktop push alerts for this device. Hidden when push is not configured. */
export function PushToggle() {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const [state, setState] = useState<State>('unsupported');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!key || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.register('/sw.js').then(async (reg) => {
      const sub = await reg.pushManager.getSubscription();
      setState(Notification.permission === 'denied' ? 'blocked' : sub ? 'on' : 'idle');
    }).catch(() => setState('unsupported'));
  }, [key]);

  if (state === 'unsupported') return null;

  async function enable() {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== 'granted') {
        setState('blocked');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key!) });
      const res = await savePushSubscription(sub.toJSON());
      if (!res.ok) throw new Error(res.error);
      setState('on');
      toast.success('Alerts are on for this device.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not turn on alerts.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center">
      <BellRing className="hidden shrink-0 text-tycoon-red sm:block" size={22} aria-hidden />
      <p className="flex-1 text-sm text-ink-soft">
        {state === 'on' && 'Alerts are on for this device.'}
        {state === 'idle' && 'Get low-stock and supply alerts on this device, even when TAPP is closed.'}
        {state === 'blocked' && 'Alerts are blocked for TAPP in this browser. Allow notifications in the browser settings to turn them on.'}
      </p>
      {state === 'idle' && <Button onClick={enable} disabled={busy}>Turn on alerts</Button>}
      {state === 'on' && (
        <Button variant="secondary" disabled={busy} onClick={async () => {
          setBusy(true);
          const r = await sendTestPush();
          setBusy(false);
          if (r.ok) toast.success('Test alert sent.'); else toast.error(r.error);
        }}>Send a test alert</Button>
      )}
    </div>
  );
}
