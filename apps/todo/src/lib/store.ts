import { useRef, useSyncExternalStore } from 'react';
import type {
  JobRole,
  MeDto,
  TodoBoardDto,
  TodoColor,
  TodoItemDto,
  TodoPersonDto,
  TodoSyncResultDto,
} from '@muvance/shared';
import { idb } from './db';
import { nextOccurrence } from './dates';

/**
 * Everything the app shows, kept on the device first. Changes are saved to IndexedDB at once and
 * queued in the outbox; `sync()` sends them when there's a connection and brings back the rest.
 */

export type Board = Omit<TodoBoardDto, 'rev'> & { rev?: number };
export type Item = Omit<TodoItemDto, 'rev'> & { rev?: number };
export type Me = Pick<MeDto, 'id' | 'name' | 'avatarUrl' | 'role'>;

/** Managers' default: every marketer's clients at once. */
export const ALL = 'all';

/** A BDE's own list is a board too, with an id every device agrees on. */
export const personalBoardId = (userId: string) => `personal-${userId}`;
export const isPersonal = (boardId: string) => boardId.startsWith('personal-');

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'signed-out';

export interface State {
  ready: boolean;
  me: Me | null;
  people: TodoPersonDto[];
  canSeeTeam: boolean;
  boards: Record<string, Board>;
  items: Record<string, Item>;
  /** Keys in the outbox ("board:<id>", "item:<id>"). */
  dirty: Set<string>;
  status: SyncStatus;
  lastSyncedAt: number | null;
  /** Whose boards are on screen: a person's id, or ALL (managers can switch). */
  viewingId: string | null;
  /** What you do here; null until chosen. */
  jobRole: JobRole | null;
  /** Known from the server (or chosen here) at least once. */
  roleKnown: boolean;
}

let state: State = {
  ready: false,
  me: null,
  people: [],
  canSeeTeam: false,
  boards: {},
  items: {},
  dirty: new Set(),
  status: 'idle',
  lastSyncedAt: null,
  viewingId: null,
  jobRole: null,
  roleKnown: false,
};

const listeners = new Set<() => void>();
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}
export const getState = () => state;
/** Same values in the same order (so a list made fresh each time doesn't re-render forever). */
function shallowEqual(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  }
  return false;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useStore<T>(select: (s: State) => T): T {
  const cache = useRef<{ value: T } | null>(null);
  return useSyncExternalStore(subscribe, () => {
    const value = select(state);
    const c = cache.current;
    if (c && shallowEqual(c.value, value)) return c.value;
    cache.current = { value };
    return value;
  });
}

export const newId = () =>
  (
    crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  ).replace(/[^A-Za-z0-9_-]/g, '');
const nowIso = () => new Date().toISOString();

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

/** Reads what's on the device. Fast, and works with no connection. */
export async function loadLocal() {
  const [boards, items, outbox, me, people, canSeeTeam, lastSyncedAt, viewingId, jobRole] =
    await Promise.all([
      idb.all<Board>('boards'),
      idb.all<Item>('items'),
      idb.all<{ key: string }>('outbox'),
      idb.get<Me>('meta', 'me'),
      idb.get<TodoPersonDto[]>('meta', 'people'),
      idb.get<boolean>('meta', 'canSeeTeam'),
      idb.get<number>('meta', 'lastSyncedAt'),
      idb.get<string>('meta', 'viewingId'),
      idb.get<JobRole | null>('meta', 'jobRole'),
    ]);
  set({
    ready: true,
    me: me ?? null,
    people:
      people ??
      (me ? [{ id: me.id, name: me.name, avatarUrl: me.avatarUrl, jobRole: jobRole ?? null }] : []),
    canSeeTeam: canSeeTeam ?? false,
    boards: Object.fromEntries(boards.map((b) => [b.id, b])),
    items: Object.fromEntries(items.map((i) => [i.id, i])),
    dirty: new Set(outbox.map((o) => o.key)),
    lastSyncedAt: lastSyncedAt ?? null,
    viewingId: viewingId ?? (canSeeTeam ? ALL : (me?.id ?? null)),
    jobRole: jobRole ?? null,
    roleKnown: jobRole !== undefined,
  });
}

