import { app, BrowserWindow, dialog, nativeImage, type Session } from 'electron';
import { ElectronChromeExtensions } from 'electron-chrome-extensions';
import { installChromeWebStore, uninstallExtension } from 'electron-chrome-web-store';
import fs from 'node:fs';
import path from 'node:path';
import type { ExtensionInfo } from '../shared/types';
import { NEW_TAB_URL } from '../shared/url';
import { getSettings, profileEvents, updateSettings } from './profile';
import { EXTENSION_COMPAT_PRELOAD } from './paths';
import type { ShellWindow } from './shell-window';

/** Window lookups the extension APIs need; provided by the window manager to avoid an import cycle. */
export interface ExtensionWindowApi {
  windowFor(win: BrowserWindow | undefined | null): ShellWindow | undefined;
  windowById(id: number | undefined): ShellWindow | undefined;
  lastFocused(): ShellWindow | undefined;
  openWindow(urls: string[]): ShellWindow;
}

let extensions: ElectronChromeExtensions | null = null;
let newTabOverride: string | null = null;
let extensionsPath = '';

export function getExtensions(): ElectronChromeExtensions | null {
  return extensions;
}

/** The new-tab page, or an extension's replacement for it (chrome_url_overrides.newtab). */
export function getNewTabUrl(): string {
  return newTabOverride ?? NEW_TAB_URL;
}

export async function setupExtensions(ses: Session, windows: ExtensionWindowApi): Promise<void> {
  extensionsPath = path.join(app.getPath('userData'), 'Extensions');

  extensions = new ElectronChromeExtensions({
    session: ses,
    async createTab(details) {
      const target =
        windows.windowById(details.windowId) ?? windows.lastFocused() ?? windows.openWindow([]);
      const tab = target.createTab({ url: details.url, active: details.active !== false });
      return [tab.wc, target.win];
    },
    selectTab(wc, win) {
      const target = windows.windowFor(win as BrowserWindow);
      const tab = target?.findTabByWebContents(wc);
      if (target && tab) target.selectTab(tab.id);
    },
    removeTab(wc, win) {
      const target = windows.windowFor(win as BrowserWindow);
      const tab = target?.findTabByWebContents(wc);
      if (target && tab) target.closeTab(tab.id);
    },
    async createWindow(details) {
      const urls = Array.isArray(details.url) ? details.url : details.url ? [details.url] : [];
      return windows.openWindow(urls).win;
    },
    removeWindow(win) {
      (win as BrowserWindow).close();
    },
    async requestPermissions(extension, permissions) {
      const parent = BrowserWindow.getFocusedWindow() ?? undefined;
      const list = [...(permissions.permissions ?? []), ...(permissions.origins ?? [])];
      const options = {
        type: 'question' as const,
        buttons: ['Allow', 'Deny'],
        defaultId: 0,
        cancelId: 1,
        title: 'Extension permission',
        message: `"${extension.name}" wants additional permissions`,
        detail: list.join('\n'),
      };
      const { response } = parent
        ? await dialog.showMessageBox(parent, options)
        : await dialog.showMessageBox(options);
      return response === 0;
    },
  });

  ElectronChromeExtensions.handleCRXProtocol(ses);

  // Must be registered after the library's preload so it sees the finished `chrome` object.
  ses.registerPreloadScript({
    id: 'muvance-ext-compat-sw',
    type: 'service-worker',
    filePath: EXTENSION_COMPAT_PRELOAD,
  });
  ses.registerPreloadScript({
    id: 'muvance-ext-compat-frame',
    type: 'frame',
    filePath: EXTENSION_COMPAT_PRELOAD,
  });

  extensions.on('url-overrides-updated', (overrides: Record<string, string>) => {
    newTabOverride = overrides.newtab ?? null;
  });

  await installChromeWebStore({
    session: ses,
    extensionsPath,
    autoUpdate: true,
    async beforeInstall(details) {
      const parent = details.browserWindow ?? BrowserWindow.getFocusedWindow() ?? undefined;
      const options = {
        type: 'question' as const,
        buttons: ['Add extension', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
        title: 'Add extension',
        message: `Add "${details.localizedName}"?`,
        detail: describePermissions(details.manifest),
        icon: details.icon.isEmpty() ? undefined : details.icon,
      };
      const { response } = parent
        ? await dialog.showMessageBox(parent, options)
        : await dialog.showMessageBox(options);
      return { action: response === 0 ? 'allow' : 'deny' };
    },
  }).catch((err) => console.error('Chrome Web Store support failed to start', err));

  // Developer (unpacked) extensions the user loaded from a folder.
  for (const dir of getSettings().unpackedExtensions) {
    await ses.extensions.loadExtension(dir, { allowFileAccess: true }).catch((err) => {
      console.error(`Could not load unpacked extension at ${dir}`, err);
    });
  }

  // Turned-off extensions are installed but must not run.
  for (const id of Object.keys(getSettings().disabledExtensions)) {
    if (ses.extensions.getExtension(id)) ses.extensions.removeExtension(id);
  }

  ses.extensions.on('extension-loaded', () => profileEvents.emit('extensions'));
  ses.extensions.on('extension-unloaded', () => profileEvents.emit('extensions'));
}

function describePermissions(manifest: chrome.runtime.Manifest): string {
  const perms = [
    ...((manifest.permissions as string[] | undefined) ?? []),
    ...((manifest as { host_permissions?: string[] }).host_permissions ?? []),
  ];
  if (perms.length === 0) return 'This extension needs no special permissions.';
  const readable = perms.map((p) =>
    p === '<all_urls>' || p === '*://*/*' ? 'Read and change all your data on all websites' : p,
  );
  return `It can:\n• ${[...new Set(readable)].join('\n• ')}`;
}

function readManifest(dir: string): chrome.runtime.Manifest | null {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'),
    ) as chrome.runtime.Manifest;
  } catch {
    return null;
  }
}

