import type { BrowserCommand, PaletteItem, Space, TabState } from '../shared/types';
import { hostOf, resolveInput } from '../shared/url';
import { getSettings, listBookmarks, matchHistory } from './profile';

interface CommandDef {
  command: BrowserCommand;
  title: string;
  hint?: string;
  keywords?: string;
}

const COMMANDS: CommandDef[] = [
  { command: 'new-tab', title: 'New tab', hint: 'Ctrl+T' },
  { command: 'new-window', title: 'New window', hint: 'Ctrl+N' },
  {
    command: 'new-private-window',
    title: 'New private window',
    hint: 'Ctrl+Shift+N',
    keywords: 'incognito',
  },
  {
    command: 'split-view',
    title: 'Toggle split view',
    hint: 'Ctrl+Shift+S',
    keywords: 'side by side two tabs',
  },
  {
    command: 'focus-mode',
    title: 'Toggle focus mode',
    hint: 'Ctrl+Shift+F',
    keywords: 'zen distraction hide',
  },
  { command: 'toggle-sidebar', title: 'Collapse or expand sidebar', hint: 'Ctrl+\\' },
  { command: 'new-space', title: 'New space', keywords: 'workspace profile' },
  { command: 'copy-clean-link', title: 'Copy clean link', keywords: 'utm tracking share url' },
  { command: 'screenshot', title: 'Screenshot page to clipboard', keywords: 'capture image' },
  {
    command: 'bookmark-page',
    title: 'Bookmark this page',
    hint: 'Ctrl+D',
    keywords: 'favorite star',
  },
  { command: 'reopen-closed-tab', title: 'Reopen closed tab', hint: 'Ctrl+Shift+T' },
  { command: 'find', title: 'Find in page', hint: 'Ctrl+F' },
  { command: 'history', title: 'History', hint: 'Ctrl+H' },
  { command: 'downloads', title: 'Downloads', hint: 'Ctrl+J' },
  { command: 'bookmarks', title: 'Bookmarks', hint: 'Ctrl+Shift+O' },
  { command: 'extensions', title: 'Extensions', keywords: 'addons plugins web store' },
  { command: 'settings', title: 'Settings', hint: 'Ctrl+,', keywords: 'preferences options' },
  { command: 'zoom-in', title: 'Zoom in', hint: 'Ctrl+=' },
  { command: 'zoom-out', title: 'Zoom out', hint: 'Ctrl+-' },
  { command: 'zoom-reset', title: 'Reset zoom', hint: 'Ctrl+0' },
  { command: 'print', title: 'Print', hint: 'Ctrl+P' },
  { command: 'save-page', title: 'Save page as', hint: 'Ctrl+S' },
  { command: 'devtools', title: 'Developer tools', hint: 'F12', keywords: 'inspect console' },
  { command: 'view-source', title: 'View page source', hint: 'Ctrl+U' },
  { command: 'fullscreen', title: 'Full screen', hint: 'F11' },
  { command: 'about', title: 'About Muvance Browser' },
];

/** 0 = no match; higher is better. Every word must appear. */
function score(query: string, ...fields: (string | undefined)[]): number {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;
  const hay = fields.filter(Boolean).join(' ').toLowerCase();
  let total = 0;
  for (const w of words) {
    const i = hay.indexOf(w);
    if (i < 0) return 0;
    total += i === 0 || /\W/.test(hay[i - 1] ?? ' ') ? 3 : 1;
  }
  return total;
}

export function paletteItems(
  query: string,
  ctx: {
    tabs: TabState[];
    activeTabId: number | null;
    spaces: Space[];
    spaceId: string;
    isPrivate: boolean;
  },
): PaletteItem[] {
  const q = query.trim();
  const scored: { item: PaletteItem; score: number }[] = [];
  const add = (item: PaletteItem, s: number, boost = 0) => {
    if (s > 0) scored.push({ item, score: s + boost });
  };

  for (const tab of ctx.tabs) {
    if (tab.id === ctx.activeTabId && !q) continue;
    const space = ctx.spaces.find((s) => s.id === tab.spaceId);
    add(
      {
        id: `tab:${tab.id}`,
        kind: 'tab',
        title: tab.title || tab.url,
        subtitle: `${space && ctx.spaces.length > 1 ? `${space.name} · ` : ''}${hostOf(tab.url)}`,
        icon: tab.favicon,
        hint: 'Switch to tab',
      },
      score(q, tab.title, tab.url),
      q ? 6 : 4,
    );
  }

  for (const cmd of COMMANDS) {
    if (ctx.isPrivate && (cmd.command === 'new-space' || cmd.command === 'extensions')) continue;
    add(
      { id: `cmd:${cmd.command}`, kind: 'command', title: cmd.title, hint: cmd.hint },
      score(q, cmd.title, cmd.keywords),
      q ? 4 : 0,
    );
  }

  if (!ctx.isPrivate) {
    for (const space of ctx.spaces) {
      if (space.id === ctx.spaceId) continue;
      add(
        { id: `space:${space.id}`, kind: 'space', title: `Go to ${space.name}`, subtitle: 'Space' },
        score(q, space.name, 'space switch'),
        q ? 5 : 1,
      );
    }
  }

  if (q) {
    for (const b of listBookmarks()) {
      add(
        { id: `url:${b.url}`, kind: 'bookmark', title: b.title, subtitle: b.url, icon: null },
        score(q, b.title, b.url),
        3,
      );
    }
    for (const h of matchHistory(q, 6)) {
      add({ id: `url:${h.url}`, kind: 'history', title: h.title || h.url, subtitle: h.url }, 1, 1);
    }
  }

  const seen = new Set<string>();
  const items = scored
    .sort((a, b) => b.score - a.score)
    .map((s) => s.item)
    .filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)))
    .slice(0, q ? 12 : 14);

  if (q) {
    const target = resolveInput(q, getSettings());
    const isSearch = !/^(https?|file|muvance):/.test(q) && target.includes(encodeURIComponent(q));
    const go: PaletteItem = {
      id: `go:${q}`,
      kind: 'search',
      title: isSearch ? `Search the web for “${q}”` : `Open ${target}`,
    };
    // A typed address goes first; a web search goes last unless nothing else matched.
    if (!isSearch || items.length === 0) items.unshift(go);
    else items.push(go);
  }
  return items;
}
