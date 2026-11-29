import { net } from 'electron';
import type { Suggestion } from '../shared/types';
import { resolveInput, searchUrl, suggestUrl } from '../shared/url';
import { getSettings, matchBookmarks, matchHistory } from './profile';

function looksLikeSearch(url: string, text: string): boolean {
  return url === searchUrl(text.trim(), getSettings());
}

/** Instant suggestions from what was typed, bookmarks and history. */
export function localSuggestions(text: string): Suggestion[] {
  const settings = getSettings();
  const typed = text.trim();
  if (!typed) return [];
  const resolved = resolveInput(typed, settings);
  const items: Suggestion[] = [];
  const seen = new Set<string>();
  const push = (s: Suggestion) => {
    if (seen.has(s.url)) return;
    seen.add(s.url);
    items.push(s);
  };

  if (looksLikeSearch(resolved, typed)) {
    push({ kind: 'search', text: typed, url: resolved });
  } else {
    push({ kind: 'url', text: resolved, url: resolved });
  }
  for (const b of matchBookmarks(typed, 2)) {
    push({ kind: 'bookmark', text: b.url, url: b.url, title: b.title });
  }
  for (const h of matchHistory(typed, 4)) {
    push({ kind: 'history', text: h.url, url: h.url, title: h.title });
  }
  return items;
}

let controller: AbortController | null = null;

/** Search-engine suggestions; resolves to [] when off, offline or superseded. */
export async function remoteSuggestions(text: string): Promise<Suggestion[]> {
  const settings = getSettings();
  const typed = text.trim();
  controller?.abort();
  if (!settings.searchSuggestions || typed.length < 2) return [];
  const url = suggestUrl(typed, settings);
  if (!url) return [];

  controller = new AbortController();
  const signal = controller.signal;
  const timeout = setTimeout(() => controller?.abort(), 2500);
  try {
    const res = await net.fetch(url, { signal, credentials: 'omit' } as RequestInit);
    if (!res.ok) return [];
    const body = (await res.json()) as unknown;
    // OpenSearch format: [query, [suggestion, ...]]
    const list = Array.isArray(body) && Array.isArray(body[1]) ? (body[1] as unknown[]) : [];
    return list
      .filter((s): s is string => typeof s === 'string' && s.toLowerCase() !== typed.toLowerCase())
      .slice(0, 5)
      .map((s) => ({ kind: 'search', text: s, url: searchUrl(s, settings) }));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
