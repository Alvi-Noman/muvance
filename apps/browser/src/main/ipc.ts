import {
  BrowserWindow,
  app,
  dialog,
  ipcMain,
  session,
  shell,
  webContents,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron';
import { updateExtensions } from 'electron-chrome-web-store';
import type { Bookmark, BrowserCommand, Settings, Space, SpaceColor } from '../shared/types';
import { INTERNAL_PAGES, INTERNAL_SCHEME, internalPageOf } from '../shared/url';
import {
  ACCOUNTS_URL,
  accountEvents,
  continueAfterPasswordChange,
  currentAccount,
  isSignInWindow,
  openAccountsSite,
  signInFromWindow,
  signOutAndLock,
} from './account';
import { downloadAction, downloadEvents, listDownloads } from './downloads';
import { addShortcut, launcherEvents, launcherState, removeShortcut } from './launcher';
import { monitorStatus } from './monitor';
import {
  listExtensions,
  loadUnpackedExtension,
  removeExtension,
  setExtensionEnabled,
} from './extensions';
import {
  addBookmark,
  clearHistory,
  clearPermission,
  deleteHistory,
  getSettings,
  listBookmarks,
  listSpaces,
  updateSpace,
  listPermissions,
  moveBookmark,
  profileEvents,
  removeBookmark,
  searchHistory,
  topSites,
  updateBookmark,
  updateSettings,
} from './profile';
import type { ShellWindow } from './shell-window';
import { allWindows, windowForTab, windowForUi } from './windows';

type Bounds = { x: number; y: number; width: number };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Handles a message from a window's browser UI; ignores anyone else. */
function onUi(channel: string, fn: (win: ShellWindow, ...args: unknown[]) => void): void {
  ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
    const win = windowForUi(event.sender);
    if (win) fn(win, ...args);
  });
}

function handleUi(channel: string, fn: (win: ShellWindow, ...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    const win = windowForUi(event.sender);
    if (!win) throw new Error('Not allowed');
    return fn(win, ...args);
  });
}

function sharedState() {
  return {
    settings: getSettings(),
    bookmarks: listBookmarks(),
    downloads: listDownloads(),
    spaces: listSpaces(),
    account: currentAccount(),
    monitor: monitorStatus(),
  };
}

function broadcastToUis(channel: string, payload: unknown): void {
  for (const win of allWindows()) {
    if (!win.ui.isDestroyed()) win.ui.send(channel, payload);
  }
}

/** Internal pages (muvance://settings etc.) are the only tabs that get the page API. */
function internalPageSender(event: IpcMainInvokeEvent): string | null {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return null;
  const page = internalPageOf(frame.url);
  return page && page !== 'error' ? page : null;
}

function broadcastToPages(name: string, payload?: unknown): void {
  for (const wc of webContents.getAllWebContents()) {
    if (!wc.isDestroyed() && wc.getURL().startsWith(`${INTERNAL_SCHEME}://`)) {
      const host = internalPageOf(wc.getURL());
      if (host && (INTERNAL_PAGES as readonly string[]).includes(host))
        wc.send('page:event', name, payload);
    }
  }
}

function sessionOf(wc: WebContents) {
  return wc.session ?? session.defaultSession;
}

type PageMethod = (
  ctx: { sender: WebContents; win: ShellWindow | undefined },
  ...args: unknown[]
) => unknown;