/** Resolves __MSG_name__ strings from the extension's default locale. */
function localize(
  dir: string,
  manifest: chrome.runtime.Manifest,
  value: string | undefined,
): string {
  if (!value) return '';
  const m = /^__MSG_(.+)__$/.exec(value);
  if (!m) return value;
  const locales = [manifest.default_locale, 'en', 'en_US'].filter(Boolean) as string[];
  for (const locale of locales) {
    try {
      const messages = JSON.parse(
        fs.readFileSync(path.join(dir, '_locales', locale, 'messages.json'), 'utf8'),
      ) as Record<string, { message: string }>;
      const key = Object.keys(messages).find((k) => k.toLowerCase() === m[1]!.toLowerCase());
      if (key) return messages[key]!.message;
    } catch {
      // Try the next locale.
    }
  }
  return value;
}

function iconFor(dir: string, manifest: chrome.runtime.Manifest): string | null {
  const icons = (manifest.icons ?? {}) as Record<string, string>;
  const sizes = Object.keys(icons)
    .map(Number)
    .sort((a, b) => b - a);
  const best = sizes.find((s) => s <= 128) ?? sizes[0];
  if (best === undefined) return null;
  const image = nativeImage.createFromPath(path.join(dir, icons[String(best)]!));
  return image.isEmpty() ? null : image.resize({ width: 48, height: 48 }).toDataURL();
}

function toInfo(id: string, dir: string, enabled: boolean): ExtensionInfo | null {
  const manifest = readManifest(dir);
  if (!manifest) return null;
  const options =
    (manifest as { options_ui?: { page?: string } }).options_ui?.page ?? manifest.options_page;
  return {
    id,
    name: localize(dir, manifest, manifest.name) || id,
    version: manifest.version,
    description: localize(dir, manifest, manifest.description),
    icon: iconFor(dir, manifest),
    enabled,
    unpacked: !path.resolve(dir).startsWith(path.resolve(extensionsPath)),
    path: dir,
    optionsUrl: options ? `chrome-extension://${id}/${options.replace(/^\//, '')}` : null,
  };
}

export function listExtensions(ses: Session): ExtensionInfo[] {
  const loaded = ses.extensions
    .getAllExtensions()
    .map((ext) => toInfo(ext.id, ext.path, true))
    .filter((e): e is ExtensionInfo => e !== null);
  const disabled = Object.entries(getSettings().disabledExtensions)
    .filter(([id]) => !loaded.some((e) => e.id === id))
    .map(([id, dir]) => toInfo(id, dir, false))
    .filter((e): e is ExtensionInfo => e !== null);
  return [...loaded, ...disabled].sort((a, b) => a.name.localeCompare(b.name));
}

export async function setExtensionEnabled(
  ses: Session,
  id: string,
  enabled: boolean,
): Promise<void> {
  const { disabledExtensions } = getSettings();
  if (enabled) {
    const dir = disabledExtensions[id];
    if (!dir) return;
    const rest = { ...disabledExtensions };
    delete rest[id];
    updateSettings({ disabledExtensions: rest });
    await ses.extensions.loadExtension(dir, { allowFileAccess: true });
  } else {
    const ext = ses.extensions.getExtension(id);
    if (!ext) return;
    updateSettings({ disabledExtensions: { ...disabledExtensions, [id]: ext.path } });
    ses.extensions.removeExtension(id);
  }
  profileEvents.emit('extensions');
}

export async function removeExtension(ses: Session, id: string): Promise<void> {
  const settings = getSettings();
  const dir = ses.extensions.getExtension(id)?.path ?? settings.disabledExtensions[id];
  const disabled = { ...settings.disabledExtensions };
  delete disabled[id];
  const unpacked = dir
    ? settings.unpackedExtensions.filter((p) => path.resolve(p) !== path.resolve(dir))
    : settings.unpackedExtensions;
  updateSettings({ disabledExtensions: disabled, unpackedExtensions: unpacked });

  const fromStore = dir ? path.resolve(dir).startsWith(path.resolve(extensionsPath)) : false;
  if (fromStore) {
    if (!ses.extensions.getExtension(id) && dir) {
      // uninstallExtension expects it loaded; load it briefly so its files are removed too.
      await ses.extensions.loadExtension(dir).catch(() => {});
    }
    await uninstallExtension(id, { session: ses, extensionsPath });
  } else if (ses.extensions.getExtension(id)) {
    ses.extensions.removeExtension(id);
  }
  profileEvents.emit('extensions');
}

export async function loadUnpackedExtension(
  ses: Session,
  parent: BrowserWindow | null,
): Promise<string | null> {
  const options = {
    title: 'Select the extension folder (the one with manifest.json)',
    properties: ['openDirectory' as const],
  };
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  const dir = result.filePaths[0];
  if (result.canceled || !dir) return null;
  if (!fs.existsSync(path.join(dir, 'manifest.json'))) {
    return 'That folder has no manifest.json. Pick the folder that contains it.';
  }
  try {
    await ses.extensions.loadExtension(dir, { allowFileAccess: true });
  } catch (err) {
    return `Could not load the extension: ${err instanceof Error ? err.message : String(err)}`;
  }
  const { unpackedExtensions } = getSettings();
  if (!unpackedExtensions.some((p) => path.resolve(p) === path.resolve(dir))) {
    updateSettings({ unpackedExtensions: [...unpackedExtensions, dir] });
  }
  profileEvents.emit('extensions');
  return null;
}
