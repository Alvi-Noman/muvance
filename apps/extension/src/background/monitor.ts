import type { BrowserMonitoringConfig, WorkSegmentInput } from '@muvance/shared';
import { inWorkHours, reminderDue } from '../lib/schedule';
import { advance, toInput, type Current, type Seen } from '../lib/segments';
import type { MonitorStatus } from '../lib/types';
import { isWeb } from '../lib/url';
import { account, accountFetch, isUnlocked } from './account';
import { createQueue, stored } from './store';

/**
 * Work activity for Muvance managers, the same as Muvance Browser records: during work hours, what
 * the person is doing and the page in front. Outside work hours nothing is recorded.
 */

const MAX_QUEUE = 5000;
const BATCH = 400;
const DEFAULT_AUTO_LOCK_MIN = 30;

interface State {
  config: BrowserMonitoringConfig | null;
  current: Current | null;
  queue: WorkSegmentInput[];
  breakStartedAt: number | null;
  /** Breaks finished since the settings (with the server's own count) were last fetched. */
  localBreakSeconds: number;
  /** When the PC was locked, if it is. */
  lockedAt: number | null;
  remindedAt: number;
}

const initial: State = {
  config: null,
  current: null,
  queue: [],
  breakStartedAt: null,
  localBreakSeconds: 0,
  lockedAt: null,
  remindedAt: 0,
};
const store = stored<State>('monitor', initial);

/** One observation at a time, in the order things happened. */
const inOrder = createQueue();

// ---- What is the person doing? ---------------------------------------------

const pageOf = (tab: chrome.tabs.Tab): Pick<Seen, 'url' | 'title'> => ({
  url: isWeb(tab.url) ? tab.url : null,
  title: tab.title ?? null,
});

/** A tab playing sound (a video or a call) counts as working, even without typing. */
async function audibleTab(): Promise<chrome.tabs.Tab | undefined> {
  return (await chrome.tabs.query({ audible: true, muted: false }))[0];
}

async function observe(s: State): Promise<Seen> {
  const nothing = { url: null, title: null };
  const idle = await chrome.idle.queryState((s.config?.idleMinutes ?? 5) * 60);
  if (idle === 'locked') return { state: 'away', ...nothing };
  if (s.breakStartedAt) return { state: 'break', ...nothing };
  if (idle === 'idle') {
    const playing = await audibleTab();
    return playing ? { state: 'active', ...pageOf(playing) } : { state: 'idle', ...nothing };
  }
  const focused = (await chrome.windows.getAll()).find((w) => w.focused);
  if (!focused) return { state: 'other-app', ...nothing };
  const [tab] = await chrome.tabs.query({ active: true, windowId: focused.id });
  return { state: 'active', ...(tab ? pageOf(tab) : nothing) };
}

// ---- Recording ----------------------------------------------------------------

function step(s: State, seen: Seen | null, now: number): State {
  const { closed, current } = advance(s.current, seen, now);
  return { ...s, queue: [...s.queue, ...closed.map(toInput)].slice(-MAX_QUEUE), current };
}

const endBreak = (s: State, now: number): State =>
  s.breakStartedAt
    ? {
        ...s,
        breakStartedAt: null,
        localBreakSeconds: s.localBreakSeconds + (now - s.breakStartedAt) / 1000,
      }
    : s;

async function recordNow(): Promise<State> {
  const now = Date.now();
  const s = await store.get();
  const working = isUnlocked(await account()) && inWorkHours(s.config, now);
  const next = working ? step(s, await observe(s), now) : endBreak(step(s, null, now), now);
  await store.set(next);
  return next;
}

/** Notes what the person is doing now. Called on every change of tab or window, and every 30 s. */
export const record = () => inOrder(recordNow);

/** Chrome was just opened: the time it was closed is offline time, not sleep. */
export const startFresh = () =>
  inOrder(() =>
    store.update((s) => ({
      ...s,
      queue:
        s.current && s.current.end > s.current.start
          ? [...s.queue, toInput(s.current)].slice(-MAX_QUEUE)
          : s.queue,
      current: null,
      breakStartedAt: null,
      lockedAt: null,
    })),
  );