const pageApi: Record<string, PageMethod> = {
  'settings.get': () => getSettings(),
  'settings.update': (_c, patch) => updateSettings((patch ?? {}) as Partial<Settings>),
  'settings.chooseDownloadsDir': async ({ sender }) => {
    const parent = BrowserWindow.fromWebContents(sender);
    const options = { properties: ['openDirectory' as const, 'createDirectory' as const] };
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    const dir = result.filePaths[0];
    if (result.canceled || !dir) return null;
    updateSettings({ downloadsDir: dir });
    return dir;
  },

  'history.search': (_c, q) => searchHistory(isStr(q) ? q : '', 500),
  'history.delete': (_c, urls) => deleteHistory(Array.isArray(urls) ? urls.filter(isStr) : []),
  'history.clear': () => clearHistory(),
  topSites: () => topSites(8),

  'bookmarks.list': () => listBookmarks(),
  'bookmarks.add': (_c, url, title) =>
    isStr(url) ? addBookmark(url, isStr(title) ? title : url) : null,
  'bookmarks.update': (_c, id, patch) => {
    if (!isStr(id) || !patch || typeof patch !== 'object') return;
    const { title, url } = patch as Partial<Bookmark>;
    updateBookmark(id, { ...(isStr(title) ? { title } : {}), ...(isStr(url) ? { url } : {}) });
  },
  'bookmarks.remove': (_c, id) => (isStr(id) ? removeBookmark(id) : undefined),
  'bookmarks.move': (_c, id, index) =>
    isStr(id) && isNum(index) ? moveBookmark(id, index) : undefined,

  'downloads.list': () => listDownloads(),
  'downloads.action': (_c, id, action) =>
    isStr(id) && isStr(action) ? downloadAction(id, action) : undefined,

  'extensions.list': ({ sender }) => listExtensions(sessionOf(sender)),
  'extensions.setEnabled': ({ sender }, id, enabled) =>
    isStr(id) ? setExtensionEnabled(sessionOf(sender), id, Boolean(enabled)) : undefined,
  'extensions.remove': async ({ sender }, id) => {
    if (!isStr(id)) return;
    const parent = BrowserWindow.fromWebContents(sender);
    const options = {
      type: 'warning' as const,
      buttons: ['Remove', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      message: 'Remove this extension?',
      detail: 'Its data and settings in Muvance Browser will be deleted.',
    };
    const { response } = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options);
    if (response === 0) await removeExtension(sessionOf(sender), id);
  },
  'extensions.loadUnpacked': ({ sender }) =>
    loadUnpackedExtension(sessionOf(sender), BrowserWindow.fromWebContents(sender)),
  'extensions.update': async ({ sender }) => {
    await updateExtensions(sessionOf(sender));
    return listExtensions(sessionOf(sender));
  },
  'extensions.openOptions': ({ win }, url) => {
    if (win && isStr(url) && url.startsWith('chrome-extension://'))
      win.createTab({ url, afterActive: true });
  },
  'extensions.openStore': ({ win }) =>
    win?.createTab({ url: 'https://chromewebstore.google.com/', afterActive: true }),

  'permissions.list': () => listPermissions(),
  'permissions.clear': (_c, origin, permission) =>
    isStr(origin) && isStr(permission) ? clearPermission(origin, permission) : undefined,

  'data.clear': async ({ sender }, what) => {
    const opts = (what ?? {}) as {
      history?: boolean;
      cookies?: boolean;
      cache?: boolean;
      downloads?: boolean;
    };
    const ses = sessionOf(sender);
    if (opts.history) clearHistory();
    if (opts.cookies) {
      await ses.clearStorageData({
        storages: [
          'cookies',
          'localstorage',
          'indexdb',
          'serviceworkers',
          'cachestorage',
          'filesystem',
        ],
      });
    }
    if (opts.cache) {
      await ses.clearCache();
      await ses.clearCodeCaches({});
    }
    if (opts.downloads) downloadAction('', 'clear');
  },

  navigate: ({ sender, win }, text, newTab) => {
    if (!win || !isStr(text)) return;
    const tab = win.findTabByWebContents(sender);
    if (newTab || !tab) win.navigate(text, { newTab: true });
    else {
      if (win.activeTab !== tab) win.selectTab(tab.id);
      win.navigate(text);
    }
  },
  openUrl: ({ win }, url, mode) => {
    if (!win || !isStr(url) || !/^(https?|file|muvance|chrome-extension):/.test(url)) return;
    if (mode === 'background') win.createTab({ url, active: false, afterActive: true });
    else if (mode === 'new-tab') win.createTab({ url, afterActive: true });
    else win.activeTab?.load(url);
  },

  'app.info': () => ({
    name: app.getName(),
    version: app.getVersion(),
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    v8: process.versions.v8,
    node: process.versions.node,
    userData: app.getPath('userData'),
    exe: app.getPath('exe'),
    packaged: app.isPackaged,
  }),
  'app.openProfileFolder': () => shell.openPath(app.getPath('userData')),
  'shortcuts.get': () => launcherState(),
  'shortcuts.add': (_c, name, url) =>
    isStr(url) ? addShortcut(isStr(name) ? name : '', url) : 'Enter an address.',
  'shortcuts.remove': (_c, id) => (isStr(id) ? removeShortcut(id) : undefined),

  'account.get': () => currentAccount(),
  'account.signOut': () => {
    void signOutAndLock();
  },
  'account.manage': ({ win }) => win?.createTab({ url: ACCOUNTS_URL, afterActive: true }),

  'app.setDefaultBrowser': async () => {
    app.setAsDefaultProtocolClient('http');
    app.setAsDefaultProtocolClient('https');
    // Windows 10/11 only lets the user pick the default browser in Settings.
    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Muvance%20Browser');
  },
};

