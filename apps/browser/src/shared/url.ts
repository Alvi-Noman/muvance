import type { SearchEngineId, Settings } from './types';

export const INTERNAL_SCHEME = 'muvance';
export const NEW_TAB_URL = 'muvance://newtab/';

export const INTERNAL_PAGES = [
  'newtab',
  'settings',
  'history',
  'bookmarks',
  'downloads',
  'extensions',
  'about',
  'error',
] as const;
export type InternalPage = (typeof INTERNAL_PAGES)[number];

export const SEARCH_ENGINES: Record<
  Exclude<SearchEngineId, 'custom'>,
  { name: string; search: string; suggest: string | null }
> = {
  google: {
    name: 'Google',
    search: 'https://www.google.com/search?q=%s',
    suggest: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s',
  },
  bing: {
    name: 'Bing',
    search: 'https://www.bing.com/search?q=%s',
    suggest: 'https://api.bing.com/osjson.aspx?query=%s',
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    search: 'https://duckduckgo.com/?q=%s',
    suggest: 'https://duckduckgo.com/ac/?type=list&q=%s',
  },
  brave: {
    name: 'Brave Search',
    search: 'https://search.brave.com/search?q=%s',
    suggest: 'https://search.brave.com/api/suggest?q=%s',
  },
};

type SearchSettings = Pick<Settings, 'searchEngine' | 'customSearchUrl'>;

export function searchUrl(query: string, settings: SearchSettings): string {
  const template =
    settings.searchEngine === 'custom'
      ? settings.customSearchUrl.includes('%s')
        ? settings.customSearchUrl
        : SEARCH_ENGINES.google.search
      : SEARCH_ENGINES[settings.searchEngine].search;
  return template.replace('%s', encodeURIComponent(query));
}

export function suggestUrl(query: string, settings: SearchSettings): string | null {
  if (settings.searchEngine === 'custom') return null;
  const template = SEARCH_ENGINES[settings.searchEngine].suggest;
  return template ? template.replace('%s', encodeURIComponent(query)) : null;
}

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const ALLOWED_SCHEMES = new Set([
  'http:',
  'https:',
  'file:',
  `${INTERNAL_SCHEME}:`,
  'chrome-extension:',
  'view-source:',
  'about:',
  'data:',
  'blob:',
]);

/** chrome://x links (common in extension docs) open the matching Muvance page. */
function mapChromeUrl(input: string): string | null {
  const m = /^(?:chrome|edge|brave):\/\/([a-z-]+)/i.exec(input);
  if (!m) return null;
  const page = m[1]!.toLowerCase();
  if ((INTERNAL_PAGES as readonly string[]).includes(page)) return `muvance://${page}/`;
  return null;
}

function looksLikeHost(text: string): boolean {
  if (/\s/.test(text)) return false;
  const host = text.split(/[/?#]/, 1)[0]!;
  const hostname = host.replace(/:\d+$/, '');
  if (hostname === 'localhost') return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (/^\[[0-9a-f:]+\]$/i.test(hostname)) return true;
  // Needs a dot and a plausible top-level domain.
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,63}$/i.test(hostname);
}

/**
 * Turns whatever was typed into the address bar into a URL to load:
 * a full URL, a bare host ("muvance.com"), a Windows path, or else a search.
 */
export function resolveInput(raw: string, settings: SearchSettings): string {
  const text = raw.trim();
  if (!text) return NEW_TAB_URL;

  const chrome = mapChromeUrl(text);
  if (chrome) return chrome;

  if (/^[a-z]:[\\/]/i.test(text)) {
    return 'file:///' + text.replace(/\\/g, '/');
  }

  if (SCHEME_RE.test(text) && !looksLikeHost(text)) {
    try {
      const url = new URL(text);
      if (ALLOWED_SCHEMES.has(url.protocol)) return url.href;
    } catch {
      // Not a URL: fall through to search.
    }
    // "localhost:3000" parses as scheme "localhost:".
    if (/^localhost:\d+/i.test(text)) return 'http://' + text;
    return searchUrl(text, settings);
  }

  if (looksLikeHost(text)) {
    const isLocal = /^(localhost|127\.|10\.|192\.168\.|\[)/i.test(text);
    try {
      return new URL((isLocal ? 'http://' : 'https://') + text).href;
    } catch {
      return searchUrl(text, settings);
    }
  }

  return searchUrl(text, settings);
}

/** What the address bar shows for a URL when it is not being edited. */
export function displayUrl(url: string): string {
  if (!url || url === NEW_TAB_URL || url === 'about:blank') return '';
  if (url.startsWith(`${INTERNAL_SCHEME}://`)) return url.replace(/\/$/, '');
  return url;
}

export function internalPageOf(url: string): InternalPage | null {
  try {
    const u = new URL(url);
    if (u.protocol !== `${INTERNAL_SCHEME}:`) return null;
    return (INTERNAL_PAGES as readonly string[]).includes(u.hostname)
      ? (u.hostname as InternalPage)
      : null;
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Query parameters that only track where a click came from. */
const TRACKING_PARAMS = [
  /^utm_/i,
  /^(fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|li_fat_id|igshid|mc_cid|mc_eid)$/i,
  /^(_hsenc|_hsmi|__hssc|__hstc|__hsfp|hsCtaTracking|mkt_tok|oly_enc_id|oly_anon_id|vero_id)$/i,
  /^(ref_src|ref_url|si|spm|scm|_ga|_gl)$/i,
];

/** Removes tracking parameters (utm_*, fbclid, gclid, …) from a link. */
export function cleanUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  if (!/^https?:$/.test(u.protocol)) return url;
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING_PARAMS.some((re) => re.test(key))) u.searchParams.delete(key);
  }
  return u.href.replace(/\?$/, '');
}
