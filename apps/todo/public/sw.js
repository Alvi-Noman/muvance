/* Muvance To-do's service worker: the app opens with no connection, and reminders arrive when
   it's closed. Tasks themselves live in IndexedDB (the app syncs them), never in these caches. */
/* global self, caches, fetch, Response, URL */

const SHELL = 'todo-shell-v4';
const FONTS = 'todo-fonts-v1';
const STATIC = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/badge-96.png',
];

/** The app's page plus every script and style it loads (their names change with each release). */
async function cacheShell() {
  const cache = await caches.open(SHELL);
  const res = await fetch('/', { cache: 'no-store' });
  if (!res.ok) return;
  const html = await res.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await cache.put('/', res);
  await Promise.all(
    [...STATIC.slice(1), ...assets].map((url) =>
      fetch(url)
        .then((r) => (r.ok ? cache.put(url, r) : undefined))
        .catch(() => undefined),
    ),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    cacheShell()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== SHELL && key !== FONTS) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts: from the cache, refreshed in the background.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONTS).then(async (cache) => {
        const hit = await cache.match(req, { ignoreVary: true });
        const fresh = fetch(req)
          .then((res) => {
            if (res.ok || res.type === 'opaque') void cache.put(req, res.clone());
            return res;
          })
          .catch(() => hit);
        return hit || fresh;
      }),
    );
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: the newest from the network, else the saved copy (offline).
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok) {
            // A new release: keep its files too, for next time offline.
            event.waitUntil(cacheShell().catch(() => undefined));
          }
          return res;
        } catch {
          const cache = await caches.open(SHELL);
          return (await cache.match('/', { ignoreVary: true })) || Response.error();
        }
      })(),
    );
    return;
  }

  // Scripts, styles, icons: they never change under the same name.
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL);
      const hit = await cache.match(req, {
        ignoreSearch: url.pathname.startsWith('/icons/'),
        // Files are named by their content: a server's Vary header doesn't matter here.
        ignoreVary: true,
      });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && url.pathname.startsWith('/assets/')) void cache.put(req, res.clone());
      return res;
    })(),
  );
});

/** A task's time came while the app was closed (or in the background). */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Muvance To-do', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of windows)
        w.postMessage({ type: 'todo-reminder', itemId: data.itemId, dueAt: data.dueAt });
      // The app is in front: it shows the alert itself.
      if (windows.some((w) => w.focused && w.visibilityState === 'visible')) return;
      // A ringing task: the phone's notification sound plus a long vibration (a closed app
      // can't play its own ringtone).
      const title = (data.ring ? '⏰ ' : '') + (data.title || 'Muvance To-do');
      await self.registration.showNotification(title, {
        vibrate: data.ring ? [800, 400, 800, 400, 800, 400, 800, 400, 800] : [200, 100, 200],
        body: data.body || '',
        tag: data.tag || `todo:${data.itemId}`,
        renotify: true,
        requireInteraction: true,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        data: { itemId: data.itemId },
        actions: [
          { action: 'done', title: 'Done' },
          { action: 'snooze', title: 'Snooze 10 min' },
        ],
      });
    })(),
  );
});

/** Opens the task (and ticks it off or snoozes it, from the buttons). */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const itemId = event.notification.data && event.notification.data.itemId;
  const action = event.action || 'open';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) {
        open.postMessage({ type: 'todo-action', itemId, action });
        if (action === 'open' && 'focus' in open) await open.focus();
        return;
      }
      // The app is closed: Done and Snooze are done on the server, without opening it.
      if (itemId && (action === 'done' || action === 'snooze')) {
        try {
          const res = await fetch(`/api/todo/items/${encodeURIComponent(itemId)}/${action}`, {
            method: 'POST',
            credentials: 'include',
          });
          if (res.ok) return;
        } catch {
          // Offline: the app does it when it opens.
        }
      }
      const url = new URL('/', self.location.origin);
      if (itemId) url.searchParams.set('task', itemId);
      if (action !== 'open') url.searchParams.set('action', action);
      await self.clients.openWindow(url.toString());
    })(),
  );
});
