import { BrowserWindow, powerMonitor, webContents } from 'electron';
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import type { BrowserMonitoringConfig, WorkSegmentInput, WorkState } from '@muvance/shared';
import type { MonitorStatus } from '../shared/types';
import { accountFetch, currentAccount, isUnlocked, signOutAndLock } from './account';
import { createStore, type JsonStore } from './store';
import { allWindows } from './windows';

/**
 * Work activity for Muvance managers. During work hours, every 15 seconds the browser notes what
 * the person is doing (working in the browser, in another app, idle, on break, PC locked) and, in
 * the browser, the page in front. Stretches are uploaded every minute (and kept on disk if offline).
 * Outside work hours nothing is recorded. It also signs out after a long time without activity.
 */

const TICK_MS = 15_000;
const FLUSH_MS = 60_000;
const CONFIG_MS = 30 * 60_000;
/** A gap longer than this between ticks (e.g. the PC slept) starts a new stretch. */
const MAX_GAP_MS = 45_000;
const MAX_QUEUE = 5000;
const DEFAULT_AUTO_LOCK_MIN = 30;

/** Emits 'changed' (MonitorStatus) and 'reminder' (text). */
export const monitorEvents = new EventEmitter();

interface Current {
  id: string;
  start: number;
  end: number;
  state: WorkState;
  url: string | null;
  title: string | null;
}

let config: BrowserMonitoringConfig | null = null;
let configAt = 0;
let current: Current | null = null;
let queue: JsonStore<WorkSegmentInput[]>;
let reminders: JsonStore<{ lastAt: number }>;
let onBreak = false;
let breakStartedAt = 0;
/** Break time finished in this run of the browser, today (the server also counts earlier ones). */
let localBreakSeconds = 0;
let screenLocked = false;
let suspendedAt: number | null = null;
let flushing = false;
let lastTracking = false;

const newId = () => randomBytes(12).toString('base64url');

// ---- Work hours ------------------------------------------------------------

