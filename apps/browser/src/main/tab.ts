import {
  WebContentsView,
  type Session,
  type WebContents,
  type WebContentsViewConstructorOptions,
} from 'electron';
import type { TabState } from '../shared/types';
import { INTERNAL_SCHEME } from '../shared/url';
import { TAB_PRELOAD } from './paths';
import { addVisit, updateVisitTitle } from './profile';

export interface TabOptions {
  session: Session;
  url?: string;
  /** Options Chromium passes for window.open / target=_blank, so the opener link is kept. */
  fromOpener?: WebContentsViewConstructorOptions;
  isPrivate: boolean;
  spaceId: string;
}

export interface TabHost {
  onTabChanged(tab: Tab): void;
  onTabFullscreen(tab: Tab, fullscreen: boolean): void;
  configureTab(tab: Tab): void;
}

const ZOOM_STEPS = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5,
];

export class Tab {
  readonly view: WebContentsView;
  readonly id: number;
  spaceId: string;
  private favicon: string | null = null;
  private crashed = false;
  /** When a load fails we show our error page but keep reporting the URL the user asked for. */
  private failedUrl: string | null = null;
  private destroyed = false;
  /** Retries left for a first load that was aborted before anything was shown (startup race). */
  private firstLoadRetries = 2;

  constructor(
    private host: TabHost,
    readonly options: TabOptions,
  ) {
    const webPreferences = {
      session: options.session,
      preload: TAB_PRELOAD,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: true,
      scrollBounce: false,
    };
    this.view = options.fromOpener
      ? new WebContentsView({
          ...options.fromOpener,
          webPreferences: { ...options.fromOpener.webPreferences, ...webPreferences },
        })
      : new WebContentsView({ webPreferences });
    this.view.setBackgroundColor('#ffffff');
    this.id = this.wc.id;
    this.spaceId = options.spaceId;
    this.wire();
    host.configureTab(this);
    if (options.url && !options.fromOpener) this.load(options.url);
  }

  get wc(): WebContents {
    return this.view.webContents;
  }

  get isDestroyed(): boolean {
    return this.destroyed || this.wc.isDestroyed();
  }

  /** The URL the user sees (the failed URL while our error page is showing). */
  get url(): string {
    if (this.isDestroyed) return '';
    const current = this.wc.getURL();
    if (this.failedUrl && current.startsWith(`${INTERNAL_SCHEME}://error`)) return this.failedUrl;
    return current || this.options.url || '';
  }

  load(url: string): void {
    this.failedUrl = null;
    this.crashed = false;
    this.wc.loadURL(url).catch(() => {
      // Failures are reported through did-fail-load.
    });
  }

  reload(ignoreCache = false): void {
    if (this.failedUrl || this.crashed) {
      this.load(this.failedUrl ?? this.url);
      return;
    }
    if (ignoreCache) this.wc.reloadIgnoringCache();
    else this.wc.reload();
  }

  zoom(direction: 1 | -1 | 0): void {
    if (direction === 0) {
      this.wc.setZoomFactor(1);
    } else {
      const current = this.wc.getZoomFactor();
      const next =
        direction > 0
          ? ZOOM_STEPS.find((z) => z > current + 0.001)
          : [...ZOOM_STEPS].reverse().find((z) => z < current - 0.001);
      if (next) this.wc.setZoomFactor(next);
    }
    this.changed();
  }

  getState(): TabState {
    const wc = this.wc;
    const url = this.url;
    const nav = wc.navigationHistory;
    return {
      id: this.id,
      url,
      title: wc.getTitle() || url,
      favicon: this.favicon,
      loading: wc.isLoading(),
      canGoBack: nav.canGoBack(),
      canGoForward: nav.canGoForward(),
      audible: wc.isCurrentlyAudible(),
      muted: wc.isAudioMuted(),
      zoomPercent: Math.round(wc.getZoomFactor() * 100),
      secure: /^(https|muvance|chrome-extension|file):/.test(url),
      crashed: this.crashed,
      spaceId: this.spaceId,
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (!this.wc.isDestroyed()) this.wc.close();
  }

  private changed(): void {
    if (!this.isDestroyed) this.host.onTabChanged(this);
  }

  private wire(): void {
    const wc = this.wc;
    const changed = () => this.changed();

    wc.on('did-start-loading', changed);
    wc.on('did-stop-loading', changed);
    wc.on('audio-state-changed', changed);
    wc.on('page-title-updated', (_e, title) => {
      if (!this.options.isPrivate) updateVisitTitle(wc.getURL(), title);
      changed();
    });
    wc.on('page-favicon-updated', (_e, favicons) => {
      this.favicon = favicons[0] ?? null;
      changed();
    });
    wc.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) {
        this.favicon = null;
        if (!details.url.startsWith(`${INTERNAL_SCHEME}://error`)) this.failedUrl = null;
      }
    });
    wc.on('did-navigate', (_e, url) => {
      this.crashed = false;
      if (!this.options.isPrivate) addVisit(url, wc.getTitle());
      changed();
    });
    wc.on('did-navigate-in-page', (_e, url, isMainFrame) => {
      if (isMainFrame && !this.options.isPrivate) addVisit(url, wc.getTitle());
      changed();
    });
    wc.on('did-fail-load', (_e, code, description, validatedURL, isMainFrame) => {
      // -3 is ERR_ABORTED: the user stopped the load or it was replaced by another navigation.
      // If it hit the very first load (nothing on screen yet), try again: this happens when
      // extensions finish loading while the first tabs of a session are starting.
      if (isMainFrame && code === -3 && !wc.getURL() && this.firstLoadRetries > 0 && validatedURL) {
        this.firstLoadRetries -= 1;
        setTimeout(() => {
          if (!this.isDestroyed && !wc.getURL()) this.load(validatedURL);
        }, 250);
        return;
      }
      if (!isMainFrame || code === -3 || validatedURL.startsWith(`${INTERNAL_SCHEME}:`)) return;
      this.failedUrl = validatedURL;
      const params = new URLSearchParams({ url: validatedURL, code: String(code), description });
      wc.loadURL(`${INTERNAL_SCHEME}://error/?${params}`).catch(() => {});
      changed();
    });
    wc.on('render-process-gone', (_e, details) => {
      if (details.reason !== 'clean-exit') {
        this.crashed = true;
        changed();
      }
    });
    wc.on('zoom-changed', (_e, direction) => this.zoom(direction === 'in' ? 1 : -1));
    wc.on('enter-html-full-screen', () => this.host.onTabFullscreen(this, true));
    wc.on('leave-html-full-screen', () => this.host.onTabFullscreen(this, false));
    wc.on('destroyed', () => {
      this.destroyed = true;
    });
  }
}
