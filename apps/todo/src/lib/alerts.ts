import { useSyncExternalStore } from 'react';
import { getState, type Item } from './store';
import { chime } from './sound';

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
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useActiveAlerts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => active,
  );
}

export function dismissAlert(id: string) {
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

async function systemNotification(item: Item, boardName: string) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.ready;
    const body = `${boardName}`;
    const options = {
      body,
      tag: `todo:${item.id}`,
      renotify: true,
      requireInteraction: true,
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      data: { itemId: item.id },
      actions: [
        { action: 'done', title: 'Done' },
        { action: 'snooze', title: 'Snooze 10 min' },
      ],
    } as NotificationOptions;
    if (reg) await reg.showNotification(item.title, options);
    else new Notification(item.title, options);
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
  emit();
  chime();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  flashTitle();
  const board = getState().boards[item.boardId];
  if (notify && document.hidden) void systemNotification(item, board?.name ?? '');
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
