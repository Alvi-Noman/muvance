// Types shared by the main process, the preload scripts and the browser UI.

export interface TabState {
  id: number;
  url: string;
  title: string;
  favicon: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  audible: boolean;
  muted: boolean;
  zoomPercent: number;
  /** True when the page was served over HTTPS (or is an internal page). */
  secure: boolean;
  crashed: boolean;
  /** The space (workspace) the tab belongs to. */
  spaceId: string;
}

export interface WindowState {
  windowId: number;
  isPrivate: boolean;
  tabs: TabState[];
  activeTabId: number | null;
  maximized: boolean;
  fullscreen: boolean;
  /** Space shown in this window. */
  spaceId: string;
  /** Two tab ids shown side by side, or null. */
  split: [number, number] | null;
  focusMode: boolean;
  /** Windows 11 Mica glass is behind the UI. */
  mica: boolean;
}

export type SpaceColor = 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'blue';

export interface Space {
  id: string;
  name: string;
  color: SpaceColor;
}

export interface PaletteItem {
  id: string;
  kind: 'tab' | 'command' | 'space' | 'bookmark' | 'history' | 'search';
  title: string;
  subtitle?: string;
  /** Favicon URL for tabs, bookmarks and history. */
  icon?: string | null;
  /** Keyboard shortcut shown on the right. */
  hint?: string;
}

export interface PeekState {
  url: string;
  title: string;
  loading: boolean;
}

export type SearchEngineId = 'google' | 'bing' | 'duckduckgo' | 'brave' | 'custom';

export interface Settings {
  searchEngine: SearchEngineId;
  /** Custom search URL; `%s` is replaced by the query. */
  customSearchUrl: string;
  searchSuggestions: boolean;
  /** `newtab` or an absolute URL. */
  homepage: string;
  showHomeButton: boolean;
  /** Shows bookmarks as the favorites dock at the top of the sidebar. */
  showBookmarksBar: boolean;
  sidebarCollapsed: boolean;
  startup: 'newtab' | 'restore' | 'homepage';
  theme: 'system' | 'light' | 'dark';
  downloadsDir: string;
  askWhereToSave: boolean;
  /** Paths of unpacked (developer) extensions to load at startup. */
  unpackedExtensions: string[];
  /** Extension ids the user turned off, with the folder to load them back from. */
  disabledExtensions: Record<string, string>;
}

export interface HistoryEntry {
  url: string;
  title: string;
  visitCount: number;
  lastVisit: number;
}

export interface Bookmark {
  id: string;
  url: string;
  title: string;
  createdAt: number;
}

export type DownloadStatus = 'progressing' | 'paused' | 'completed' | 'cancelled' | 'interrupted';

export interface DownloadInfo {
  id: string;
  url: string;
  filename: string;
  savePath: string;
  receivedBytes: number;
  totalBytes: number;
  status: DownloadStatus;
  startedAt: number;
}

export interface ExtensionInfo {
  id: string;
  name: string;
  version: string;
  description: string;
  icon: string | null;
  enabled: boolean;
  unpacked: boolean;
  path: string;
  optionsUrl: string | null;
}

export interface Suggestion {
  kind: 'search' | 'url' | 'history' | 'bookmark';
  /** What the address bar shows when this row is highlighted. */
  text: string;
  /** Where Enter or a click goes. */
  url: string;
  title?: string;
}

export interface SuggestionsState {
  items: Suggestion[];
  selected: number;
}

export interface FindResult {
  active: number;
  total: number;
}

/** Commands the UI or a keyboard shortcut can run in a window. */
export type BrowserCommand =
  | 'new-tab'
  | 'new-window'
  | 'new-private-window'
  | 'close-tab'
  | 'reopen-closed-tab'
  | 'next-tab'
  | 'previous-tab'
  | 'back'
  | 'forward'
  | 'reload'
  | 'hard-reload'
  | 'stop'
  | 'home'
  | 'focus-address'
  | 'find'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'bookmark-page'
  | 'toggle-bookmarks-bar'
  | 'history'
  | 'downloads'
  | 'bookmarks'
  | 'extensions'
  | 'settings'
  | 'devtools'
  | 'print'
  | 'save-page'
  | 'view-source'
  | 'fullscreen'
  | 'about'
  | 'command-palette'
  | 'split-view'
  | 'focus-mode'
  | 'toggle-sidebar'
  | 'new-space'
  | 'next-space'
  | 'previous-space'
  | 'screenshot'
  | 'copy-clean-link'
  | 'toggle-break';

export interface TopSite {
  url: string;
  title: string;
}

/** The Muvance account signed in to the browser. */
export interface AccountInfo {
  id: string;
  name: string;
  /** Their @muvance.com address, or the email they sign in with. */
  email: string | null;
  username: string | null;
  /** Still on a starting password: they must set their own on the accounts site first. */
  mustChangePassword: boolean;
}

/** Work activity monitoring, as the browser UI shows it. */
export interface MonitorStatus {
  /** Recording right now (signed in, monitored, within work hours). */
  tracking: boolean;
  onBreak: boolean;
  breakUsedSeconds: number;
  breakMinutes: number;
}

/** A site the person added to their home page. */
export interface Shortcut {
  id: string;
  name: string;
  url: string;
}

/** The home page's shortcuts: Muvance tools (from the server) and the person's own. */
export interface LauncherState {
  apps: import('@muvance/shared').LauncherAppDto[];
  custom: Shortcut[];
}