export function registerIpc(): void {
  // ---- Browser UI -------------------------------------------------------
  handleUi('ui:get-state', (win) => ({ window: win.getState(), ...sharedState() }));
  onUi('ui:command', (win, command) => {
    if (isStr(command)) win.runCommand(command as BrowserCommand);
  });
  onUi('ui:select-tab', (win, id) => isNum(id) && win.selectTab(id));
  onUi('ui:close-tab', (win, id) => isNum(id) && win.closeTab(id));
  onUi('ui:move-tab', (win, id, index) => isNum(id) && isNum(index) && win.moveTab(id, index));
  onUi('ui:toggle-mute', (win, id) => {
    const tab = win.tabs.find((t) => t.id === id);
    if (tab) {
      tab.wc.setAudioMuted(!tab.wc.isAudioMuted());
      win.queueState();
    }
  });
  onUi(
    'ui:navigate',
    (win, text, newTab) => isStr(text) && win.navigate(text, { newTab: Boolean(newTab) }),
  );
  onUi('ui:open-url', (win, url, mode) => {
    if (!isStr(url)) return;
    if (mode === 'new-tab') win.createTab({ url, afterActive: true });
    else if (mode === 'background') win.createTab({ url, active: false, afterActive: true });
    else if (mode === 'peek') win.openPeek({ url });
    else win.activeTab?.load(url);
  });
  onUi('ui:insets', (win, insets) => {
    const i = insets as Record<string, unknown> | null;
    if (i && isNum(i.top) && isNum(i.left) && isNum(i.right) && isNum(i.bottom)) {
      win.setInsets({ top: i.top, left: i.left, right: i.right, bottom: i.bottom });
    }
  });

  // Spaces
  onUi('space:select', (win, id) => isStr(id) && win.selectSpace(id));
  onUi('space:create', (win) => win.newSpace());
  onUi('space:rename', (_win, id, name) => isStr(id) && isStr(name) && updateSpace(id, { name }));
  onUi(
    'space:color',
    (_win, id, color) =>
      isStr(id) && isStr(color) && updateSpace(id, { color: color as SpaceColor }),
  );
  onUi(
    'space:menu',
    (win, id, x, y) => isStr(id) && isNum(x) && isNum(y) && win.showSpaceMenu(id, x, y),
  );

  // Split view, command palette, Peek
  onUi('split:toggle', (win, withId) => win.toggleSplit(isNum(withId) ? withId : undefined));
  handleUi('palette:query', (win, text) => win.paletteQuery(isStr(text) ? text : ''));
  onUi('palette:run', (win, id, newTab) => isStr(id) && win.runPaletteItem(id, Boolean(newTab)));
  onUi('palette:close', (win) => win.closePalette());
  onUi('peek:open-tab', (win) => win.promotePeek());
  onUi('peek:close', (win) => win.closePeek());
  onUi('ui:menu', (win, x, y) => isNum(x) && isNum(y) && win.showAppMenu(x, y));
  onUi(
    'ui:tab-menu',
    (win, id, x, y) => isNum(id) && isNum(x) && isNum(y) && win.showTabMenu(id, x, y),
  );
  onUi(
    'ui:bookmark-menu',
    (win, url, x, y) => isStr(url) && isNum(x) && isNum(y) && win.showBookmarkMenu(url, x, y),
  );
  onUi('ui:focus-page', (win) => win.activeTab?.wc.focus());

  onUi('omnibox:input', (win, text, bounds) => {
    if (isStr(text) && bounds && typeof bounds === 'object')
      void win.querySuggestions(text, bounds as Bounds);
  });
  handleUi('omnibox:move', (win, step) => (isNum(step) ? win.moveSuggestion(step) : null));
  onUi(
    'omnibox:commit',
    (win, text, newTab) => isStr(text) && win.commitAddress(text, Boolean(newTab)),
  );
  onUi('omnibox:close', (win, soon) => (soon ? win.closeSuggestionsSoon() : win.hideSuggestions()));
  onUi('overlay:pick', (win, index) => isNum(index) && win.pickSuggestion(index));

  onUi(
    'find:query',
    (win, text, forward, findNext) =>
      isStr(text) && win.find(text, forward !== false, Boolean(findNext)),
  );
  onUi('find:stop', (win) => win.stopFind());

  // ---- Internal pages ---------------------------------------------------
  ipcMain.handle('page:call', (event, method: unknown, ...args: unknown[]) => {
    if (!internalPageSender(event)) throw new Error('Not allowed');
    const fn = isStr(method) ? pageApi[method] : undefined;
    if (!fn) throw new Error(`Unknown method ${String(method)}`);
    return fn({ sender: event.sender, win: windowForTab(event.sender) }, ...args);
  });

  // ---- Muvance account --------------------------------------------------
  // The sign-in window is not a browser window, so it is checked separately.
  ipcMain.handle('account:sign-in', (event, identifier: unknown, password: unknown) => {
    if (!isSignInWindow(event.sender)) throw new Error('Not allowed');
    if (!isStr(identifier) || !isStr(password))
      return { ok: false, message: 'Enter your details.' };
    return signInFromWindow(identifier.trim().slice(0, 200), password.slice(0, 200));
  });
  ipcMain.handle('account:continue', (event) => {
    if (!isSignInWindow(event.sender)) throw new Error('Not allowed');
    return continueAfterPasswordChange();
  });
  ipcMain.on('account:open-site', (event, path: unknown) => {
    if (!isSignInWindow(event.sender)) return;
    openAccountsSite(path === '/set-password' ? path : '');
  });
  ipcMain.on('account:quit', (event) => {
    if (isSignInWindow(event.sender)) app.quit();
  });
  onUi('account:menu', (win, x, y) => isNum(x) && isNum(y) && win.showAccountMenu(x, y));
  accountEvents.on('changed', (account) => {
    broadcastToUis('account:changed', account);
    broadcastToPages('account', account);
  });

  // ---- Change notifications ---------------------------------------------
  profileEvents.on('spaces', (spaces: Space[]) => broadcastToUis('spaces:changed', spaces));
  profileEvents.on('settings', (settings: Settings) => {
    broadcastToUis('settings:changed', settings);
    broadcastToPages('settings', settings);
  });
  profileEvents.on('bookmarks', () => {
    const list = listBookmarks();
    broadcastToUis('bookmarks:changed', list);
    broadcastToPages('bookmarks', list);
  });
  profileEvents.on('history', () => broadcastToPages('history'));
  launcherEvents.on('changed', (state) => broadcastToPages('shortcuts', state));
  profileEvents.on('extensions', () => broadcastToPages('extensions'));
  downloadEvents.on('changed', (list) => {
    broadcastToUis('downloads:changed', list);
    broadcastToPages('downloads', list);
  });
}
