// Preload for the browser's own UI (sidebar, top bar), its floating overlays and the sign-in window.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { injectBrowserAction } from 'electron-chrome-extensions/browser-action';

const isUi =
  location.protocol === 'muvance:' &&
  ['app-chrome', 'app-overlay', 'app-signin'].includes(location.host);

if (isUi) {
  // Provides the <browser-action-list> element that shows extension buttons.
  if (location.host === 'app-chrome') injectBrowserAction();

  const SEND = new Set([
    'ui:command',
    'ui:select-tab',
    'ui:close-tab',
    'ui:move-tab',
    'ui:toggle-mute',
    'ui:navigate',
    'ui:open-url',
    'ui:insets',
    'space:select',
    'space:create',
    'space:rename',
    'space:color',
    'space:menu',
    'split:toggle',
    'palette:run',
    'palette:close',
    'peek:open-tab',
    'peek:close',
    'ui:menu',
    'ui:tab-menu',
    'ui:bookmark-menu',
    'ui:focus-page',
    'omnibox:input',
    'omnibox:commit',
    'omnibox:close',
    'overlay:pick',
    'find:query',
    'find:stop',
    'account:menu',
    'account:open-site',
    'account:quit',
  ]);
  const INVOKE = new Set([
    'ui:get-state',
    'omnibox:move',
    'palette:query',
    'account:sign-in',
    'account:continue',
  ]);
  const LISTEN = new Set([
    'window:state',
    'settings:changed',
    'bookmarks:changed',
    'downloads:changed',
    'ui:focus-address',
    'ui:address-done',
    'find:open',
    'find:close',
    'find:result',
    'overlay:suggestions',
    'overlay:palette-open',
    'overlay:peek',
    'overlay:theme',
    'spaces:changed',
    'ui:toast',
    'ui:space-rename',
    'account:changed',
    'monitor:changed',
    'signin:reason',
  ]);

  contextBridge.exposeInMainWorld('muvance', {
    send(channel: string, ...args: unknown[]) {
      if (SEND.has(channel)) ipcRenderer.send(channel, ...args);
    },
    invoke(channel: string, ...args: unknown[]) {
      if (!INVOKE.has(channel)) return Promise.reject(new Error(`Blocked channel ${channel}`));
      return ipcRenderer.invoke(channel, ...args);
    },
    on(channel: string, callback: (...args: unknown[]) => void) {
      if (!LISTEN.has(channel)) return () => {};
      const listener = (_event: IpcRendererEvent, ...args: unknown[]) => callback(...args);
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.removeListener(channel, listener);
    },
  });
}
