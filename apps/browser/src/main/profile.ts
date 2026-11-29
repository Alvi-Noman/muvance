import { app } from 'electron';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { Bookmark, HistoryEntry, Settings, Space, SpaceColor, TopSite } from '../shared/types';
import { createStore, type JsonStore } from './store';

/** Emits 'settings', 'history', 'bookmarks' when those change. */
export const profileEvents = new EventEmitter();

const MAX_HISTORY = 20_000;

function defaultSettings(): Settings {
  return {
    searchEngine: 'google',
    customSearchUrl: '',
    searchSuggestions: true,
    homepage: 'newtab',
    showHomeButton: false,
    showBookmarksBar: true,
    sidebarCollapsed: false,
    startup: 'restore',
    theme: 'system',
    downloadsDir: app.getPath('downloads'),
    askWhereToSave: false,
    unpackedExtensions: [],
    disabledExtensions: {},
  };
}

export interface SavedWindow {
  urls: string[];
  /** Space id of each tab in `urls`. */
  spaces?: string[];
  /** Space shown in the window. */
  space?: string;
  active: number;
  bounds?: { x: number; y: number; width: number; height: number };
  maximized?: boolean;
}

let settingsStore: JsonStore<Settings>;
let historyStore: JsonStore<HistoryEntry[]>;
let bookmarksStore: JsonStore<Bookmark[]>;
let permissionsStore: JsonStore<Record<string, 'allow' | 'deny'>>;
let sessionStore: JsonStore<{ windows: SavedWindow[] }>;
let spacesStore: JsonStore<Space[]>;

export function initProfile(): void {
  settingsStore = createStore('settings', defaultSettings());
  historyStore = createStore<HistoryEntry[]>('history', []);
  bookmarksStore = createStore<Bookmark[]>('bookmarks', []);
  permissionsStore = createStore<Record<string, 'allow' | 'deny'>>('permissions', {});
  sessionStore = createStore('session', { windows: [] as SavedWindow[] });
  spacesStore = createStore<Space[]>('spaces', [
    { id: 'personal', name: 'Personal', color: 'violet' },
    { id: 'work', name: 'Work', color: 'cyan' },
  ]);
  if (spacesStore.get().length === 0)
    spacesStore.set([{ id: 'personal', name: 'Personal', color: 'violet' }]);
}

// ---- Settings -------------------------------------------------------------

export function getSettings(): Settings {
  return settingsStore.get();
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const known = defaultSettings();
  const clean: Partial<Settings> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key in known) (clean as Record<string, unknown>)[key] = value;
  }
  const next = settingsStore.update((s) => ({ ...s, ...clean }));
  profileEvents.emit('settings', next);
  return next;
}

// ---- History --------------------------------------------------------------

function recordable(url: string): boolean {
  return /^https?:\/\//.test(url) || url.startsWith('file://');
}

export function addVisit(url: string, title: string): void {
  if (!recordable(url)) return;
  historyStore.update((list) => {
    const existing = list.find((e) => e.url === url);
    const now = Date.now();
    if (existing) {
      existing.visitCount += 1;
      existing.lastVisit = now;
      if (title) existing.title = title;
      return list;
    }
    list.push({ url, title: title || url, visitCount: 1, lastVisit: now });
    if (list.length > MAX_HISTORY) {
      list.sort((a, b) => b.lastVisit - a.lastVisit);
      list.length = MAX_HISTORY;
    }
    return list;
  });
  profileEvents.emit('history');
}

export function updateVisitTitle(url: string, title: string): void {
  const entry = historyStore.get().find((e) => e.url === url);
  if (entry && title && entry.title !== title) {
    entry.title = title;
    historyStore.set(historyStore.get());
    profileEvents.emit('history');
  }
}

export function searchHistory(query: string, limit = 200): HistoryEntry[] {
  const q = query.trim().toLowerCase();
  const list = historyStore.get();
  const matches = q
    ? list.filter((e) => e.url.toLowerCase().includes(q) || e.title.toLowerCase().includes(q))
    : list;
  return [...matches].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, limit);
}

/** Address-bar matches: prefer URLs whose host starts with what was typed, then frequency. */
export function matchHistory(query: string, limit: number): HistoryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: { entry: HistoryEntry; score: number }[] = [];
  for (const entry of historyStore.get()) {
    const bare = entry.url.replace(/^https?:\/\/(www\.)?/, '').toLowerCase();
    let score = 0;
    if (bare.startsWith(q)) score += 100;
    else if (bare.includes(q)) score += 40;
    else if (entry.title.toLowerCase().includes(q)) score += 25;
    else continue;
    score += Math.min(entry.visitCount, 50) + (Date.now() - entry.lastVisit < 86_400_000 ? 10 : 0);
    scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.entry);
}

export function deleteHistory(urls: string[]): void {
  const drop = new Set(urls);
  historyStore.update((list) => list.filter((e) => !drop.has(e.url)));
  profileEvents.emit('history');
}

export function clearHistory(): void {
  historyStore.set([]);
  profileEvents.emit('history');
}

