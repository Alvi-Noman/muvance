import clsx from 'clsx';
import { Info, Lock, Puzzle, Search, Star, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import type { TabState } from '../../shared/types';
import { displayUrl, hostOf } from '../../shared/url';
import { ui, useUiEvent } from '../common/api';
import logo from '../common/logo.svg';

function SiteBadge({ url, secure }: { url: string; secure: boolean }) {
  if (!url || url.startsWith('muvance://newtab')) return <Search className="size-4 text-space" />;
  if (url.startsWith('muvance://')) return <img src={logo} alt="" className="size-4 rounded" />;
  if (url.startsWith('chrome-extension://')) return <Puzzle className="size-4 text-muted" />;
  if (url.startsWith('http://')) {
    return (
      <span className="flex items-center gap-1 rounded-full bg-danger/15 px-2 py-0.5 text-[11px] font-semibold text-danger">
        <TriangleAlert className="size-3.5" /> Not secure
      </span>
    );
  }
  if (secure) return <Lock className="size-3.5 text-muted" />;
  return <Info className="size-4 text-muted" />;
}

/** Address and search field, styled as the browser's command bar. */
export function AddressBar({ tab, bookmarked }: { tab: TabState | null; bookmarked: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [value, setValue] = useState('');
  /** What the user actually typed (arrowing through suggestions changes `value`). */
  const typed = useRef('');

  /** The tab's address; shown whenever the user is not editing. */
  const shown = displayUrl(tab?.url ?? '');

  const focusAndSelect = () => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  };
  useUiEvent('ui:focus-address', focusAndSelect);
  useUiEvent('ui:address-done', () => inputRef.current?.blur());

  const sendQuery = (text: string) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    ui.send('omnibox:input', text, { x: rect.left, y: rect.bottom, width: rect.width });
  };

  const restore = () => {
    ui.send('omnibox:close', false);
    inputRef.current?.blur();
    ui.send('ui:focus-page');
  };

  const host = tab ? hostOf(tab.url) : '';
  const canBookmark = !!tab && /^(https?|file):/.test(tab.url);

  return (
    <div
      ref={wrapRef}
      className={clsx(
        'no-drag group relative flex h-[34px] min-w-0 flex-1 items-center gap-2.5 rounded-xl border px-3 transition-all duration-200',
        focused
          ? 'glow border-transparent bg-field-focus'
          : 'border-line bg-field hover:border-[color-mix(in_srgb,var(--space)_35%,transparent)]',
      )}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          focusAndSelect();
        }
      }}
    >
      {tab?.loading && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-3 -bottom-px h-px overflow-hidden"
        >
          <span className="block h-full w-1/3 animate-[scan_1.1s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-[var(--space)] to-transparent" />
        </span>
      )}
      <span className="flex shrink-0 items-center" title={host}>
        <SiteBadge url={tab?.url ?? ''} secure={tab?.secure ?? false} />
      </span>
      <input
        ref={inputRef}
        value={focused ? value : shown}
        spellCheck={false}
        autoComplete="off"
        aria-label="Address and search bar"
        placeholder="Search, type a URL, or press Ctrl K for commands"
        className="h-full min-w-0 flex-1 bg-transparent text-[13px] tracking-[0.01em] outline-none placeholder:text-faint"
        onFocus={(e) => {
          setFocused(true);
          setValue(shown);
          typed.current = shown;
          // Select everything on the first click, like other browsers.
          requestAnimationFrame(() => e.target.select());
        }}
        onBlur={() => {
          setFocused(false);
          ui.send('omnibox:close', true);
        }}
        onChange={(e) => {
          setValue(e.target.value);
          typed.current = e.target.value;
          sendQuery(e.target.value);
        }}
        onKeyDown={async (e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = await ui.invoke<string | null>(
              'omnibox:move',
              e.key === 'ArrowDown' ? 1 : -1,
            );
            if (next !== null) setValue(next);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const text = e.currentTarget.value;
            if (!text.trim()) return;
            ui.send('omnibox:commit', text, e.altKey);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            if (value !== typed.current) {
              setValue(typed.current);
              ui.send('omnibox:close', false);
            } else {
              restore();
            }
          }
        }}
      />
      {tab && tab.zoomPercent !== 100 && (
        <button
          type="button"
          title="Reset zoom"
          className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted hover:bg-press"
          onClick={() => ui.send('ui:command', 'zoom-reset')}
        >
          {tab.zoomPercent}%
        </button>
      )}
      {!focused && (
        <button
          type="button"
          title="Command palette (Ctrl+K)"
          className="hidden shrink-0 items-center gap-1 rounded-md border border-line px-1.5 py-0.5 font-display text-[10.5px] font-medium text-faint hover:text-fg md:flex"
          onClick={() => ui.send('ui:command', 'command-palette')}
        >
          Ctrl K
        </button>
      )}
      {canBookmark && !focused && (
        <button
          type="button"
          aria-label={bookmarked ? 'Remove from favorites' : 'Add to favorites (Ctrl+D)'}
          title={bookmarked ? 'Remove from favorites' : 'Add to favorites (Ctrl+D)'}
          className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-press hover:text-fg"
          onClick={() => ui.send('ui:command', 'bookmark-page')}
        >
          <Star
            className={clsx('size-4', bookmarked && 'fill-[var(--space)] text-[var(--space)]')}
          />
        </button>
      )}
    </div>
  );
}