export async function flush(): Promise<void> {
  const s = await store.get();
  const open = s.current && s.current.end > s.current.start ? [toInput(s.current)] : [];
  const batch = s.queue.slice(0, BATCH);
  if (!batch.length && !open.length) return;
  const res = await accountFetch('/activity/browser/segments', {
    method: 'POST',
    body: JSON.stringify({ segments: [...batch, ...open] }),
  });
  // Uploaded, or malformed (which would block everything after it): either way, done with it.
  if (res?.ok || res?.status === 400) {
    const done = new Set(batch.map((b) => b.id));
    await inOrder(() =>
      store.update((now) => ({ ...now, queue: now.queue.filter((q) => !done.has(q.id)) })),
    );
  }
}

export async function refreshConfig(): Promise<void> {
  // First, so the server's break total includes everything so far.
  await flush();
  const res = await accountFetch('/activity/browser/config');
  if (!res?.ok) return;
  const config = (await res.json()) as BrowserMonitoringConfig;
  await inOrder(() =>
    store.update((s) => ({
      ...s,
      config,
      localBreakSeconds: 0,
      breakStartedAt: s.breakStartedAt && Date.now(),
    })),
  );
  chrome.idle.setDetectionInterval(Math.max(15, config.idleMinutes * 60));
}

// ---- Breaks, reminders, automatic sign-out ---------------------------------------

const statusOf = (s: State): MonitorStatus => {
  const now = Date.now();
  return {
    tracking: inWorkHours(s.config, now),
    onBreak: !!s.breakStartedAt,
    breakUsedSeconds: Math.round(
      (s.config?.breakUsedSeconds ?? 0) +
        s.localBreakSeconds +
        (s.breakStartedAt ? (now - s.breakStartedAt) / 1000 : 0),
    ),
    breakMinutes: s.config?.breakMinutes ?? 60,
  };
};

export const monitorStatus = async () => statusOf(await store.get());

export const toggleBreak = () =>
  inOrder(async () => {
    const now = Date.now();
    await store.update((s) => {
      if (s.breakStartedAt) return endBreak(s, now);
      return inWorkHours(s.config, now) ? { ...s, breakStartedAt: now } : s;
    });
    return statusOf(await recordNow());
  });

/** True (once) when it's time to remind the person that their activity is shared. */
export const takeReminder = () =>
  inOrder(async () => {
    const now = Date.now();
    const s = await store.get();
    if (!s.config || !inWorkHours(s.config, now)) return false;
    if (!reminderDue(s.config, s.remindedAt, now)) return false;
    await store.set({ ...s, remindedAt: now });
    return true;
  });

/** The limit, in minutes, if the person has been away from the PC so long they must sign out. */
export const inactiveTooLong = () =>
  inOrder(async () => {
    const now = Date.now();
    const s = await store.get();
    const minutes = s.config?.autoLockMinutes ?? DEFAULT_AUTO_LOCK_MIN;
    const limit = minutes * 60_000;
    const idle = await chrome.idle.queryState(minutes * 60);
    const lockedAt = idle === 'locked' ? (s.lockedAt ?? now) : null;
    if (lockedAt !== s.lockedAt) await store.set({ ...s, lockedAt });
    if (idle === 'active' || (lockedAt && now - lockedAt < limit)) return null;
    // A break is meant to be away from the PC: allow all of it before signing out.
    const breakLimit = (s.config?.breakMinutes ?? 60) * 60_000 + limit;
    if (s.breakStartedAt && now - s.breakStartedAt < breakLimit) return null;
    return (await audibleTab()) ? null : minutes;
  });

/** Before signing out: send what's left while the sign-in still works. */
export async function finish(): Promise<void> {
  const now = Date.now();
  await inOrder(() => store.update((s) => endBreak(step(s, null, now), now)));
  await flush();
}

/** A different person signed in: never upload the previous person's activity as theirs. */
export const clearActivity = () => inOrder(() => store.set(initial));
