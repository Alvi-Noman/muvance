import {
  BrowserWindow,
  ClipboardItem,
  Menu,
  MenuItem,
  clipboard,
  dialog,
  nativeTheme,
  session as electronSession,
  type MenuItemConstructorOptions,
  type Rectangle,
  type Session,
  type WebContents,
  type WebContentsViewConstructorOptions,
} from 'electron';
import buildChromeContextMenu from 'electron-chrome-context-menu';
import fs from 'node:fs';
import os from 'node:os';
import type {
  BrowserCommand,
  FindResult,
  PeekState,
  Space,
  SuggestionsState,
  WindowState,
} from '../shared/types';
import { INTERNAL_SCHEME, NEW_TAB_URL, cleanUrl, resolveInput } from '../shared/url';
import { ACCOUNTS_URL, currentAccount, signOutAndLock } from './account';
import { getExtensions, getNewTabUrl } from './extensions';
import { toggleBreak } from './monitor';
import { OverlayView } from './overlay-view';
import { paletteItems } from './palette';
import { APP_ICON, CHROME_UI_URL, UI_PRELOAD } from './paths';
import {
  SPACE_COLORS,
  addBookmark,
  createSpace,
  defaultSpaceId,
  deleteSpace,
  getSettings,
  hasSpace,
  isBookmarked,
  listSpaces,
  removeBookmark,
  updateSettings,
  updateSpace,
} from './profile';
import { shortcutFor } from './shortcuts';
import { localSuggestions, remoteSuggestions } from './suggestions';
import { Tab, type TabHost } from './tab';
import { windowEvents } from './window-events';

/** Height of the top bar; the Windows caption buttons sit at its right end. */
const TOPBAR_HEIGHT = 44;
const FOCUS_TOPBAR_HEIGHT = 30;
const PAGE_RADIUS = 10;
const SPLIT_GAP = 8;
const PRIVATE_SPACE = 'private';

/** Windows 11 22H2+ can draw Mica glass behind the window. */
const MICA = process.platform === 'win32' && Number(os.release().split('.')[2] ?? 0) >= 22621;

export interface WindowOptions {
  isPrivate?: boolean;
  urls?: string[];
  /** Space of each tab in `urls`. */
  spaces?: string[];
  /** Space to show. */
  space?: string;
  active?: number;
  bounds?: { x: number; y: number; width: number; height: number };
  maximized?: boolean;
}

interface Insets {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

function symbolColor(isPrivate: boolean): string {
  return isPrivate || nativeTheme.shouldUseDarkColors ? '#f4f4f8' : '#16161d';
}

function solidBackground(isPrivate: boolean): string {
  return isPrivate || nativeTheme.shouldUseDarkColors ? '#0d0d14' : '#eceef4';
}

let privateCounter = 0;

export class ShellWindow implements TabHost {
  static readonly all = new Set<ShellWindow>();

  readonly win: BrowserWindow;
  readonly isPrivate: boolean;
  readonly session: Session;
  /** Every tab in the window, across all spaces. */
  tabs: Tab[] = [];
  activeTab: Tab | null = null;
  spaceId: string;
  /** Two tabs shown side by side. */
  split: [Tab, Tab] | null = null;
  focusMode = false;

  private insets: Insets = { top: TOPBAR_HEIGHT, left: 264, right: 8, bottom: 8 };
  private htmlFullscreen = false;
  private closedTabs: { url: string; spaceId: string }[] = [];
  /** Most recently used tabs first, for split view and returning to a space. */
  private recent: Tab[] = [];
  private stateQueued = false;

  private readonly suggestOverlay: OverlayView;
  private readonly paletteOverlay: OverlayView;
  private readonly peekOverlay: OverlayView;
  private suggestions: SuggestionsState = { items: [], selected: 0 };
  private suggestionQuery = '';
  private suggestionBounds = { x: 0, y: 0, width: 400 };
  private suggestHideTimer: NodeJS.Timeout | null = null;
  private peek: Tab | null = null;

  constructor(options: WindowOptions = {}) {
    this.isPrivate = options.isPrivate ?? false;
    this.session = this.isPrivate
      ? electronSession.fromPartition(`muvance-private-${++privateCounter}`)
      : electronSession.defaultSession;
    if (this.isPrivate) windowEvents.emit('private-session', this.session);
    this.spaceId = this.isPrivate
      ? PRIVATE_SPACE
      : hasSpace(options.space)
        ? options.space
        : defaultSpaceId();

    this.win = new BrowserWindow({
      width: options.bounds?.width ?? 1320,
      height: options.bounds?.height ?? 840,
      x: options.bounds?.x,
      y: options.bounds?.y,
      minWidth: 560,
      minHeight: 360,
      show: false,
      title: 'Muvance Browser',
      icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
      backgroundColor: MICA ? '#00000000' : solidBackground(this.isPrivate),
      backgroundMaterial: MICA ? 'mica' : undefined,
      titleBarStyle: 'hidden',
      titleBarOverlay: {
        color: '#00000000',
        symbolColor: symbolColor(this.isPrivate),
        height: TOPBAR_HEIGHT,
      },
      webPreferences: {
        // The browser UI always lives in the main session, where extension icons are served.
        session: electronSession.defaultSession,
        preload: UI_PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: true,
      },
    });

    this.suggestOverlay = new OverlayView(this.win, 'suggest');
    this.paletteOverlay = new OverlayView(this.win, 'palette');
    this.peekOverlay = new OverlayView(this.win, 'peek');

    const ui = this.win.webContents;
    ui.setVisualZoomLevelLimits(1, 1).catch(() => {});
    ui.on('before-input-event', (event, input) => this.handleShortcut(event, input));
    ui.on('did-finish-load', () => this.sendState());
    ui.setWindowOpenHandler(() => ({ action: 'deny' }));
    ui.on('will-navigate', (e) => e.preventDefault());
    ui.loadURL(CHROME_UI_URL).catch((err) => console.error('UI failed to load', err));

    this.win.once('ready-to-show', () => {
      if (options.maximized) this.win.maximize();
      this.win.show();
    });

    const relayout = () => {
      this.layout();
      this.sendState();
    };
    this.win.on('resize', () => this.layout());
    this.win.on('maximize', relayout);
    this.win.on('unmaximize', relayout);
    this.win.on('enter-full-screen', relayout);
    this.win.on('leave-full-screen', () => {
      this.htmlFullscreen = false;
      relayout();
    });
    this.win.on('focus', () => {
      if (this.activeTab) this.extensions?.selectTab(this.activeTab.wc);
      windowEvents.emit('focused', this);
    });
    this.win.on('blur', () => this.hideSuggestions());
    this.win.on('app-command', (_e, command) => {
      if (command === 'browser-backward') this.runCommand('back');
      if (command === 'browser-forward') this.runCommand('forward');
    });
    this.win.on('closed', () => {
      ShellWindow.all.delete(this);
      for (const tab of this.tabs) tab.destroy();
      this.peek?.destroy();
      this.tabs = [];
      this.suggestOverlay.destroy();
      this.paletteOverlay.destroy();
      this.peekOverlay.destroy();
      windowEvents.emit('closed', this);
    });

    ShellWindow.all.add(this);

    const urls = options.urls?.length ? options.urls : [getNewTabUrl()];
    urls.forEach((url, i) => {
      const space = this.isPrivate
        ? PRIVATE_SPACE
        : hasSpace(options.spaces?.[i])
          ? options.spaces![i]!
          : this.spaceId;
      this.createTab({ url, active: false, index: i, spaceId: space });
    });
    const preferred = this.tabs[options.active ?? 0];
    const active =
      preferred && preferred.spaceId === this.spaceId
        ? preferred
        : (this.spaceTabs()[0] ?? this.createTab({ active: false }));
    this.selectTab(active.id);
  }

