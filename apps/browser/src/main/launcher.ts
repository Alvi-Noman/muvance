import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { LauncherAppDto } from '@muvance/shared';
import type { LauncherState, Shortcut } from '../shared/types';
import { accountFetch } from './account';
import { createStore, type JsonStore } from './store';

/**
 * The home page's shortcuts: the Muvance tools the server says this person can use (refreshed at
 * sign-in and every 30 minutes, kept for offline), and sites the person added themselves.
 */

export const launcherEvents = new EventEmitter();

let store: JsonStore<{ apps: LauncherAppDto[]; custom: Shortcut[] }>;

export function initLauncher(): void {
  store = createStore('launcher', { apps: [] as LauncherAppDto[], custom: [] as Shortcut[] });
  setInterval(() => void refreshApps(), 30 * 60_000).unref();
}

export function launcherState(): LauncherState {
  return store.get();
}

const changed = () => launcherEvents.emit('changed', launcherState());

/** Asks the server which Muvance tools this person can use. Keeps the last list when offline. */
export async function refreshApps(): Promise<void> {
  const res = await accountFetch('/auth/browser/apps');
  if (!res?.ok) return;
  const apps = (await res.json()) as LauncherAppDto[];
  if (!Array.isArray(apps)) return;
  store.update((s) => ({ ...s, apps }));
  changed();
}

/** Adds the person's own shortcut. Returns an error message, or null. */
export function addShortcut(name: string, rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(
      /^[a-z][a-z0-9+.-]*:/i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`,
    );
  } catch {
    return 'That address doesn’t look right. Try something like example.com.';
  }
  if (!/^https?:$/.test(url.protocol)) return 'Use a web address (http or https).';
  const title = name.trim().slice(0, 40) || url.hostname.replace(/^www\./, '');
  if (store.get().custom.length >= 40) return 'You can keep up to 40 shortcuts.';
  store.update((s) => ({
    ...s,
    custom: [...s.custom, { id: randomUUID(), name: title, url: url.href }],
  }));
  changed();
  return null;
}

export function removeShortcut(id: string): void {
  store.update((s) => ({ ...s, custom: s.custom.filter((c) => c.id !== id) }));
  changed();
}

/** Another person signed in on this PC: start with nothing of theirs. */
export function clearLauncher(): void {
  store.set({ apps: [], custom: [] });
  changed();
}
