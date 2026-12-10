import type { LauncherAppDto } from '@muvance/shared';
import type { LauncherState, Result } from '../lib/types';
import { hostOf, typedUrl } from '../lib/url';
import { accountFetch } from './account';
import { stored } from './store';

/** The home page: Muvance tools from the server (kept for offline) and the person's own sites. */
const store = stored<LauncherState>('launcher', { apps: [], custom: [] });

export const launcher = () => store.get();

export async function refreshApps(): Promise<void> {
  const res = await accountFetch('/auth/browser/apps');
  if (!res?.ok) return;
  const apps = (await res.json()) as LauncherAppDto[];
  if (Array.isArray(apps)) await store.update((s) => ({ ...s, apps }));
}

export async function addShortcut(name: string, rawUrl: string): Promise<Result> {
  const url = typedUrl(rawUrl);
  if (!url) {
    return {
      ok: false,
      message: 'That address doesn’t look right. Try something like example.com.',
    };
  }
  if ((await store.get()).custom.length >= 40) {
    return { ok: false, message: 'You can keep up to 40 shortcuts.' };
  }
  const shortcut = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 40) || hostOf(url),
    url,
  };
  await store.update((s) => ({ ...s, custom: [...s.custom, shortcut] }));
  return { ok: true };
}

export async function removeShortcut(id: string): Promise<void> {
  await store.update((s) => ({ ...s, custom: s.custom.filter((c) => c.id !== id) }));
}

export const clearLauncher = () => store.set({ apps: [], custom: [] });