export function topSites(limit = 8): TopSite[] {
  const seen = new Set<string>();
  const result: TopSite[] = [];
  const sorted = [...historyStore.get()].sort((a, b) => b.visitCount - a.visitCount);
  for (const entry of sorted) {
    let origin: string;
    try {
      origin = new URL(entry.url).origin;
    } catch {
      continue;
    }
    if (seen.has(origin) || !origin.startsWith('http')) continue;
    seen.add(origin);
    result.push({ url: origin + '/', title: entry.title });
    if (result.length >= limit) break;
  }
  return result;
}

// ---- Bookmarks ------------------------------------------------------------

export function listBookmarks(): Bookmark[] {
  return bookmarksStore.get();
}

export function isBookmarked(url: string): boolean {
  return bookmarksStore.get().some((b) => b.url === url);
}

export function addBookmark(url: string, title: string): Bookmark {
  const existing = bookmarksStore.get().find((b) => b.url === url);
  if (existing) return existing;
  const bookmark: Bookmark = { id: randomUUID(), url, title: title || url, createdAt: Date.now() };
  bookmarksStore.update((list) => [...list, bookmark]);
  profileEvents.emit('bookmarks');
  return bookmark;
}

/** Removes every bookmark (used when a different account signs in on this PC). */
export function clearAllBookmarks(): void {
  bookmarksStore.set([]);
  profileEvents.emit('bookmarks');
}

export function updateBookmark(id: string, patch: Partial<Pick<Bookmark, 'title' | 'url'>>): void {
  bookmarksStore.update((list) => list.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  profileEvents.emit('bookmarks');
}

export function removeBookmark(idOrUrl: string): void {
  bookmarksStore.update((list) => list.filter((b) => b.id !== idOrUrl && b.url !== idOrUrl));
  profileEvents.emit('bookmarks');
}

export function moveBookmark(id: string, toIndex: number): void {
  bookmarksStore.update((list) => {
    const from = list.findIndex((b) => b.id === id);
    if (from < 0) return list;
    const next = [...list];
    const [item] = next.splice(from, 1);
    next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, item!);
    return next;
  });
  profileEvents.emit('bookmarks');
}

export function matchBookmarks(query: string, limit: number): Bookmark[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return bookmarksStore
    .get()
    .filter((b) => b.url.toLowerCase().includes(q) || b.title.toLowerCase().includes(q))
    .slice(0, limit);
}

// ---- Site permissions -----------------------------------------------------

export function getPermission(origin: string, permission: string): 'allow' | 'deny' | undefined {
  return permissionsStore.get()[`${origin}|${permission}`];
}

export function setPermission(origin: string, permission: string, value: 'allow' | 'deny'): void {
  permissionsStore.update((all) => ({ ...all, [`${origin}|${permission}`]: value }));
}

export function listPermissions(): { origin: string; permission: string; value: string }[] {
  return Object.entries(permissionsStore.get()).map(([key, value]) => {
    const [origin, permission] = key.split('|') as [string, string];
    return { origin, permission, value };
  });
}

export function clearPermission(origin: string, permission: string): void {
  permissionsStore.update((all) => {
    const next = { ...all };
    delete next[`${origin}|${permission}`];
    return next;
  });
}

// ---- Session restore ------------------------------------------------------

export function getSavedSession(): SavedWindow[] {
  return sessionStore.get().windows;
}

export function saveSession(windows: SavedWindow[]): void {
  sessionStore.set({ windows });
}

// ---- Spaces ---------------------------------------------------------------

export const SPACE_COLORS: SpaceColor[] = ['violet', 'cyan', 'emerald', 'amber', 'rose', 'blue'];

export function listSpaces(): Space[] {
  return spacesStore.get();
}

export function defaultSpaceId(): string {
  return spacesStore.get()[0]!.id;
}

export function hasSpace(id: string | undefined): id is string {
  return !!id && spacesStore.get().some((s) => s.id === id);
}

export function createSpace(name?: string): Space {
  const list = spacesStore.get();
  const used = new Set(list.map((s) => s.color));
  const color =
    SPACE_COLORS.find((c) => !used.has(c)) ?? SPACE_COLORS[list.length % SPACE_COLORS.length]!;
  const space: Space = {
    id: randomUUID(),
    name: name?.trim() || `Space ${list.length + 1}`,
    color,
  };
  spacesStore.set([...list, space]);
  profileEvents.emit('spaces', spacesStore.get());
  return space;
}

export function updateSpace(id: string, patch: Partial<Pick<Space, 'name' | 'color'>>): void {
  const clean: Partial<Space> = {};
  if (typeof patch.name === 'string' && patch.name.trim())
    clean.name = patch.name.trim().slice(0, 40);
  if (patch.color && SPACE_COLORS.includes(patch.color)) clean.color = patch.color;
  spacesStore.update((list) => list.map((s) => (s.id === id ? { ...s, ...clean } : s)));
  profileEvents.emit('spaces', spacesStore.get());
}

/** Deletes a space; the last one cannot be deleted. */
export function deleteSpace(id: string): boolean {
  const list = spacesStore.get();
  if (list.length <= 1 || !list.some((s) => s.id === id)) return false;
  spacesStore.set(list.filter((s) => s.id !== id));
  profileEvents.emit('spaces', spacesStore.get());
  return true;
}
