import type { Api, Result } from '../lib/types';
import { cleanUrl } from '../lib/url';
import {
  account,
  ensureWebSession,
  isUnlocked,
  signIn as accountSignIn,
  signOut as accountSignOut,
  verify,
} from './account';
import { applyGate, guardTab } from './gate';
import { addShortcut, clearLauncher, launcher, refreshApps, removeShortcut } from './launcher';
import {
  clearActivity,
  finish,
  flush,
  inactiveTooLong,
  monitorStatus,
  record,
  refreshConfig,
  startFresh,
  takeReminder,
  toggleBreak,
} from './monitor';
import { createQueue, stored } from './store';

/**
 * The extension's background. Chrome stops it when nothing happens and starts it again for the
 * next event, so all listeners are added right here, at the top level.
 */

const timers = stored('timers', { flushedAt: 0, refreshedAt: 0 });
/** Signing in, signing out and the regular check never overlap. */
const inOrder = createQueue();

const quietly = (task: Promise<unknown>) =>
  void task.catch((error: unknown) => console.warn('Muvance:', error));

// ---- Signing in and out --------------------------------------------------------

async function opened(): Promise<void> {
  // Signed in to the tools before any of them can open.
  await ensureWebSession();
  await applyGate();
  await Promise.all([refreshApps(), refreshConfig()]);
  await timers.update((t) => ({ ...t, refreshedAt: Date.now() }));
  await record();
  await updateBadge();
}

async function lock(reason: string | null): Promise<void> {
  await finish();
  await accountSignOut(reason);
  await applyGate();
  await updateBadge();
}

async function signIn(identifier: string, password: string): Promise<Result> {
  const result = await accountSignIn(identifier, password);
  if (!result.ok) return result;
  if (result.switched) await Promise.all([clearActivity(), clearLauncher()]);
  if (isUnlocked(await account())) await opened();
  return { ok: true };
}

/** After setting a password on the accounts site: checks again and continues if all is well. */
async function continueSignIn(): Promise<Result> {
  const result = await verify();
  if (result === 'offline') {
    return { ok: false, message: "Can't reach the Muvance account server." };
  }
  if (result === 'signed-out') {
    await lock('Please sign in again with your new password.');
    return { ok: true };
  }
  if (!isUnlocked(await account())) {
    return {
      ok: false,
      message: 'Your account still needs its own password. Set it, then try again.',
    };
  }
  await opened();
  return { ok: true };
}

/** The sign-in is checked, and tools and settings refreshed, at start and every 30 minutes. */
async function refresh(): Promise<void> {
  await timers.update((t) => ({ ...t, refreshedAt: Date.now() }));
  if (!(await account()).token) return;
  if ((await verify()) === 'signed-out') {
    await lock('Your sign-in ended. Please sign in again.');
    return;
  }
  await Promise.all([refreshApps(), refreshConfig()]);
}

// ---- The regular check, every 30 seconds -------------------------------------------

async function check(): Promise<void> {
  if (!isUnlocked(await account())) {
    await applyGate();
    return;
  }
  const minutes = await inactiveTooLong();
  if (minutes) {
    await lock(
      `You were signed out after ${minutes} minutes without activity. Sign in to continue.`,
    );
    return;
  }
  await record();

  const { flushedAt, refreshedAt } = await timers.get();
  const now = Date.now();
  if (now - refreshedAt >= 30 * 60_000) {
    await refresh();
  } else if (now - flushedAt >= 55_000) {
    await timers.update((t) => ({ ...t, flushedAt: now }));
    await flush();
  }
  // Signing out of one Muvance site doesn't sign this browser out: give it a new session.
  await ensureWebSession();

  if (await takeReminder()) {
    await chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/128.png'),
      title: 'Muvance',
      message:
        'A reminder: your work activity in this browser is shared with your managers during work hours.',
    });
  }
  await updateBadge();
}

async function updateBadge(): Promise<void> {
  const { onBreak } = await monitorStatus();
  await chrome.action.setBadgeBackgroundColor({ color: '#ffb454' });
  await chrome.action.setBadgeText({ text: onBreak ? 'BRK' : '' });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'check') quietly(inOrder(check));
});

// ---- Starting -------------------------------------------------------------------------

/** Runs each time Chrome starts this script; true the first time after Chrome opened. */
async function prepare(): Promise<boolean> {
  // The saved sign-in is only for the extension's own pages and background.
  await chrome.storage.local.setAccessLevel({
    accessLevel: 'TRUSTED_CONTEXTS' as chrome.storage.AccessLevel,
  });
  if (!(await chrome.alarms.get('check'))) {
    await chrome.alarms.create('check', { periodInMinutes: 0.5 });
  }
  if ((await chrome.storage.session.get('running')).running) return false;
  await chrome.storage.session.set({ running: true });
  await startFresh();
  return true;
}
const ready = prepare();

quietly(
  inOrder(async () => {
    if (!(await ready)) return;
    await applyGate();
    await refresh();
    await check();
  }),
);

// Only here so Chrome runs this script, and the start-up above, as soon as it opens.
chrome.runtime.onStartup.addListener(() => {});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'link', title: 'Copy clean link', contexts: ['link'] });
    chrome.contextMenus.create({ id: 'page', title: 'Copy clean page link', contexts: ['page'] });
  });
  if (reason === 'install') {
    quietly(chrome.tabs.create({ url: chrome.runtime.getURL('newtab.html') }));
  }
});

// ---- What the person does ----------------------------------------------------------

const noticed = () => quietly(ready.then(record));
chrome.tabs.onActivated.addListener(noticed);
chrome.windows.onFocusChanged.addListener(noticed);
chrome.idle.onStateChanged.addListener(noticed);
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (change.url) quietly(guardTab(tab));
  if (change.url || change.title || change.audible !== undefined) noticed();
});

// ---- Clean links ---------------------------------------------------------------------

chrome.contextMenus.onClicked.addListener((info) => {
  const url = info.menuItemId === 'link' ? info.linkUrl : info.pageUrl;
  if (url) quietly(copy(cleanUrl(url)));
});

/** Background scripts can't reach the clipboard, so a hidden page does it. */
async function copy(text: string): Promise<void> {
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['CLIPBOARD' as chrome.offscreen.Reason],
    justification: 'Copy a link without its tracking parameters',
  });
  try {
    await chrome.runtime.sendMessage({ copy: text });
  } finally {
    await chrome.offscreen.closeDocument();
  }
}

// ---- Requests from the extension's own pages -----------------------------------------

const api: Api = {
  status: async () => {
    const a = await account();
    return {
      me: a.me,
      unlocked: isUnlocked(a),
      lockReason: a.lockReason,
      monitor: await monitorStatus(),
    };
  },
  signIn: (identifier, password) => inOrder(() => signIn(identifier, password)),
  continueSignIn: () => inOrder(continueSignIn),
  signOut: () => inOrder(() => lock(null)),
  toggleBreak: async () => {
    const status = await toggleBreak();
    await updateBadge();
    return status;
  },
  launcher,
  addShortcut,
  removeShortcut,
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const { method, args } = (message ?? {}) as { method?: string; args?: unknown[] };
  if (sender.id !== chrome.runtime.id || !method || !Object.hasOwn(api, method)) return false;
  const call = api[method as keyof Api] as (...a: unknown[]) => Promise<unknown>;
  call(...(args ?? [])).then(
    (value) => reply({ value }),
    (error: unknown) => {
      console.warn('Muvance:', error);
      reply({ error: 'Something went wrong. Try again.' });
    },
  );
  return true; // The answer comes later.
});