/** The account from the server. A different account than last time starts from a clean device. */
export async function setMe(me: Me) {
  const previous = state.me;
  if (previous && previous.id !== me.id) {
    await idb.write([
      { store: 'boards', clear: true },
      { store: 'items', clear: true },
      { store: 'outbox', clear: true },
      { store: 'meta', clear: true },
    ]);
    set({
      boards: {},
      items: {},
      dirty: new Set(),
      lastSyncedAt: null,
      people: [],
      jobRole: null,
      roleKnown: false,
      viewingId: null,
    });
  }
  await idb.write([{ store: 'meta', put: me, key: 'me' }]);
  set({
    me,
    viewingId: previous?.id === me.id ? (state.viewingId ?? me.id) : me.id,
    people: state.people.length
      ? state.people
      : [{ id: me.id, name: me.name, avatarUrl: me.avatarUrl, jobRole: null }],
  });
}

export function setStatus(status: SyncStatus) {
  if (state.status !== status) set({ status });
}

/** Chooses your role. Saved here at once, and sent when there's a connection. */
export async function setJobRole(jobRole: JobRole) {
  set({ jobRole, roleKnown: true });
  await idb.write([
    { store: 'meta', put: jobRole, key: 'jobRole' },
    { store: 'meta', put: jobRole, key: 'pendingRole' },
  ]);
  await ensurePersonalBoard();
  await sendPendingRole();
}

async function sendPendingRole() {
  const pending = await idb.get<JobRole>('meta', 'pendingRole');
  if (!pending) return;
  try {
    const res = await fetch('/api/todo/role', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobRole: pending }),
    });
    if (res.ok) await idb.write([{ store: 'meta', del: 'pendingRole' }]);
  } catch {
    // Offline: sent with the next sync.
  }
}

/** A BDE's own list, made once (the same id on every device, so it's never made twice). */
export async function ensurePersonalBoard() {
  const me = state.me;
  if (!me || state.jobRole !== 'bde') return;
  const id = personalBoardId(me.id);
  if (state.boards[id] && !state.boards[id].deleted) return;
  await saveBoards([
    {
      id,
      ownerId: me.id,
      name: 'My tasks',
      color: 'blue',
      note: '',
      position: 0,
      deleted: false,
      updatedAt: '2000-01-01T00:00:00.000Z',
    },
  ]);
}

export async function viewPerson(id: string) {
  set({ viewingId: id });
  await idb.write([{ store: 'meta', put: id, key: 'viewingId' }]);
}

/* ------------------------------------------------------------------ */
/* Changes                                                             */
/* ------------------------------------------------------------------ */

let onChange: () => void = () => {};
/** Called after every local change (the sync engine schedules a send). */
export function onLocalChange(fn: () => void) {
  onChange = fn;
}

async function saveBoards(boards: Board[]) {
  const dirty = new Set(state.dirty);
  const next = { ...state.boards };
  for (const b of boards) {
    next[b.id] = b;
    dirty.add(`board:${b.id}`);
  }
  set({ boards: next, dirty });
  await idb.write(
    boards.flatMap((b) => [
      { store: 'boards' as const, put: b },
      { store: 'outbox' as const, put: { key: `board:${b.id}` } },
    ]),
  );
  onChange();
}

async function saveItems(items: Item[]) {
  const dirty = new Set(state.dirty);
  const next = { ...state.items };
  for (const i of items) {
    next[i.id] = i;
    dirty.add(`item:${i.id}`);
  }
  set({ items: next, dirty });
  await idb.write(
    items.flatMap((i) => [
      { store: 'items' as const, put: i },
      { store: 'outbox' as const, put: { key: `item:${i.id}` } },
    ]),
  );
  onChange();
}

/** Someone's client boards (not a BDE's own list). */
export const boardsOf = (s: State, ownerId: string | null) =>
  Object.values(s.boards)
    .filter((b) => !b.deleted && b.ownerId === ownerId && !isPersonal(b.id))
    .sort((a, b) => a.position - b.position);

export const itemsOf = (s: State, boardId: string) =>
  Object.values(s.items)
    .filter((i) => !i.deleted && i.boardId === boardId)
    .sort((a, b) => a.position - b.position);