function local(now: number, offsetMinutes: number) {
  const d = new Date(now + offsetMinutes * 60_000);
  return { weekday: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

function inWorkHours(now: number): boolean {
  if (!config?.monitored) return false;
  const { weekday, minutes } = local(now, config.utcOffsetMinutes);
  return (
    config.days.includes(weekday) &&
    minutes >= toMinutes(config.start) &&
    minutes < toMinutes(config.end)
  );
}

// ---- What is the person doing? ---------------------------------------------

/** The tab in front of the focused Muvance window, if any. */
function focusedPage(): { url: string; title: string } | null {
  const focused = BrowserWindow.getFocusedWindow();
  if (!focused) return null;
  const win = allWindows().find((w) => w.win === focused);
  const tab = win?.activeTab;
  if (!tab || tab.isDestroyed) return null;
  return { url: tab.url, title: tab.wc.getTitle() };
}

/** A tab playing sound (a video, a Meet or Chat call): counts as working even without typing. */
function audiblePage(): { url: string; title: string } | null {
  for (const w of allWindows()) {
    for (const tab of w.tabs) {
      if (!tab.isDestroyed && tab.wc.isCurrentlyAudible() && !tab.wc.isAudioMuted()) {
        return { url: tab.url, title: tab.wc.getTitle() };
      }
    }
  }
  // Calls can also run in pop-up windows.
  for (const wc of webContents.getAllWebContents()) {
    if (!wc.isDestroyed() && wc.getType() === 'window' && wc.isCurrentlyAudible()) {
      return { url: wc.getURL(), title: wc.getTitle() };
    }
  }
  return null;
}

function observe(): { state: WorkState; url: string | null; title: string | null } {
  if (screenLocked) return { state: 'away', url: null, title: null };
  if (onBreak) return { state: 'break', url: null, title: null };
  const idleSeconds = powerMonitor.getSystemIdleTime();
  if (idleSeconds >= (config?.idleMinutes ?? 5) * 60) {
    const playing = audiblePage();
    return playing ? { state: 'active', ...playing } : { state: 'idle', url: null, title: null };
  }
  const page = focusedPage();
  if (page) return { state: 'active', ...page };
  return { state: 'other-app', url: null, title: null };
}

// ---- Segments ---------------------------------------------------------------

function closeCurrent(): void {
  if (!current) return;
  if (current.end - current.start >= 1000) {
    queue.update((q) => {
      const next = [...q, toInput(current!)];
      return next.length > MAX_QUEUE ? next.slice(-MAX_QUEUE) : next;
    });
  }
  current = null;
}

const toInput = (c: Current): WorkSegmentInput => ({
  id: c.id,
  start: new Date(c.start).toISOString(),
  end: new Date(c.end).toISOString(),
  state: c.state,
  url: c.url,
  title: c.title ? c.title.slice(0, 300) : null,
});

function record(now: number): void {
  const seen = observe();
  if (
    current &&
    current.state === seen.state &&
    current.url === seen.url &&
    current.title === seen.title &&
    now - current.end <= MAX_GAP_MS
  ) {
    current.end = now;
    return;
  }
  const contiguous = current && now - current.end <= MAX_GAP_MS;
  const start = contiguous ? current!.end : now;
  closeCurrent();
  current = { id: newId(), start, end: now, ...seen };
}

async function flush(): Promise<void> {
  if (flushing) return;
  const pending = queue.get();
  const open = current && current.end - current.start >= 1000 ? [toInput(current)] : [];
  if (!pending.length && !open.length) return;
  flushing = true;
  try {
    const batch = pending.slice(0, 400);
    const res = await accountFetch('/activity/browser/segments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ segments: [...batch, ...open] }),
    });
    if (res?.ok) {
      const sent = new Set(batch.map((s) => s.id));
      queue.update((q) => q.filter((s) => !sent.has(s.id)));
    } else if (res && res.status === 400) {
      // A malformed batch would block the queue forever: drop it.
      queue.update((q) => q.slice(batch.length));
    }
  } finally {
    flushing = false;
  }
}

// ---- Breaks, reminders, status ------------------------------------------------

function breakUsedSeconds(now: number): number {
  const running = onBreak ? (now - breakStartedAt) / 1000 : 0;
  return Math.round((config?.breakUsedSeconds ?? 0) + localBreakSeconds + running);
}

export function monitorStatus(): MonitorStatus {
  const now = Date.now();
  return {
    tracking: !!currentAccount() && inWorkHours(now),
    onBreak,
    breakUsedSeconds: breakUsedSeconds(now),
    breakMinutes: config?.breakMinutes ?? 60,
  };
}

const emitStatus = () => monitorEvents.emit('changed', monitorStatus());

export function toggleBreak(): MonitorStatus {
  const now = Date.now();
  if (onBreak) {
    localBreakSeconds += (now - breakStartedAt) / 1000;
    onBreak = false;
  } else if (inWorkHours(now)) {
    onBreak = true;
    breakStartedAt = now;
  }
  record(now);
  emitStatus();
  return monitorStatus();
}

function maybeRemind(now: number): void {
  const every = (config?.reminderEveryMinutes ?? 180) * 60_000;
  const last = reminders.get().lastAt;
  const { minutes } = local(now, config?.utcOffsetMinutes ?? 360);
  const lastDay = new Date(last + (config?.utcOffsetMinutes ?? 360) * 60_000)
    .toISOString()
    .slice(0, 10);
  const today = new Date(now + (config?.utcOffsetMinutes ?? 360) * 60_000)
    .toISOString()
    .slice(0, 10);
  // Once at the start of each work day, then every few hours.
  if (lastDay !== today || now - last >= every) {
    reminders.set({ lastAt: now });
    reminders.flush();
    monitorEvents.emit(
      'reminder',
      minutes < toMinutes(config?.start ?? '11:00') + 60
        ? 'Good morning! A reminder: your work activity in Muvance Browser is shared with your managers during work hours.'
        : 'Reminder: your work activity in Muvance Browser is shared with your managers during work hours.',
    );
  }
}

async function refreshConfig(): Promise<void> {
  const res = await accountFetch('/activity/browser/config');
  if (res?.ok) {
    config = (await res.json()) as BrowserMonitoringConfig;
    configAt = Date.now();
    localBreakSeconds = 0;
    if (onBreak) breakStartedAt = Date.now();
    emitStatus();
  }
}

// ---- The loop ---------------------------------------------------------------------

function tick(): void {
  const now = Date.now();
  if (!currentAccount()) {
    closeCurrent();
    return;
  }

  // Security: sign out after a long time without keyboard or mouse (any hour).
  const autoLock = (config?.autoLockMinutes ?? DEFAULT_AUTO_LOCK_MIN) * 60;
  if (isUnlocked() && powerMonitor.getSystemIdleTime() >= autoLock && !audiblePage()) {
    closeCurrent();
    void flush().finally(() =>
      signOutAndLock(
        `You were signed out after ${Math.round(autoLock / 60)} minutes without activity. Sign in to continue.`,
      ),
    );
    return;
  }

  const tracking = isUnlocked() && inWorkHours(now);
  if (tracking !== lastTracking) {
    lastTracking = tracking;
    if (!tracking && onBreak) toggleBreak();
    emitStatus();
  }
  if (!tracking) {
    closeCurrent();
    return;
  }
  record(now);
  maybeRemind(now);
}

export function initMonitor(): void {
  queue = createStore<WorkSegmentInput[]>('activity-queue', []);
  reminders = createStore('activity-reminders', { lastAt: 0 });

  powerMonitor.on('lock-screen', () => {
    screenLocked = true;
    record(Date.now());
  });
  powerMonitor.on('unlock-screen', () => {
    screenLocked = false;
    record(Date.now());
  });
  powerMonitor.on('suspend', () => {
    suspendedAt = Date.now();
    closeCurrent();
  });
  powerMonitor.on('resume', () => {
    // The sleep itself counts as away from the PC (only the part inside work hours is kept).
    const from = suspendedAt;
    suspendedAt = null;
    const now = Date.now();
    if (from && currentAccount() && config?.monitored && now - from > 60_000) {
      queue.update((q) => [
        ...q,
        {
          id: newId(),
          start: new Date(from).toISOString(),
          end: new Date(now).toISOString(),
          state: 'away',
          url: null,
          title: null,
        },
      ]);
    }
  });

  setInterval(tick, TICK_MS).unref();
  setInterval(() => void flush(), FLUSH_MS).unref();
  setInterval(() => {
    if (currentAccount() && Date.now() - configAt >= CONFIG_MS) void refreshConfig();
  }, 60_000).unref();
}

/** After signing in (or when the account changes): fetch settings and start recording. */
export function onSignedIn(): void {
  void refreshConfig().then(() => tick());
}

/** A different person signed in: never upload the previous person's leftovers as theirs. */
export function clearPendingActivity(): void {
  current = null;
  onBreak = false;
  queue.set([]);
  queue.flush();
}

/** Before signing out: send what's left. */
export async function onSigningOut(): Promise<void> {
  if (onBreak) toggleBreak();
  closeCurrent();
  await flush().catch(() => {});
}
