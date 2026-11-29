import { WebContentsView, session, type BaseWindow, type Rectangle } from 'electron';
import { OVERLAY_UI_URL, UI_PRELOAD } from './paths';

export type OverlayMode = 'suggest' | 'palette' | 'peek';

/**
 * A transparent view that floats above the page (address-bar suggestions,
 * the command palette, the Peek backdrop). Created on first use.
 */
export class OverlayView {
  private view: WebContentsView | null = null;
  private ready: Promise<void> | null = null;
  shown = false;

  constructor(
    private readonly win: BaseWindow,
    readonly mode: OverlayMode,
  ) {}

  get webContents() {
    return this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
  }

  private ensure(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) return this.view;
    const view = new WebContentsView({
      webPreferences: {
        session: session.defaultSession,
        preload: UI_PRELOAD,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    view.setBackgroundColor('#00000000');
    this.ready = new Promise((resolve) => {
      view.webContents.once('did-finish-load', () => resolve());
    });
    view.webContents.on('will-navigate', (e) => e.preventDefault());
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.webContents.loadURL(`${OVERLAY_UI_URL}#${this.mode}`).catch(() => {});
    this.view = view;
    return view;
  }

  /** Shows (or moves) the overlay on top of everything else in the window. */
  async show(bounds: Rectangle): Promise<void> {
    const view = this.ensure();
    await this.ready;
    if (view.webContents.isDestroyed() || this.win.isDestroyed()) return;
    view.setBounds({
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(1, Math.round(bounds.width)),
      height: Math.max(1, Math.round(bounds.height)),
    });
    if (!this.shown) {
      this.win.contentView.addChildView(view);
      this.shown = true;
    }
  }

  /** Puts the overlay back on top after other views were added. */
  raise(): void {
    if (this.shown && this.view) this.win.contentView.addChildView(this.view);
  }

  async send(channel: string, ...args: unknown[]): Promise<void> {
    this.ensure();
    await this.ready;
    this.webContents?.send(channel, ...args);
  }

  hide(): void {
    if (this.shown && this.view && !this.win.isDestroyed()) {
      this.win.contentView.removeChildView(this.view);
    }
    this.shown = false;
  }

  focus(): void {
    this.webContents?.focus();
  }

  destroy(): void {
    this.hide();
    this.webContents?.close();
    this.view = null;
  }
}