export const actions = {
  async addBoard(name: string, color: TodoColor, note = '', owner?: string) {
    const ownerId =
      owner ?? (state.viewingId && state.viewingId !== ALL ? state.viewingId : state.me!.id);
    const last = boardsOf(state, ownerId).at(-1);
    const board: Board = {
      id: newId(),
      ownerId,
      name: name.trim(),
      color,
      note,
      position: (last?.position ?? 0) + 1,
      deleted: false,
      updatedAt: nowIso(),
    };
    await saveBoards([board]);
    return board;
  },

  async updateBoard(
    id: string,
    patch: Partial<Pick<Board, 'name' | 'color' | 'note' | 'position' | 'deleted'>>,
  ) {
    const b = state.boards[id];
    if (!b) return;
    await saveBoards([{ ...b, ...patch, updatedAt: nowIso() }]);
  },

  /** Swaps a board with its neighbour (-1 left, +1 right). */
  async moveBoard(id: string, dir: -1 | 1) {
    const b = state.boards[id];
    if (!b) return;
    const list = boardsOf(state, b.ownerId);
    const i = list.findIndex((x) => x.id === id);
    const other = list[i + dir];
    if (!other) return;
    const t = nowIso();
    await saveBoards([
      { ...b, position: other.position, updatedAt: t },
      { ...other, position: b.position, updatedAt: t },
    ]);
  },

  async addItem(
    boardId: string,
    fields: Pick<Item, 'title'> &
      Partial<Pick<Item, 'dueAt' | 'allDay' | 'priority' | 'repeat' | 'notes' | 'ring'>>,
  ) {
    const board = state.boards[boardId]!;
    const first = itemsOf(state, boardId).find((i) => !i.done);
    const t = nowIso();
    const item: Item = {
      id: newId(),
      boardId,
      ownerId: board.ownerId,
      createdBy: state.me!.id,
      title: fields.title.trim(),
      notes: fields.notes ?? '',
      done: false,
      doneAt: null,
      priority: fields.priority ?? 0,
      dueAt: fields.dueAt ?? null,
      allDay: fields.allDay ?? false,
      ring: fields.ring ?? false,
      repeat: fields.repeat ?? 'none',
      doneLog: [],
      subtasks: [],
      // New tasks go on top, where you can see them.
      position: (first?.position ?? 1000) - 1,
      deleted: false,
      createdAt: t,
      updatedAt: t,
    };
    await saveItems([item]);
    return item;
  },

  async updateItem(id: string, patch: Partial<Omit<Item, 'id' | 'createdAt' | 'createdBy'>>) {
    const i = state.items[id];
    if (!i) return;
    const next = { ...i, ...patch, updatedAt: nowIso() };
    if (patch.boardId && patch.boardId !== i.boardId) {
      next.ownerId = state.boards[patch.boardId]?.ownerId ?? i.ownerId;
    }
    await saveItems([next]);
  },

  /** Ticks a task off. A repeating one moves to its next time instead. Returns the next time. */
  async complete(id: string): Promise<string | null> {
    const i = state.items[id];
    if (!i) return null;
    if (i.repeat !== 'none' && i.dueAt) {
      const next = nextOccurrence(new Date(i.dueAt), i.repeat).toISOString();
      await actions.updateItem(id, {
        dueAt: next,
        subtasks: i.subtasks.map((s) => ({ ...s, done: false })),
        // Kept for the day's activity: the task itself moves on to its next time.
        doneLog: [...(i.doneLog ?? []), nowIso()].slice(-100),
      });
      return next;
    }
    await actions.updateItem(id, { done: true, doneAt: nowIso() });
    return null;
  },

  async restore(item: Item) {
    await saveItems([{ ...item, updatedAt: nowIso() }]);
  },
};

/* ------------------------------------------------------------------ */
/* Sync                                                                */
/* ------------------------------------------------------------------ */

export class SignedOutError extends Error {}

