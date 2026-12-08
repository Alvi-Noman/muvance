/** Alerts when the app is closed: the browser's push subscription, saved with the API. */

export type AlertsState = 'unsupported' | 'blocked' | 'off' | 'on';

const supported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function alertsState(): Promise<AlertsState> {
  if (!supported())
    return 'Notification' in window && Notification.permission === 'granted' ? 'on' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

function keyBytes(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

/** Asks for permission and subscribes this device. Needs a connection. */
export async function turnOnAlerts(): Promise<AlertsState> {
  if (!('Notification' in window)) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  if (!supported()) return 'on';
  const reg = await navigator.serviceWorker.ready;
  const res = await fetch('/api/todo/push/key', { credentials: 'include' });
  const { publicKey } = (await res.json()) as { publicKey: string | null };
  if (!publicKey) throw new Error('Alerts are not available right now.');
  let sub = await reg.pushManager.getSubscription();
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const saved = await fetch('/api/todo/push/subscribe', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
  });
  if (!saved.ok) throw new Error('Could not turn on alerts. Try again.');
  return 'on';
}

/** Keeps the server's copy fresh (browsers rotate subscriptions now and then). */
export async function refreshSubscription() {
  if (!supported() || Notification.permission !== 'granted' || !navigator.onLine) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await fetch('/api/todo/push/subscribe', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
  }).catch(() => {});
}