  /**
   * Chrome extension support, or null in private windows: extensions are not loaded in
   * private sessions, and registering a tab from another session hangs the extension library.
   */
  private get extensions() {
    return this.isPrivate ? null : getExtensions();
  }

  get id(): number {
    return this.win.id;
  }

  get ui(): WebContents {
    return this.win.webContents;
  }

  isOverlay(wc: WebContents): boolean {
    return [this.suggestOverlay, this.paletteOverlay, this.peekOverlay].some(
      (o) => o.webContents === wc,
    );
  }

  /** Tabs of the space on screen, in order. */
  spaceTabs(spaceId = this.spaceId): Tab[] {
    return this.tabs.filter((t) => t.spaceId === spaceId);
  }

  // ---- Tabs ---------------------------------------------------------------

  createTab(opts: {
    url?: string;
    active?: boolean;
    index?: number;
    fromOpener?: WebContentsViewConstructorOptions;
    afterActive?: boolean;
    spaceId?: string;
  }): Tab {
    const tab = new Tab(this, {
      session: this.session,
      url: opts.url ?? getNewTabUrl(),
      fromOpener: opts.fromOpener,
      isPrivate: this.isPrivate,
      spaceId: opts.spaceId ?? this.spaceId,
    });
    let index = opts.index ?? this.tabs.length;
    if (opts.afterActive && this.activeTab) index = this.tabs.indexOf(this.activeTab) + 1;
    this.tabs.splice(index, 0, tab);
    this.mountTab(tab);
    if (opts.active !== false) this.selectTab(tab.id);
    else this.queueState();
    return tab;
  }

  private mountTab(tab: Tab): void {
    tab.view.setVisible(false);
    tab.view.setBorderRadius(PAGE_RADIUS);
    this.win.contentView.addChildView(tab.view);
    this.raiseOverlays();
    this.extensions?.addTab(tab.wc, this.win);
  }

  private raiseOverlays(): void {
    this.peekOverlay.raise();
    if (this.peek && this.peekOverlay.shown) this.win.contentView.addChildView(this.peek.view);
    this.suggestOverlay.raise();
    this.paletteOverlay.raise();
  }

  /** TabHost: wires the per-tab behaviour that needs to know about this window. */
  configureTab(tab: Tab): void {
    const wc = tab.wc;
    wc.on('before-input-event', (event, input) => {
      if (tab === this.peek && input.type === 'keyDown' && input.key === 'Escape') {
        event.preventDefault();
        this.closePeek();
        return;
      }
      this.handleShortcut(event, input);
    });

    // Clicking into one side of a split makes it the tab the toolbar acts on.
    wc.on('focus', () => {
      if (this.split?.includes(tab) && this.activeTab !== tab) {
        this.activeTab = tab;
        this.touch(tab);
        this.extensions?.selectTab(tab.wc);
        this.queueState();
      }
    });

    wc.setWindowOpenHandler((details) => {
      const { url, disposition, features } = details;
      if (url.startsWith(`${INTERNAL_SCHEME}:`) && !wc.getURL().startsWith(`${INTERNAL_SCHEME}:`)) {
        return { action: 'deny' };
      }
      if (disposition === 'new-window' && features) {
        // Sized popups (sign-in windows, payment flows) stay real popups so window.opener works.
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
            webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
          },
        };
      }
      if (disposition === 'new-window') {
        // Shift+click: Peek at the link instead of opening a window.
        return {
          action: 'allow',
          createWindow: (options) =>
            this.openPeek({ fromOpener: options as WebContentsViewConstructorOptions }).wc,
        };
      }
      return {
        action: 'allow',
        createWindow: (options) =>
          this.createTab({
            fromOpener: options as WebContentsViewConstructorOptions,
            active: disposition !== 'background-tab',
            afterActive: true,
            spaceId: tab.spaceId,
          }).wc,
      };
    });

    // Web pages may not navigate themselves to muvance:// pages, like Chrome with chrome://.
    wc.on('will-navigate', (event) => {
      if (
        event.url.startsWith(`${INTERNAL_SCHEME}:`) &&
        !wc.getURL().startsWith(`${INTERNAL_SCHEME}:`) &&
        wc.getURL() !== ''
      ) {
        event.preventDefault();
      }
    });

    wc.on('found-in-page', (_e, result) => {
      if (tab !== this.activeTab) return;
      const payload: FindResult = { active: result.activeMatchOrdinal, total: result.matches };
      this.ui.send('find:result', payload);
    });

