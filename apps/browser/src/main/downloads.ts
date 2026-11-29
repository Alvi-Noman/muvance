import { app, shell, type DownloadItem, type Session } from 'electron';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DownloadInfo } from '../shared/types';
import { getSettings } from './profile';
import { createStore, type JsonStore } from './store';

export const downloadEvents = new EventEmitter();

let store: JsonStore<DownloadInfo[]>;
const live = new Map<string, DownloadItem>();
let throttle: NodeJS.Timeout | null = null;

export function initDownloads(): void {
  store = createStore<DownloadInfo[]>('downloads', []);
  // Anything left "in progress" from a previous run was interrupted by the exit.
  store.update((list) =>
    list.map((d) =>
      d.status === 'progressing' || d.status === 'paused' ? { ...d, status: 'interrupted' } : d,
    ),
  );
}

export function listDownloads(): DownloadInfo[] {
  return [...store.get()].sort((a, b) => b.startedAt - a.startedAt);
}

function emit(now = false): void {
  if (now) {
    if (throttle) clearTimeout(throttle);
    throttle = null;
    downloadEvents.emit('changed', listDownloads());
    return;
  }
  if (throttle) return;
  throttle = setTimeout(() => {
    throttle = null;
    downloadEvents.emit('changed', listDownloads());
  }, 250);
}

function patch(id: string, update: Partial<DownloadInfo>): void {
  store.update((list) => list.map((d) => (d.id === id ? { ...d, ...update } : d)));
}

/** "report.pdf" -> "report (1).pdf" when the name is taken. */
function uniquePath(dir: string, filename: string): string {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let candidate = path.join(dir, filename);
  for (let i = 1; fs.existsSync(candidate); i++) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
  }
  return candidate;
}

export function setupDownloads(ses: Session): void {
  ses.on('will-download', (_event, item) => {
    const settings = getSettings();
    const filename = item.getFilename() || 'download';
    const dir = fs.existsSync(settings.downloadsDir)
      ? settings.downloadsDir
      : app.getPath('downloads');

    if (settings.askWhereToSave) {
      item.setSaveDialogOptions({ defaultPath: path.join(dir, filename) });
    } else {
      item.setSavePath(uniquePath(dir, filename));
    }

    const id = randomUUID();
    live.set(id, item);
    const info: DownloadInfo = {
      id,
      url: item.getURL(),
      filename,
      savePath: item.getSavePath(),
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      status: 'progressing',
      startedAt: Date.now(),
    };
    store.update((list) => [info, ...list].slice(0, 300));
    emit(true);

    item.on('updated', (_e, state) => {
      patch(id, {
        savePath: item.getSavePath(),
        filename: path.basename(item.getSavePath()) || filename,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        status:
          state === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'progressing',
      });
      emit();
    });
    item.once('done', (_e, state) => {
      live.delete(id);
      patch(id, {
        savePath: item.getSavePath(),
        filename: path.basename(item.getSavePath()) || filename,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        status: state,
      });
      emit(true);
      if (state === 'completed' && process.platform === 'win32') {
        app.addRecentDocument(item.getSavePath());
      }
    });
  });
}

export function downloadAction(id: string, action: string): void {
  const item = live.get(id);
  const info = store.get().find((d) => d.id === id);
  switch (action) {
    case 'pause':
      item?.pause();
      break;
    case 'resume':
      if (item?.canResume()) item.resume();
      break;
    case 'cancel':
      item?.cancel();
      break;
    case 'open':
      if (info) void shell.openPath(info.savePath);
      break;
    case 'show':
      if (info) shell.showItemInFolder(info.savePath);
      break;
    case 'remove':
      if (item) item.cancel();
      store.update((list) => list.filter((d) => d.id !== id));
      break;
    case 'clear':
      store.update((list) => list.filter((d) => live.has(d.id)));
      break;
  }
  emit(true);
}
