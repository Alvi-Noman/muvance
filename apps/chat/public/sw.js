/* Muvance Chat's service worker: push notifications, and "Share to Muvance Chat" from the phone. */
/* global self, URL, caches, Response, fetch */

const SHARE_CACHE = 'muvance-share';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/**
 * A new message (skipped when you're already looking at that conversation), a call ringing
 * (skipped when the app is in front: it rings itself), or the "missed call" a ringing call becomes.
 */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Muvance Chat', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    (async () => {
      const url = data.spaceId ? `/c/${data.spaceId}` : '/';
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (data.kind === 'call-stop') {
        // Answered or declined on another device: replace the ringing one, quietly.
        await self.registration.showNotification(data.title || 'Call answered', {
          body: data.body || 'On another device',
          tag: data.tag,
          silent: true,
          icon: '/icons/icon-192.png',
          badge: '/icons/badge-96.png',
          data: { url },
        });
        return;
      }
      if (data.kind === 'call' || data.kind === 'call-over') {
        const ringing = data.kind === 'call';
        const inFront = windows.some((c) => c.focused && c.visibilityState === 'visible');
        // A phone with the Muvance Chat app: the app always does the ringing (the page is quiet).
        const androidApp = await caches
          .open('muvance-device')
          .then((c) => c.match('/android-app'))
          .catch(() => undefined);
        if (ringing && inFront && !androidApp) {
          // Push messages must show something; the app is already ringing, so this goes quietly.
          // (Not titled "Incoming …": the Android app would ring for that.)
          await self.registration.showNotification(`Call from ${data.body || 'Muvance Chat'}`, {
            body: '',
            tag: data.tag,
            silent: true,
            icon: data.icon || '/icons/icon-192.png',
            badge: '/icons/badge-96.png',
            data: { url, callId: data.callId },
          });
          return;
        }
        await self.registration.showNotification(data.title || 'Muvance Chat', {
          body: data.body || '',
          tag: data.tag,
          renotify: ringing,
          requireInteraction: ringing,
          silent: !ringing,
          vibrate: ringing ? [600, 300, 600, 300, 600, 300, 600, 300, 600] : undefined,
          icon: data.icon || '/icons/icon-192.png',
          badge: '/icons/badge-96.png',
          timestamp: Date.now(),
          actions: ringing
            ? [
                { action: 'answer', title: 'Answer' },
                { action: 'decline', title: 'Decline' },
              ]
            : [{ action: 'call-back', title: 'Call back' }],
          data: { url, callId: data.callId, kind: data.kind },
        });
        return;
      }
      const watching = windows.some(
        (c) => c.focused && c.visibilityState === 'visible' && new URL(c.url).pathname === url,
      );
      if (watching) return;
      await self.registration.showNotification(data.title || 'Muvance Chat', {
        body: data.body || '',
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        icon: data.icon || '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        timestamp: Date.now(),
        data: { url },
      });
      if ('setAppBadge' in self.navigator) self.navigator.setAppBadge().catch(() => {});
    })(),
  );
});

/** Opens the conversation: in a Muvance Chat window that's already open, if there is one. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  if (event.action === 'decline' && info.callId) {
    event.waitUntil(
      fetch(`/api/chat/calls/${info.callId}/decline`, { method: 'POST', credentials: 'include' })
        .then(() => undefined)
        .catch(() => undefined),
    );
    return;
  }
  // Answering (the button, or tapping a ringing call) opens the call; "Call back" starts one.
  let url = info.url || '/';
  if (info.callId && info.kind !== 'call-over' && event.action !== 'call-back') {
    url += `?answer=${info.callId}`;
  } else if (event.action === 'call-back') {
    url += '?call=back';
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        open.postMessage({ type: 'open', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

/** Things shared from other apps (photos, files, links) wait here until the app picks them up. */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/share') return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const cache = await caches.open(SHARE_CACHE);
        for (const key of await cache.keys()) await cache.delete(key);
        const files = form.getAll('files').filter((f) => typeof f !== 'string');
        const text = [form.get('title'), form.get('text'), form.get('url')]
          .filter((v) => typeof v === 'string' && v.trim())
          .join('\n');
        const meta = { text, files: [] };
        for (let i = 0; i < files.length && i < 10; i++) {
          const f = files[i];
          meta.files.push({ key: `/shared/${i}`, name: f.name, type: f.type });
          await cache.put(
            `/shared/${i}`,
            new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }),
          );
        }
        await cache.put('/shared/meta', new Response(JSON.stringify(meta)));
      } catch {
        // Nothing usable was shared: just open the app.
      }
      return Response.redirect('/?shared=1', 303);
    })(),
  );
});