    wc.on('context-menu', (_e, params) => {
      const menu = buildChromeContextMenu({
        params,
        webContents: wc,
        extensionMenuItems: this.extensions?.getContextMenuItems(wc, params) ?? [],
        openLink: (url, disposition) => {
          if (disposition === 'new-window') {
            windowEvents.emit('open-window', { urls: [url], isPrivate: this.isPrivate });
          } else if (disposition === 'default') {
            tab.load(url);
          } else {
            this.createTab({ url, active: disposition === 'foreground-tab', afterActive: true });
          }
        },
      });
      if (params.linkURL && /^https?:/.test(params.linkURL)) {
        menu.insert(
          0,
          new MenuItem({
            label: 'Peek at link',
            click: () => this.openPeek({ url: params.linkURL }),
          }),
        );
        menu.insert(
          1,
          new MenuItem({
            label: 'Copy clean link',
            click: () => this.copyText(cleanUrl(params.linkURL), 'Clean link copied'),
          }),
        );
        menu.insert(2, new MenuItem({ type: 'separator' }));
      }
      menu.popup({ window: this.win });
    });
  }

  private touch(tab: Tab): void {
    this.recent = [tab, ...this.recent.filter((t) => t !== tab)].slice(0, 50);
  }

  selectTab(id: number): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    if (tab.spaceId !== this.spaceId) this.spaceId = tab.spaceId;
    if (this.split && !this.split.includes(tab)) this.split = null;

    const previous = this.activeTab;
    this.activeTab = tab;
    this.touch(tab);
    if (previous && previous !== tab) {
      if (!previous.isDestroyed) previous.wc.stopFindInPage('clearSelection');
      this.ui.send('find:close');
    }
    this.closePeek();
    this.layout();
    this.extensions?.selectTab(tab.wc);
    this.hideSuggestions();
    const blank = tab.url === NEW_TAB_URL || tab.url === '' || tab.url === getNewTabUrl();
    if (blank) this.focusAddressBar();
    else tab.wc.focus();
    this.updateTitle();
    this.queueState();
  }

  closeTab(id: number): void {
    const index = this.tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    const tab = this.tabs[index]!;
    const spaceList = this.spaceTabs(tab.spaceId);
    const posInSpace = spaceList.indexOf(tab);
    if (tab.url && !this.isPrivate) {
      this.closedTabs.push({ url: tab.url, spaceId: tab.spaceId });
      if (this.closedTabs.length > 25) this.closedTabs.shift();
    }
    if (this.split?.includes(tab)) this.split = null;
    this.tabs.splice(index, 1);
    this.recent = this.recent.filter((t) => t !== tab);
    this.win.contentView.removeChildView(tab.view);
    tab.destroy();

    if (this.tabs.length === 0) {
      this.activeTab = null;
      this.win.close();
      return;
    }
    if (this.activeTab === tab) {
      this.activeTab = null;
      const remaining = this.spaceTabs(tab.spaceId);
      if (remaining.length === 0) {
        // Closing a space's last tab goes back to the most recent tab in another space.
        const elsewhere = this.recent.find((t) => t.spaceId !== tab.spaceId) ?? this.tabs[0]!;
        this.selectTab(elsewhere.id);
      } else {
        this.selectTab(remaining[Math.min(posInSpace, remaining.length - 1)]!.id);
      }
    } else {
      this.layout();
      this.queueState();
    }
  }

  /** Moves a tab within its space, `toIndex` counted among that space's tabs. */
  moveTab(id: number, toIndex: number): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const others = this.spaceTabs(tab.spaceId).filter((t) => t !== tab);
    const anchor = others[Math.max(0, Math.min(toIndex, others.length))];
    this.tabs.splice(this.tabs.indexOf(tab), 1);
    const at = anchor ? this.tabs.indexOf(anchor) : this.tabs.length;
    this.tabs.splice(at < 0 ? this.tabs.length : at, 0, tab);
    this.queueState();
  }

  findTabByWebContents(wc: WebContents): Tab | undefined {
    return this.tabs.find((t) => t.wc === wc) ?? (this.peek?.wc === wc ? this.peek : undefined);
  }

  onTabChanged(tab: Tab): void {
    if (tab === this.peek) {
      void this.peekOverlay.send('overlay:peek', this.peekState());
      return;
    }
    if (tab === this.activeTab) this.updateTitle();
    this.queueState();
  }

  private updateTitle(): void {
    const title = this.activeTab?.getState().title;
    if (!this.win.isDestroyed()) {
      this.win.setTitle(title ? `${title} - Muvance Browser` : 'Muvance Browser');
    }
  }

  onTabFullscreen(_tab: Tab, fullscreen: boolean): void {
    this.htmlFullscreen = fullscreen;
    if (fullscreen !== this.win.isFullScreen()) this.win.setFullScreen(fullscreen);
    this.layout();
  }

  // ---- Spaces -------------------------------------------------------------

  selectSpace(id: string): void {
    if (this.isPrivate || id === this.spaceId || !hasSpace(id)) return;
    this.spaceId = id;
    this.split = null;
    const last = this.recent.find((t) => t.spaceId === id) ?? this.spaceTabs(id)[0];
    if (last) this.selectTab(last.id);
    else this.createTab({ spaceId: id });
  }

  stepSpace(step: 1 | -1): void {
    const spaces = listSpaces();
    const i = spaces.findIndex((s) => s.id === this.spaceId);
    const next = spaces[(i + step + spaces.length) % spaces.length];
    if (next) this.selectSpace(next.id);
  }

  newSpace(): void {
    if (this.isPrivate) return;
    const space = createSpace();
    this.selectSpace(space.id);
    this.ui.send('ui:space-rename', space.id);
  }

  moveTabToSpace(tab: Tab, spaceId: string): void {
    if (tab.spaceId === spaceId || !hasSpace(spaceId)) return;
    const wasActive = tab === this.activeTab;
    const fromSpace = tab.spaceId;
    if (this.split?.includes(tab)) this.split = null;
    tab.spaceId = spaceId;
    if (wasActive) {
      const remaining = this.spaceTabs(fromSpace);
      if (remaining.length) this.selectTab(remaining[0]!.id);
      else this.createTab({ spaceId: fromSpace });
    } else {
      this.layout();
      this.queueState();
    }
  }

  /** Called by the window manager when a space is deleted anywhere. */
  onSpaceDeleted(id: string): void {
    const fallback = defaultSpaceId();
    for (const tab of this.tabs) if (tab.spaceId === id) tab.spaceId = fallback;
    if (this.spaceId === id) {
      this.spaceId = fallback;
      const tab = this.recent.find((t) => t.spaceId === fallback) ?? this.spaceTabs()[0];
      if (tab) this.selectTab(tab.id);
    }
    this.queueState();
  }

  showSpaceMenu(id: string, x: number, y: number): void {
    const space = listSpaces().find((s) => s.id === id);
    if (!space) return;
    const template: MenuItemConstructorOptions[] = [
      { label: 'Rename', click: () => this.ui.send('ui:space-rename', id) },
      {
        label: 'Color',
        submenu: SPACE_COLORS.map((color) => ({
          label: color[0]!.toUpperCase() + color.slice(1),
          type: 'radio' as const,
          checked: space.color === color,
          click: () => updateSpace(id, { color }),
        })),
      },
      { type: 'separator' },
      {
        label: 'Delete space',
        enabled: listSpaces().length > 1,
        click: async () => {
          const count = ShellWindow.countTabsInSpace(id);
          const { response } = await dialog.showMessageBox(this.win, {
            type: 'warning',
            buttons: ['Delete', 'Cancel'],
            defaultId: 1,
            cancelId: 1,
            message: `Delete the “${space.name}” space?`,
            detail: count
              ? `Its ${count} tab${count === 1 ? '' : 's'} move to your first space.`
              : 'It has no open tabs.',
          });
          if (response === 0 && deleteSpace(id)) windowEvents.emit('space-deleted', id);
        },
      },
    ];
    Menu.buildFromTemplate(template).popup({
      window: this.win,
      x: Math.round(x),
      y: Math.round(y),
    });
  }

  static countTabsInSpace(id: string): number {
    let n = 0;
    for (const w of ShellWindow.all) n += w.tabs.filter((t) => t.spaceId === id).length;
    return n;
  }

  // ---- Split view ---------------------------------------------------------

  toggleSplit(withTabId?: number): void {
    if (this.split && withTabId === undefined) {
      this.split = null;
      this.layout();
      this.queueState();
      return;
    }
    const active = this.activeTab;
    if (!active) return;
    let partner = withTabId !== undefined ? this.tabs.find((t) => t.id === withTabId) : undefined;
    partner ??= this.recent.find((t) => t !== active && t.spaceId === active.spaceId);
    if (!partner || partner === active) {
      partner = this.createTab({ active: false, spaceId: active.spaceId, afterActive: true });
    }
    if (partner.spaceId !== active.spaceId) partner.spaceId = active.spaceId;
    this.split = [active, partner];
    this.layout();
    this.toast('Split view: click a side to work in it');
    this.queueState();
  }

  // ---- Focus mode ---------------------------------------------------------

  toggleFocusMode(): void {
    this.focusMode = !this.focusMode;
    this.win.setTitleBarOverlay({
      color: '#00000000',
      symbolColor: symbolColor(this.isPrivate),
      height: this.focusMode ? FOCUS_TOPBAR_HEIGHT : TOPBAR_HEIGHT,
    });
    if (this.focusMode) this.toast('Focus mode: Ctrl+Shift+F to exit, left edge for tabs');
    this.queueState();
  }

  // ---- Layout & state -----------------------------------------------------

  setInsets(insets: Insets): void {
    const clamp = (n: number) => Math.max(0, Math.min(Math.round(n), 800));
    const next = {
      top: clamp(insets.top),
      left: clamp(insets.left),
      right: clamp(insets.right),
      bottom: clamp(insets.bottom),
    };
    const cur = this.insets;
    if (
      next.top === cur.top &&
      next.left === cur.left &&
      next.right === cur.right &&
      next.bottom === cur.bottom
    ) {
      return;
    }
    this.insets = next;
    this.layout();
  }

  /** The area pages are drawn in. */
  contentRect(): Rectangle {
    const { width, height } = this.win.getContentBounds();
    if (this.htmlFullscreen || this.win.isFullScreen()) return { x: 0, y: 0, width, height };
    const { top, left, right, bottom } = this.insets;
    return {
      x: left,
      y: top,
      width: Math.max(0, width - left - right),
      height: Math.max(0, height - top - bottom),
    };
  }

  layout(): void {
    if (this.win.isDestroyed()) return;
    const rect = this.contentRect();
    const full = this.htmlFullscreen || this.win.isFullScreen();
    const visible = new Set<Tab>();

    if (this.split && !full) {
      const [a, b] = this.split;
      const half = Math.floor((rect.width - SPLIT_GAP) / 2);
      a.view.setBounds({ ...rect, width: half });
      b.view.setBounds({
        ...rect,
        x: rect.x + half + SPLIT_GAP,
        width: rect.width - half - SPLIT_GAP,
      });
      visible.add(a).add(b);
    } else if (this.activeTab) {
      this.activeTab.view.setBounds(rect);
      visible.add(this.activeTab);
    }
    for (const tab of this.tabs) {
      tab.view.setBorderRadius(full ? 0 : PAGE_RADIUS);
      tab.view.setVisible(visible.has(tab));
    }
    if (this.peek) this.layoutPeek();
  }

  queueState(): void {
    if (this.stateQueued) return;
    this.stateQueued = true;
    setImmediate(() => {
      this.stateQueued = false;
      this.sendState();
    });
    windowEvents.emit('changed', this);
  }

  getState(): WindowState {
    return {
      windowId: this.id,
      isPrivate: this.isPrivate,
      tabs: this.tabs.filter((t) => !t.isDestroyed).map((t) => t.getState()),
      activeTabId: this.activeTab?.id ?? null,
      maximized: !this.win.isDestroyed() && this.win.isMaximized(),
      fullscreen: !this.win.isDestroyed() && this.win.isFullScreen(),
      spaceId: this.spaceId,
      split: this.split ? [this.split[0].id, this.split[1].id] : null,
      focusMode: this.focusMode,
      mica: MICA,
    };
  }

  sendState(): void {
    if (this.win.isDestroyed() || this.ui.isDestroyed()) return;
    this.ui.send('window:state', this.getState());
  }

  updateTheme(): void {
    if (this.win.isDestroyed()) return;
    this.win.setTitleBarOverlay({
      color: '#00000000',
      symbolColor: symbolColor(this.isPrivate),
      height: this.focusMode ? FOCUS_TOPBAR_HEIGHT : TOPBAR_HEIGHT,
    });
    if (!MICA) this.win.setBackgroundColor(solidBackground(this.isPrivate));
  }

  toast(text: string, ms = 2600): void {
    if (!this.ui.isDestroyed()) this.ui.send('ui:toast', text, ms);
  }

  private copyText(text: string, message: string): void {
    clipboard
      .writeText(text)
      .then(() => this.toast(message))
      .catch(() => this.toast('Could not copy'));
  }

  // ---- Navigation ---------------------------------------------------------

  navigate(input: string, opts: { newTab?: boolean } = {}): void {
    const url = resolveInput(input, getSettings());
    this.hideSuggestions();
    if (opts.newTab || !this.activeTab) {
      this.createTab({ url, afterActive: true });
      return;
    }
    this.activeTab.load(url);
    this.activeTab.wc.focus();
  }

  private homeUrl(): string {
    const { homepage } = getSettings();
    return homepage === 'newtab' || !homepage ? getNewTabUrl() : homepage;
  }

  openPage(url: string): void {
    const existing = this.spaceTabs().find(
      (t) => t.url.replace(/\/$/, '') === url.replace(/\/$/, ''),
    );
    if (existing) this.selectTab(existing.id);
    else this.createTab({ url, afterActive: true });
  }

  focusAddressBar(): void {
    this.ui.focus();
    this.ui.send('ui:focus-address');
  }

  runCommand(command: BrowserCommand): void {
    const tab = this.activeTab;
    const wc = tab && !tab.isDestroyed ? tab.wc : null;
    switch (command) {
      case 'new-tab':
        this.createTab({});
        break;
      case 'new-window':
        windowEvents.emit('open-window', { isPrivate: false });
        break;
      case 'new-private-window':
        // Muvance Browser is a work browser: no private windows.
        this.toast('Private windows are turned off in Muvance Browser');
        break;
      case 'toggle-break': {
        const status = toggleBreak();
        this.toast(
          status.onBreak
            ? 'Break started. Press the break button again when you are back.'
            : status.tracking
              ? 'Welcome back! Break ended.'
              : 'Breaks are only needed during work hours.',
        );
        break;
      }
      case 'close-tab':
        if (tab) this.closeTab(tab.id);
        break;
      case 'reopen-closed-tab': {
        const closed = this.closedTabs.pop();
        if (closed) {
          this.createTab({
            url: closed.url,
            spaceId: hasSpace(closed.spaceId) || this.isPrivate ? closed.spaceId : this.spaceId,
          });
        }
        break;
      }
      case 'next-tab':
      case 'previous-tab': {
        const list = this.spaceTabs();
        if (!tab || list.length < 2) break;
        const i = list.indexOf(tab);
        const step = command === 'next-tab' ? 1 : -1;
        this.selectTab(list[(i + step + list.length) % list.length]!.id);
        break;
      }
      case 'back':
        if (wc?.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        break;
      case 'forward':
        if (wc?.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
        break;
      case 'reload':
        tab?.reload();
        break;
      case 'hard-reload':
        tab?.reload(true);
        break;
      case 'stop':
        wc?.stop();
        break;
      case 'home':
        tab?.load(this.homeUrl());
        break;
      case 'focus-address':
        this.focusAddressBar();
        break;
      case 'find':
        this.ui.focus();
        this.ui.send('find:open');
        break;
      case 'zoom-in':
        tab?.zoom(1);
        break;
      case 'zoom-out':
        tab?.zoom(-1);
        break;
      case 'zoom-reset':
        tab?.zoom(0);
        break;
      case 'bookmark-page':
        if (tab && /^(https?|file):/.test(tab.url)) {
          if (isBookmarked(tab.url)) {
            removeBookmark(tab.url);
            this.toast('Removed from favorites');
          } else {
            addBookmark(tab.url, tab.getState().title);
            this.toast('Added to favorites');
          }
        }
        break;
      case 'toggle-bookmarks-bar':
        updateSettings({ showBookmarksBar: !getSettings().showBookmarksBar });
        break;
      case 'toggle-sidebar':
        updateSettings({ sidebarCollapsed: !getSettings().sidebarCollapsed });
        break;
      case 'history':
        this.openPage('muvance://history/');
        break;
      case 'downloads':
        this.openPage('muvance://downloads/');
        break;
      case 'bookmarks':
        this.openPage('muvance://bookmarks/');
        break;
      case 'extensions':
        this.openPage('muvance://extensions/');
        break;
      case 'settings':
        this.openPage('muvance://settings/');
        break;
      case 'about':
        this.openPage('muvance://about/');
        break;
      case 'devtools':
        if (wc) {
          if (wc.isDevToolsOpened()) wc.closeDevTools();
          else wc.openDevTools({ mode: 'right' });
        }
        break;
      case 'print':
        wc?.print();
        break;
      case 'save-page':
        if (wc) void this.savePage(wc);
        break;
      case 'view-source':
        if (tab && /^https?:/.test(tab.url))
          this.createTab({ url: `view-source:${tab.url}`, afterActive: true });
        break;
      case 'fullscreen':
        if (this.htmlFullscreen && wc) {
          wc.executeJavaScript('document.exitFullscreen && document.exitFullscreen()').catch(
            () => {},
          );
        } else {
          this.win.setFullScreen(!this.win.isFullScreen());
        }
        break;
      case 'command-palette':
        void this.openPalette();
        break;
      case 'split-view':
        this.toggleSplit();
        break;
      case 'focus-mode':
        this.toggleFocusMode();
        break;
      case 'new-space':
        this.newSpace();
        break;
      case 'next-space':
        this.stepSpace(1);
        break;
      case 'previous-space':
        this.stepSpace(-1);
        break;
      case 'screenshot':
        if (wc) {
          void wc.capturePage().then((image) => {
            const png = new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' });
            return clipboard
              .write([new ClipboardItem({ 'image/png': png })])
              .then(() => this.toast('Screenshot copied to clipboard'));
          });
        }
        break;
      case 'copy-clean-link':
        if (tab && /^https?:/.test(tab.url)) {
          const clean = cleanUrl(tab.url);
          this.copyText(
            clean,
            clean === tab.url ? 'Link copied' : 'Clean link copied, trackers removed',
          );
        }
        break;
    }
  }

  private async savePage(wc: WebContents): Promise<void> {
    const name = (wc.getTitle() || 'page')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .trim()
      .slice(0, 120);
    const result = await dialog.showSaveDialog(this.win, {
      defaultPath: `${getSettings().downloadsDir}\\${name}.html`,
      filters: [
        { name: 'Webpage, complete', extensions: ['html'] },
        { name: 'Webpage, HTML only', extensions: ['htm'] },
      ],
    });
    if (result.canceled || !result.filePath) return;
    const type = result.filePath.endsWith('.htm') ? 'HTMLOnly' : 'HTMLComplete';
    await wc.savePage(result.filePath, type).catch((err) => {
      dialog.showErrorBox('Could not save page', String(err));
    });
  }

  private handleShortcut(event: Electron.Event, input: Electron.Input): void {
    const shortcut = shortcutFor(input);
    if (!shortcut) return;
    event.preventDefault();
    if ('selectTab' in shortcut) {
      const list = this.spaceTabs();
      const tab = shortcut.selectTab < 0 ? list.at(-1) : list[shortcut.selectTab];
      if (tab) this.selectTab(tab.id);
      return;
    }
    if ('selectSpace' in shortcut) {
      const space = listSpaces()[shortcut.selectSpace];
      if (space) this.selectSpace(space.id);
      return;
    }
    this.runCommand(shortcut.command);
  }

  /** Colour and mode the floating overlays should draw with. */
  private overlayTheme() {
    const space = listSpaces().find((sp) => sp.id === this.spaceId);
    return { color: this.isPrivate ? null : (space?.color ?? 'violet'), isPrivate: this.isPrivate };
  }

  // ---- Address-bar suggestions -------------------------------------------

  async querySuggestions(
    text: string,
    bounds: { x: number; y: number; width: number },
  ): Promise<void> {
    this.suggestionQuery = text;
    this.suggestionBounds = bounds;
    const local = localSuggestions(text);
    this.suggestions = { items: local, selected: 0 };
    await this.renderSuggestions();
    const remote = await remoteSuggestions(text);
    if (this.suggestionQuery !== text || remote.length === 0) return;
    const seen = new Set(local.map((s) => s.url));
    const merged = [...local, ...remote.filter((s) => !seen.has(s.url))].slice(0, 9);
    this.suggestions = { items: merged, selected: this.suggestions.selected };
    await this.renderSuggestions();
  }

  private async renderSuggestions(): Promise<void> {
    if (this.suggestions.items.length === 0) {
      this.hideSuggestions();
      return;
    }
    const { x, y, width } = this.suggestionBounds;
    const margin = 14;
    const height = this.suggestions.items.length * 40 + 14;
    await this.suggestOverlay.send('overlay:theme', this.overlayTheme());
    await this.suggestOverlay.send('overlay:suggestions', this.suggestions);
    if (!this.suggestionQuery) return;
    await this.suggestOverlay.show({
      x: Math.max(0, x - margin),
      y: y - 2,
      width: width + margin * 2,
      height: height + margin * 2,
    });
  }

  /** Moves the highlighted suggestion and returns the text the address bar should show. */
  moveSuggestion(step: number): string | null {
    const count = this.suggestions.items.length;
    if (!count || !this.suggestOverlay.shown) return null;
    const selected = (this.suggestions.selected + step + count) % count;
    this.suggestions = { ...this.suggestions, selected };
    void this.suggestOverlay.send('overlay:suggestions', this.suggestions);
    return selected === 0 ? this.suggestionQuery : this.suggestions.items[selected]!.text;
  }

  commitAddress(text: string, newTab: boolean): void {
    const picked =
      this.suggestOverlay.shown && this.suggestions.selected > 0
        ? this.suggestions.items[this.suggestions.selected]
        : undefined;
    if (picked) this.openUrl(picked.url, newTab);
    else this.navigate(text, { newTab });
  }

  pickSuggestion(index: number): void {
    if (this.suggestHideTimer) clearTimeout(this.suggestHideTimer);
    const item = this.suggestions.items[index];
    if (item) this.openUrl(item.url, false);
  }

  private openUrl(url: string, newTab: boolean): void {
    this.hideSuggestions();
    this.ui.send('ui:address-done');
    if (newTab || !this.activeTab) this.createTab({ url, afterActive: true });
    else {
      this.activeTab.load(url);
      this.activeTab.wc.focus();
    }
  }

  /** Called when the address bar loses focus; waits a moment so a click on a suggestion lands. */
  closeSuggestionsSoon(): void {
    if (this.suggestHideTimer) clearTimeout(this.suggestHideTimer);
    this.suggestHideTimer = setTimeout(() => this.hideSuggestions(), 180);
  }

  hideSuggestions(): void {
    if (this.suggestHideTimer) clearTimeout(this.suggestHideTimer);
    this.suggestHideTimer = null;
    this.suggestionQuery = '';
    this.suggestOverlay.hide();
  }

  // ---- Command palette ----------------------------------------------------

  async openPalette(): Promise<void> {
    this.hideSuggestions();
    const { width, height } = this.win.getContentBounds();
    await this.paletteOverlay.show({ x: 0, y: 0, width, height });
    await this.paletteOverlay.send('overlay:theme', this.overlayTheme());
    await this.paletteOverlay.send('overlay:palette-open');
    this.paletteOverlay.focus();
  }

  closePalette(refocus = true): void {
    if (!this.paletteOverlay.shown) return;
    this.paletteOverlay.hide();
    if (refocus) this.activeTab?.wc.focus();
  }

  paletteQuery(text: string) {
    return paletteItems(text, {
      tabs: this.tabs.map((t) => t.getState()),
      activeTabId: this.activeTab?.id ?? null,
      spaces: this.isPrivate ? [] : listSpaces(),
      spaceId: this.spaceId,
      isPrivate: this.isPrivate,
    });
  }

  runPaletteItem(id: string, newTab: boolean): void {
    this.closePalette(false);
    const [kind, ...rest] = id.split(':');
    const value = rest.join(':');
    switch (kind) {
      case 'tab':
        this.selectTab(Number(value));
        return;
      case 'cmd':
        this.runCommand(value as BrowserCommand);
        if (value !== 'find' && value !== 'focus-address') this.activeTab?.wc.focus();
        return;
      case 'space':
        this.selectSpace(value);
        return;
      case 'url':
        this.openUrl(value, newTab);
        return;
      case 'go':
        this.navigate(value, { newTab });
        return;
    }
  }

  // ---- Peek ---------------------------------------------------------------

  openPeek(opts: { url?: string; fromOpener?: WebContentsViewConstructorOptions }): Tab {
    this.closePeek();
    const peek = new Tab(this, {
      session: this.session,
      url: opts.url,
      fromOpener: opts.fromOpener,
      isPrivate: this.isPrivate,
      spaceId: this.spaceId,
    });
    peek.view.setBorderRadius(14);
    this.peek = peek;
    void this.showPeek();
    return peek;
  }

  private peekState(): PeekState {
    const s = this.peek?.getState();
    return { url: s?.url ?? '', title: s?.title ?? '', loading: s?.loading ?? false };
  }

  private async showPeek(): Promise<void> {
    const peek = this.peek;
    if (!peek) return;
    await this.peekOverlay.send('overlay:theme', this.overlayTheme());
    await this.peekOverlay.send('overlay:peek', this.peekState());
    await this.peekOverlay.show(this.contentRect());
    if (this.peek !== peek) return;
    this.win.contentView.addChildView(peek.view);
    this.layoutPeek();
    this.suggestOverlay.raise();
    this.paletteOverlay.raise();
    peek.wc.focus();
  }

  private layoutPeek(): void {
    if (!this.peek) return;
    const rect = this.contentRect();
    void this.peekOverlay.show(rect);
    const width = Math.min(1100, Math.round(rect.width * 0.86));
    this.peek.view.setBounds({
      x: rect.x + Math.round((rect.width - width) / 2),
      y: rect.y + 56,
      width,
      height: Math.max(120, rect.height - 80),
    });
  }

  closePeek(): void {
    const peek = this.peek;
    if (!peek) return;
    this.peek = null;
    this.peekOverlay.hide();
    this.win.contentView.removeChildView(peek.view);
    peek.destroy();
    this.activeTab?.wc.focus();
  }

  /** Turns the Peek preview into a normal tab. */
  promotePeek(): void {
    const peek = this.peek;
    if (!peek) return;
    this.peek = null;
    this.peekOverlay.hide();
    peek.view.setBorderRadius(PAGE_RADIUS);
    peek.spaceId = this.spaceId;
    const index = this.activeTab ? this.tabs.indexOf(this.activeTab) + 1 : this.tabs.length;
    this.tabs.splice(index, 0, peek);
    this.extensions?.addTab(peek.wc, this.win);
    this.selectTab(peek.id);
  }

  // ---- Find in page -------------------------------------------------------

  find(text: string, forward: boolean, findNext: boolean): void {
    const wc = this.activeTab?.wc;
    if (!wc || wc.isDestroyed()) return;
    if (!text) {
      wc.stopFindInPage('clearSelection');
      this.ui.send('find:result', { active: 0, total: 0 } satisfies FindResult);
      return;
    }
    wc.findInPage(text, { forward, findNext });
  }

  stopFind(): void {
    const wc = this.activeTab?.wc;
    if (wc && !wc.isDestroyed()) {
      wc.stopFindInPage('keepSelection');
      wc.focus();
    }
  }

  // ---- Native menus -------------------------------------------------------

  showAppMenu(x: number, y: number): void {
    const tab = this.activeTab;
    const zoom = tab?.getState().zoomPercent ?? 100;
    const bookmarked = tab ? isBookmarked(tab.url) : false;
    const run = (command: BrowserCommand) => () => this.runCommand(command);
    const template: MenuItemConstructorOptions[] = [
      { label: 'Command palette', accelerator: 'Ctrl+K', click: run('command-palette') },
      { type: 'separator' },
      { label: 'New tab', accelerator: 'Ctrl+T', click: run('new-tab') },
      { label: 'New window', accelerator: 'Ctrl+N', click: run('new-window') },
      ...(!this.isPrivate
        ? [{ label: 'New space', click: run('new-space') } as MenuItemConstructorOptions]
        : []),
      { type: 'separator' },
      {
        label: 'Split view',
        type: 'checkbox',
        checked: !!this.split,
        accelerator: 'Ctrl+Shift+S',
        click: run('split-view'),
      },
      {
        label: 'Focus mode',
        type: 'checkbox',
        checked: this.focusMode,
        accelerator: 'Ctrl+Shift+F',
        click: run('focus-mode'),
      },
      {
        label: 'Collapse sidebar',
        type: 'checkbox',
        checked: getSettings().sidebarCollapsed,
        accelerator: 'Ctrl+\\',
        click: run('toggle-sidebar'),
      },
      { type: 'separator' },
      {
        label: 'Copy clean link',
        click: run('copy-clean-link'),
        enabled: !!tab && /^https?:/.test(tab.url),
      },
      { label: 'Screenshot to clipboard', click: run('screenshot'), enabled: !!tab },
      { type: 'separator' },
      { label: 'History', accelerator: 'Ctrl+H', click: run('history') },
      { label: 'Downloads', accelerator: 'Ctrl+J', click: run('downloads') },
      {
        label: 'Favorites',
        submenu: [
          {
            label: bookmarked ? 'Remove from favorites' : 'Add to favorites',
            accelerator: 'Ctrl+D',
            click: run('bookmark-page'),
          },
          {
            label: 'Show favorites dock',
            type: 'checkbox',
            checked: getSettings().showBookmarksBar,
            accelerator: 'Ctrl+Shift+B',
            click: run('toggle-bookmarks-bar'),
          },
          { label: 'Manage favorites', accelerator: 'Ctrl+Shift+O', click: run('bookmarks') },
        ],
      },
      {
        label: 'Extensions',
        enabled: !this.isPrivate,
        submenu: [
          { label: 'Manage extensions', click: run('extensions') },
          {
            label: 'Visit Chrome Web Store',
            click: () => this.createTab({ url: 'https://chromewebstore.google.com/' }),
          },
        ],
      },
      { type: 'separator' },
      { label: 'Zoom out', accelerator: 'Ctrl+-', click: run('zoom-out') },
      { label: `Reset zoom (${zoom}%)`, accelerator: 'Ctrl+0', click: run('zoom-reset') },
      { label: 'Zoom in', accelerator: 'Ctrl+=', click: run('zoom-in') },
      { label: 'Full screen', accelerator: 'F11', click: run('fullscreen') },
      { type: 'separator' },
      { label: 'Print…', accelerator: 'Ctrl+P', click: run('print') },
      { label: 'Find…', accelerator: 'Ctrl+F', click: run('find') },
      { label: 'Save page as…', accelerator: 'Ctrl+S', click: run('save-page') },
      {
        label: 'More tools',
        submenu: [
          { label: 'Developer tools', accelerator: 'F12', click: run('devtools') },
          { label: 'View page source', accelerator: 'Ctrl+U', click: run('view-source') },
        ],
      },
      { type: 'separator' },
      { label: 'Settings', accelerator: 'Ctrl+,', click: run('settings') },
      { label: 'About Muvance Browser', click: run('about') },
      { type: 'separator' },
      { label: 'Sign out of Muvance', click: () => void signOutAndLock() },
      { label: 'Exit', click: () => windowEvents.emit('quit') },
    ];
    Menu.buildFromTemplate(template).popup({
      window: this.win,
      x: Math.round(x),
      y: Math.round(y),
    });
  }

  showTabMenu(id: number, x: number, y: number): void {
    const tab = this.tabs.find((t) => t.id === id);
    if (!tab) return;
    const muted = tab.wc.isAudioMuted();
    const otherSpaces: Space[] = this.isPrivate
      ? []
      : listSpaces().filter((s) => s.id !== tab.spaceId);
    const active = this.activeTab;
    const template: MenuItemConstructorOptions[] = [
      { label: 'New tab below', click: () => this.createTab({ afterActive: true }) },
      { type: 'separator' },
      { label: 'Reload', click: () => tab.reload() },
      {
        label: 'Duplicate',
        click: () => this.createTab({ url: tab.url, afterActive: true, spaceId: tab.spaceId }),
      },
      {
        label: muted ? 'Unmute site' : 'Mute site',
        click: () => {
          tab.wc.setAudioMuted(!muted);
          this.queueState();
        },
      },
      ...(active && active !== tab
        ? [
            {
              label: 'Open in split view with current tab',
              click: () => this.toggleSplit(tab.id),
            } as MenuItemConstructorOptions,
          ]
        : []),
      ...(otherSpaces.length
        ? [
            {
              label: 'Move to space',
              submenu: otherSpaces.map((s) => ({
                label: s.name,
                click: () => this.moveTabToSpace(tab, s.id),
              })),
            } as MenuItemConstructorOptions,
          ]
        : []),
      { type: 'separator' },
      { label: 'Copy link', click: () => this.copyText(tab.url, 'Link copied') },
      {
        label: 'Copy clean link',
        enabled: /^https?:/.test(tab.url),
        click: () => this.copyText(cleanUrl(tab.url), 'Clean link copied'),
      },
      { type: 'separator' },
      { label: 'Close tab', accelerator: 'Ctrl+W', click: () => this.closeTab(tab.id) },
      {
        label: 'Close other tabs in this space',
        enabled: this.spaceTabs(tab.spaceId).length > 1,
        click: () =>
          this.spaceTabs(tab.spaceId)
            .filter((t) => t !== tab)
            .forEach((t) => this.closeTab(t.id)),
      },
      { type: 'separator' },
      {
        label: 'Reopen closed tab',
        accelerator: 'Ctrl+Shift+T',
        click: () => this.runCommand('reopen-closed-tab'),
      },
    ];
    Menu.buildFromTemplate(template).popup({
      window: this.win,
      x: Math.round(x),
      y: Math.round(y),
    });
  }

  showAccountMenu(x: number, y: number): void {
    const me = currentAccount();
    const template: MenuItemConstructorOptions[] = [
      { label: me?.name || 'Muvance account', enabled: false },
      ...(me?.email ? [{ label: me.email, enabled: false } as MenuItemConstructorOptions] : []),
      { type: 'separator' },
      {
        label: 'Manage your Muvance account',
        click: () => this.createTab({ url: ACCOUNTS_URL, afterActive: true }),
      },
      { label: 'Sign out', click: () => void signOutAndLock() },
    ];
    Menu.buildFromTemplate(template).popup({
      window: this.win,
      x: Math.round(x),
      y: Math.round(y),
    });
  }

  showBookmarkMenu(url: string, x: number, y: number): void {
    const template: MenuItemConstructorOptions[] = [
      { label: 'Peek', click: () => this.openPeek({ url }) },
      {
        label: 'Open in new tab',
        click: () => this.createTab({ url, active: false, afterActive: true }),
      },
      {
        label: 'Open in new window',
        click: () => windowEvents.emit('open-window', { urls: [url] }),
      },
      { type: 'separator' },
      { label: 'Copy link', click: () => this.copyText(url, 'Link copied') },
      { label: 'Edit favorites', click: () => this.openPage('muvance://bookmarks/') },
      { label: 'Remove from favorites', click: () => removeBookmark(url) },
    ];
    Menu.buildFromTemplate(template).popup({
      window: this.win,
      x: Math.round(x),
      y: Math.round(y),
    });
  }
}
