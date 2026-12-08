import { useSyncExternalStore } from 'react';

/** What's open on screen: the view, a task or client panel, the search, and toasts. */

export type View = 'clients' | 'today' | 'upcoming' | 'activity';

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

interface UiState {
  view: View;
  taskId: string | null;
  /** A client's settings: its id, or 'new'. */
  boardId: string | null;
  search: string;
  showDone: boolean;
  settingsOpen: boolean;
  /** Whose client a new one is (managers add for teammates). */
  newBoardOwner: string | null;
  toasts: Toast[];
}

const savedView = (localStorage.getItem('muvance-todo-view') as View | null) ?? 'clients';
let ui: UiState = {
  view: ['clients', 'today', 'upcoming', 'activity'].includes(savedView) ? savedView : 'clients',
  taskId: null,
  boardId: null,
  search: '',
  showDone: false,
  settingsOpen: false,
  newBoardOwner: null,
  toasts: [],
};
const listeners = new Set<() => void>();

export function setUi(patch: Partial<UiState>) {
  ui = { ...ui, ...patch };
  if (patch.view) localStorage.setItem('muvance-todo-view', patch.view);
  listeners.forEach((l) => l());
}

export function useUi<T>(select: (s: UiState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(ui),
  );
}

let toastId = 0;
export function toast(text: string, action?: Toast['action']) {
  const id = ++toastId;
  setUi({ toasts: [...ui.toasts.slice(-2), { id, text, action }] });
  setTimeout(() => dismissToast(id), action ? 6000 : 3500);
}
export function dismissToast(id: number) {
  setUi({ toasts: ui.toasts.filter((t) => t.id !== id) });
}
