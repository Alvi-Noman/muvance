import path from 'node:path';

// The bundle lives in dist/main, next to dist/preload and dist/renderer.
const distDir = path.join(__dirname, '..');

export const RENDERER_DIR = path.join(distDir, 'renderer');
export const UI_PRELOAD = path.join(distDir, 'preload', 'ui.cjs');
export const TAB_PRELOAD = path.join(distDir, 'preload', 'tab.cjs');
export const EXTENSION_COMPAT_PRELOAD = path.join(distDir, 'preload', 'extension-compat.cjs');
export const APP_ICON = path.join(distDir, 'icon.ico');

/** The browser's own UI is served from these muvance:// hosts. */
export const UI_HOSTS = {
  chrome: 'app-chrome',
  overlay: 'app-overlay',
  signin: 'app-signin',
} as const;

export const CHROME_UI_URL = `muvance://${UI_HOSTS.chrome}/chrome.html`;
export const OVERLAY_UI_URL = `muvance://${UI_HOSTS.overlay}/overlay.html`;
export const SIGNIN_UI_URL = `muvance://${UI_HOSTS.signin}/signin.html`;
