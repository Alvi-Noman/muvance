import { BrowserWindow, app, type Session, type WebContents } from 'electron';
import { getSavedSession, getSettings, saveSession, type SavedWindow } from './profile';
import { configureSession } from './sessions';
import { ShellWindow, type WindowOptions } from './shell-window';
import { windowEvents } from './window-events';
import { getNewTabUrl } from './extensions';

let lastFocused: ShellWindow | null = null;
let quitting = false;
let saveTimer: NodeJS.Timeout | null = null;

export function openWindow(options: WindowOptions = {}): ShellWindow {
  // Muvance Browser is a work browser: no private windows.
  const win = new ShellWindow({ ...options, isPrivate: false });
  lastFocused = win;
  return win;
}

export function allWindows(): ShellWindow[] {
  return [...ShellWindow.all];
}

export function getLastFocused(): ShellWindow | undefined {
  const focused = allWindows().find((w) => w.win.isFocused());
  if (focused) return focused;
  if (lastFocused && ShellWindow.all.has(lastFocused)) return lastFocused;
  return allWindows().at(-1);
}

export function windowFor(win: BrowserWindow | null | undefined): ShellWindow | undefined {
  if (!win) return undefined;
  return allWindows().find((w) => w.win === win);
}

export function windowById(id: number | undefined): ShellWindow | undefined {
  if (id === undefined || id < 0) return undefined;
  return allWindows().find((w) => w.id === id);
}

/** The window whose browser UI or suggestion overlay sent an IPC message. */
export function windowForUi(sender: WebContents): ShellWindow | undefined {
  return allWindows().find((w) => w.ui === sender || w.isOverlay(sender));
}

/** The window that owns a tab. */
export function windowForTab(sender: WebContents): ShellWindow | undefined {
  return allWindows().find((w) => w.findTabByWebContents(sender));
}

function snapshot(win: ShellWindow): SavedWindow | null {
  if (win.isPrivate || win.win.isDestroyed()) return null;
  const tabs = win.tabs.filter((t) => t.url && !t.url.startsWith('muvance://error'));
  if (tabs.length === 0) return null;
  const active = win.activeTab ? tabs.indexOf(win.activeTab) : 0;
  return {
    urls: tabs.map((t) => t.url),
    spaces: tabs.map((t) => t.spaceId),
    space: win.spaceId,
    active: Math.max(0, active),
    bounds: win.win.getNormalBounds(),
    maximized: win.win.isMaximized(),
  };
}

function saveNow(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const windows = allWindows()
    .map(snapshot)
    .filter((w): w is SavedWindow => w !== null);
  // Closing the last window quits the app: keep what it had so it can be restored.
  if (windows.length === 0) return;
  saveSession(windows);
}

function scheduleSave(): void {
  if (quitting) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 1000);
}

export function initWindowManager(): void {
  windowEvents.on('open-window', (options: WindowOptions) => {
    openWindow(options);
  });
  windowEvents.on('quit', () => app.quit());
  windowEvents.on('changed', scheduleSave);
  windowEvents.on('focused', (win: ShellWindow) => {
    lastFocused = win;
  });
  windowEvents.on('closed', (win: ShellWindow) => {
    if (lastFocused === win) lastFocused = null;
    if (!quitting) {
      const remaining = allWindows().filter((w) => !w.isPrivate);
      if (remaining.length > 0) saveNow();
    }
  });
  windowEvents.on('private-session', (ses: Session) => configureSession(ses, true));
  windowEvents.on('space-deleted', (id: string) =>
    allWindows().forEach((w) => w.onSpaceDeleted(id)),
  );

  app.on('before-quit', () => {
    saveNow();
    quitting = true;
  });
}

/** Opens the first window(s) according to the "On startup" setting. */
export function openStartupWindows(extraUrls: string[]): void {
  const { startup, homepage } = getSettings();
  const saved = startup === 'restore' ? getSavedSession() : [];

  if (saved.length > 0) {
    saved.forEach((w, i) => {
      const last = i === saved.length - 1;
      const urls = last ? [...w.urls, ...extraUrls] : w.urls;
      const spaces = last ? [...(w.spaces ?? []), ...extraUrls.map(() => w.space ?? '')] : w.spaces;
      const active = last && extraUrls.length ? urls.length - 1 : w.active;
      openWindow({
        urls,
        spaces,
        space: w.space,
        active,
        bounds: w.bounds,
        maximized: w.maximized,
      });
    });
    return;
  }

  const first =
    extraUrls.length > 0
      ? extraUrls
      : [startup === 'homepage' && homepage !== 'newtab' ? homepage : getNewTabUrl()];
  openWindow({ urls: first, maximized: true });
}

/** Opens links handed to us by Windows (we may be the default browser) or a second launch. */
export function openUrls(urls: string[]): void {
  const target = getLastFocused();
  if (!target) {
    openWindow({ urls: urls.length ? urls : undefined });
    return;
  }
  if (urls.length === 0) {
    openWindow({});
    return;
  }
  urls.forEach((url) => target.createTab({ url }));
  if (target.win.isMinimized()) target.win.restore();
  target.win.focus();
}
