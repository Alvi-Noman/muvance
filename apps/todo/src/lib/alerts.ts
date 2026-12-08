import { useSyncExternalStore } from 'react';
import { getState, type Item } from './store';
import { ringsFor } from './settings';
import { chime, startRinging, stopRinging } from './sound';

/**
 * Alerts for tasks whose time has come. The open app checks every few seconds by itself (so it
 * works offline); a closed app gets a push from the server, which the service worker shows.
 * Each task's time alerts once, whichever comes first.
 */

const FIRED_KEY = 'muvance-todo-fired';
/** Older than this when the app opens: it just shows as overdue, without an alert. */
const WITHIN_MS = 12 * 60 * 60_000;

const alertKey = (i: Pick<Item, 'id' | 'dueAt'>) => `${i.id}@${i.dueAt}`;

function readFired(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}
function markFired(key: string) {
  const fired = readFired();
  const cutoff = Date.now() - 3 * 24 * 60 * 60_000;
  for (const [k, t] of Object.entries(fired)) if (t < cutoff) delete fired[k];
  fired[key] = Date.now();
  localStorage.setItem(FIRED_KEY, JSON.stringify(fired));
}

/** Alerts on screen (newest first): just ids, the task itself is read fresh. */
let active: string[] = [];
/** The task ringing right now, if any. */
let ringingId: string | null = null;
let snapshot: { ids: string[]; ringingId: string | null } = { ids: active, ringingId };
const listeners = new Set<() => void>();
const emit = () => {
  snapshot = { ids: active, ringingId };
  listeners.forEach((l) => l());
};

export function useActiveAlerts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
  );
}

/** Stops the ringing (the alert stays). */
export function silence() {
  stopRinging();
  ringingId = null;
  emit();
}

export function dismissAlert(id: string) {
  if (ringingId === id) {
    stopRinging();
    ringingId = null;
  }
  active = active.filter((a) => a !== id);
  emit();
  void navigator.serviceWorker?.ready
    .then((reg) => reg.getNotifications({ tag: `todo:${id}` }))
    .then((list) => list.forEach((n) => n.close()))
    .catch(() => {});
}

export function dismissAll() {
  for (const id of active) dismissAlert(id);
}

async function systemNotification(item: Item, boardName: string, ring: boolean) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    const body = `${boardName}`;
    const options = {
      body,
      tag: `todo:${item.id}`,
      renotify: true,
      requireInteraction: true,
      vibrate: ring ? [600, 300, 600, 300, 600, 300, 600] : [200, 100, 200],
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { itemId: item.id },
      actions: [
        { action: 'done', title: 'Done' },
        { action: 'snooze', title: 'Snooze 10 min' },
      ],
    } as NotificationOptions;
    const title = ring ? `⏰ ${item.title}` : item.title;
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // Not supported here: the in-app alert is enough.
  }
}

let originalTitle = '';
function flashTitle() {
  if (!document.hidden) return;
  originalTitle ||= document.title;
  document.title = `⏰ ${active.length} reminder${active.length === 1 ? '' : 's'} · Muvance To-do`;
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && originalTitle) {
    document.title = originalTitle;
    originalTitle = '';
  }
});

/** Shows the alert for a task now (if its time hasn't alerted yet). */
export function fire(item: Item, { notify = true } = {}) {
  const key = alertKey(item);
  if (readFired()[key]) return;
  markFired(key);
  active = [item.id, ...active.filter((a) => a !== item.id)];
  // Rings only when it's just come due (one found late, on opening the app, just chimes).
  const ring = ringsFor(item) && Date.now() - new Date(item.dueAt!).getTime() < 3 * 60_000;
  if (ring) {
    ringingId = item.id;
    startRinging(undefined, undefined, () => {
      ringingId = null;
      emit();
    });
  } else {
    chime();
    navigator.vibrate?.([200, 100, 200]);
  }
  emit();
  flashTitle();
  const board = getState().boards[item.boardId];
  if (notify && document.hidden) void systemNotification(item, board?.name ?? '', ring);
}

/** Alerts for my own tasks whose time has come. */
function check() {
  const s = getState();
  const me = s.me?.id;
  if (!me) return;
  const now = Date.now();
  for (const item of Object.values(s.items)) {
    if (item.done || item.deleted || item.allDay || !item.dueAt || item.ownerId !== me) continue;
    const t = new Date(item.dueAt).getTime();
    if (t > now || t < now - WITHIN_MS) continue;
    const board = s.boards[item.boardId];
    if (!board || board.deleted) continue;
    fire(item);
  }
  // Ticked off or moved elsewhere (maybe on another device): the alert goes away.
  const stale = active.filter((id) => {
    const i = s.items[id];
    return !i || i.done || i.deleted || !i.dueAt || new Date(i.dueAt).getTime() > now;
  });
  if (stale.length) {
    if (ringingId && stale.includes(ringingId)) {
      stopRinging();
      ringingId = null;
    }
    active = active.filter((id) => !stale.includes(id));
    emit();
  }
}

export function startAlerts() {
  check();
  setInterval(check, 5_000);
  // The service worker got a push while the app is open.
  navigator.serviceWorker?.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: string; itemId?: string } | null;
    if (data?.type !== 'todo-reminder' || !data.itemId) return;
    const item = getState().items[data.itemId];
    if (item && !item.done) fire(item, { notify: false });
  });
}
