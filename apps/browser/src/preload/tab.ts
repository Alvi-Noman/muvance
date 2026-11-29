// Preload for every tab. Web pages get nothing; only Muvance's own pages
// (muvance://settings, muvance://history, …) get the page API.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

const PAGES = ['newtab', 'settings', 'history', 'bookmarks', 'downloads', 'extensions', 'about'];

if (location.protocol === 'muvance:' && PAGES.includes(location.hostname)) {
  contextBridge.exposeInMainWorld('muvancePage', {
    call(method: string, ...args: unknown[]) {
      return ipcRenderer.invoke('page:call', method, ...args);
    },
    on(callback: (name: string, payload: unknown) => void) {
      const listener = (_event: IpcRendererEvent, name: string, payload: unknown) =>
        callback(name, payload);
      ipcRenderer.on('page:event', listener);
      return () => ipcRenderer.removeListener('page:event', listener);
    },
  });
}