/** Sends the outbox and applies what came back. Throws when offline or signed out. */
export async function syncOnce() {
  await sendPendingRole();
  const sentKeys = [...state.dirty];
  const sentAt = new Map<string, string>();
  const boards: Board[] = [];
  const items: Item[] = [];
  for (const key of sentKeys) {
    const [kind, id] = key.split(':') as ['board' | 'item', string];
    const rec = kind === 'board' ? state.boards[id] : state.items[id];
    if (!rec) continue;
    sentAt.set(key, rec.updatedAt);
    if (kind === 'board') boards.push(rec as Board);
    else items.push(rec as Item);
  }
  const cursor = (await idb.get<number>('meta', 'cursor')) ?? null;

  let res: Response;
  try {
    res = await fetch('/api/todo/sync', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cursor,
        boards: boards.map(({ rev: _rev, ...b }) => b),
        // The server takes these from the board and the sign-in.
        items: items.map(({ rev: _rev, ownerId: _o, createdBy: _c, ...i }) => i),
      }),
    });
  } catch {
    throw new TypeError('offline');
  }
  if (res.status === 401 || res.status === 403) throw new SignedOutError();
  if (!res.ok) throw new Error(`Sync failed (${res.status})`);
  const data = (await res.json()) as TodoSyncResultDto;

  // What changed here while the request was out stays in the outbox.
  const stillDirty = new Set(state.dirty);
  const ops: Parameters<typeof idb.write>[0] = [];
  for (const key of sentKeys) {
    const [kind, id] = key.split(':') as ['board' | 'item', string];
    const rec = kind === 'board' ? state.boards[id] : state.items[id];
    if (!rec || rec.updatedAt === sentAt.get(key)) {
      stillDirty.delete(key);
      ops.push({ store: 'outbox', del: key });
    }
  }

  const nextBoards = { ...state.boards };
  const nextItems = { ...state.items };
  const keep = (
    key: string,
    local: { updatedAt: string } | undefined,
    remote: { updatedAt: string },
  ) => stillDirty.has(key) && local && local.updatedAt > remote.updatedAt;

  if (data.full) {
    // Everything the server has: anything else here (not waiting to be sent) is gone.
    const boardIds = new Set(data.boards.map((b) => b.id));
    const itemIds = new Set(data.items.map((i) => i.id));
    for (const id of Object.keys(nextBoards)) {
      if (!boardIds.has(id) && !stillDirty.has(`board:${id}`)) {
        delete nextBoards[id];
        ops.push({ store: 'boards', del: id });
      }
    }
    for (const id of Object.keys(nextItems)) {
      if (!itemIds.has(id) && !stillDirty.has(`item:${id}`)) {
        delete nextItems[id];
        ops.push({ store: 'items', del: id });
      }
    }
  }
  for (const b of data.boards) {
    if (keep(`board:${b.id}`, nextBoards[b.id], b)) continue;
    if (b.deleted) {
      delete nextBoards[b.id];
      ops.push({ store: 'boards', del: b.id });
    } else {
      nextBoards[b.id] = b;
      ops.push({ store: 'boards', put: b });
    }
  }
  for (const i of data.items) {
    if (keep(`item:${i.id}`, nextItems[i.id], i)) continue;
    if (i.deleted) {
      delete nextItems[i.id];
      ops.push({ store: 'items', del: i.id });
    } else {
      nextItems[i.id] = i;
      ops.push({ store: 'items', put: i });
    }
  }
  const now = Date.now();
  ops.push(
    { store: 'meta', put: data.cursor, key: 'cursor' },
    { store: 'meta', put: data.people, key: 'people' },
    { store: 'meta', put: data.canSeeTeam, key: 'canSeeTeam' },
    { store: 'meta', put: now, key: 'lastSyncedAt' },
  );
  // The server's role, unless one chosen here is still on its way.
  const pendingRole = await idb.get<JobRole>('meta', 'pendingRole');
  const jobRole = pendingRole ?? data.jobRole;
  ops.push({ store: 'meta', put: jobRole, key: 'jobRole' });
  await idb.write(ops);

  const me = state.me;
  const viewingOk =
    state.viewingId === ALL ? data.canSeeTeam : data.people.some((p) => p.id === state.viewingId);
  const fallback = data.canSeeTeam ? ALL : (me?.id ?? null);
  // A manager who never picked someone starts with everyone.
  const picked = await idb.get<string>('meta', 'viewingId');
  const viewingId = !picked && data.canSeeTeam ? ALL : viewingOk ? state.viewingId : fallback;
  set({
    boards: nextBoards,
    items: nextItems,
    dirty: stillDirty,
    people: data.people,
    canSeeTeam: data.canSeeTeam,
    lastSyncedAt: now,
    viewingId,
    jobRole,
    roleKnown: true,
  });
  await ensurePersonalBoard();
}
