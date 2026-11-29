import clsx from 'clsx';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  EllipsisVertical,
  Home,
  Minimize2,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type {
  AccountInfo,
  MonitorStatus,
  Bookmark,
  DownloadInfo,
  FindResult,
  Settings,
  Space,
  WindowState,
} from '../../shared/types';
import { ui, useUiEvent } from '../common/api';
import { applySpaceColor } from '../common/spaces';
import { AddressBar } from './AddressBar';
import { SIDEBAR_RAIL, SIDEBAR_WIDTH, Sidebar } from './Sidebar';

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'browser-action-list': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement>,
        HTMLElement
      > & {
        partition?: string;
        alignment?: string;
        tab?: string;
      };
    }
  }
}

interface InitialState {
  window: WindowState;
  settings: Settings;
  bookmarks: Bookmark[];
  downloads: DownloadInfo[];
  spaces: Space[];
  account: AccountInfo | null;
  monitor: MonitorStatus;
}

const TOPBAR = 44;
const FOCUS_TOPBAR = 30;
const GUTTER = 8;
/** Room for the Windows minimise / maximise / close buttons. */
const CAPTION_WIDTH = 140;

function ToolButton({
  label,
  onClick,
  disabled,
  children,
  className,
  active,
}: {
  label: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={clsx(
        'no-drag grid size-8 shrink-0 place-items-center rounded-lg transition-colors hover:bg-hover active:bg-press disabled:text-faint disabled:hover:bg-transparent',
        active ? 'text-[var(--space)]' : 'text-fg',
        className,
      )}
    >
      {children}
    </button>
  );
}

function DownloadsButton({ downloads }: { downloads: DownloadInfo[] }) {
  const [startedAt] = useState(() => Date.now());
  const recent = downloads.filter((d) => d.startedAt >= startedAt - 60 * 60 * 1000);
  if (recent.length === 0) return null;
  const active = recent.filter((d) => d.status === 'progressing');
  const total = active.reduce((n, d) => n + d.totalBytes, 0);
  const received = active.reduce((n, d) => n + d.receivedBytes, 0);
  const progress = active.length && total ? received / total : active.length ? 0.15 : 1;
  const r = 13;
  const c = 2 * Math.PI * r;
  return (
    <ToolButton
      label="Downloads (Ctrl+J)"
      onClick={() => ui.send('ui:command', 'downloads')}
      className="relative"
    >
      {active.length > 0 && (
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 32 32" aria-hidden>
          <circle cx="16" cy="16" r={r} fill="none" stroke="var(--line)" strokeWidth="2" />
          <circle
            cx="16"
            cy="16"
            r={r}
            fill="none"
            stroke="var(--space)"
            strokeWidth="2"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - progress)}
            strokeLinecap="round"
          />
        </svg>
      )}
      {active.length > 0 ? <ArrowDown className="size-4" /> : <Download className="size-[17px]" />}
    </ToolButton>
  );
}

function FindBar({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<FindResult>({ active: 0, total: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  useUiEvent<[FindResult]>('find:result', setResult);
  useUiEvent('find:open', () => {
    inputRef.current?.focus();
    inputRef.current?.select();
  });
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const find = (forward: boolean, findNext: boolean) =>
    ui.send('find:query', text, forward, findNext);

  return (
    <div className="no-drag glow flex h-[34px] min-w-0 flex-1 items-center gap-1 rounded-xl bg-field-focus pr-1 pl-3">
      <Search className="size-4 shrink-0 text-[var(--space)]" />
      <input
        ref={inputRef}
        value={text}
        aria-label="Find in page"
        placeholder="Find in page"
        className="h-full min-w-0 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-faint"
        onChange={(e) => {
          setText(e.target.value);
          ui.send('find:query', e.target.value, true, false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') find(!e.shiftKey, true);
          if (e.key === 'Escape') onClose();
        }}
      />
      <span className="shrink-0 px-1 font-display text-[12px] text-muted tabular-nums">
        {text ? `${result.active}/${result.total}` : ''}
      </span>
      <ToolButton
        label="Previous match (Shift+Enter)"
        onClick={() => find(false, true)}
        disabled={!text}
      >
        <ChevronUp className="size-4" />
      </ToolButton>
      <ToolButton label="Next match (Enter)" onClick={() => find(true, true)} disabled={!text}>
        <ChevronDown className="size-4" />
      </ToolButton>
      <ToolButton label="Close find (Esc)" onClick={onClose}>
        <X className="size-4" />
      </ToolButton>
    </div>
  );
}

/** Short confirmation shown over the top bar (pages cover the rest of the window). */
function Toast({ left, top }: { left: string; top: number }) {
  const [message, setMessage] = useState<{ text: string; key: number; ms: number } | null>(null);
  useUiEvent<[string, number?]>('ui:toast', (text, ms) =>
    setMessage({ text, key: Date.now(), ms: ms ?? 2600 }),
  );
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), message.ms);
    return () => clearTimeout(t);
  }, [message]);
  if (!message) return null;
  return (
    <div
      key={message.key}
      role="status"
      style={{ left, top, animationDuration: `${message.ms}ms` }}
      className="pointer-events-none absolute z-20 max-w-[70vw] -translate-x-1/2 animate-[toast_2.6s_ease_forwards] truncate rounded-full border border-line bg-[var(--chrome-solid)] px-4 py-1.5 text-[12.5px] font-medium whitespace-nowrap shadow-pop"
    >
      <span className="mr-2 inline-block size-1.5 rounded-full bg-[var(--space)] align-middle shadow-[0_0_8px_var(--space)]" />
      {message.text}
    </div>
  );
}

export function App() {
  const [state, setState] = useState<InitialState | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [hoverReveal, setReveal] = useState(false);

  useEffect(() => {
    ui.invoke<InitialState>('ui:get-state').then(setState).catch(console.error);
  }, []);

  useUiEvent<[WindowState]>('window:state', (window) =>
    setState((s) => (s ? { ...s, window } : s)),
  );
  useUiEvent<[Settings]>('settings:changed', (settings) =>
    setState((s) => (s ? { ...s, settings } : s)),
  );
  useUiEvent<[Bookmark[]]>('bookmarks:changed', (bookmarks) =>
    setState((s) => (s ? { ...s, bookmarks } : s)),
  );
  useUiEvent<[DownloadInfo[]]>('downloads:changed', (downloads) =>
    setState((s) => (s ? { ...s, downloads } : s)),
  );
  useUiEvent<[Space[]]>('spaces:changed', (spaces) => setState((s) => (s ? { ...s, spaces } : s)));
  useUiEvent<[AccountInfo | null]>('account:changed', (account) =>
    setState((s) => (s ? { ...s, account } : s)),
  );
  useUiEvent<[MonitorStatus]>('monitor:changed', (monitor) =>
    setState((s) => (s ? { ...s, monitor } : s)),
  );
  useUiEvent('find:open', () => setFindOpen(true));
  useUiEvent('find:close', () => setFindOpen(false));

  const win = state?.window;
  const isPrivate = win?.isPrivate ?? false;
  const focusMode = win?.focusMode ?? false;
  /** In focus mode, hovering the left edge brings the sidebar back. */
  const reveal = focusMode && hoverReveal;
  const collapsed = state?.settings.sidebarCollapsed ?? false;
  const space = state?.spaces.find((s) => s.id === win?.spaceId) ?? null;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('private', isPrivate);
    root.classList.toggle('mica', !!win?.mica);
    applySpaceColor(isPrivate ? null : (space?.color ?? null));
  }, [isPrivate, win?.mica, space?.color]);

  // Geometry of the page area; the main process places the page views there.
  const sidebarWidth = focusMode
    ? reveal
      ? SIDEBAR_WIDTH
      : 6
    : collapsed
      ? SIDEBAR_RAIL
      : SIDEBAR_WIDTH;
  const insets = {
    top: focusMode ? FOCUS_TOPBAR : TOPBAR,
    left: sidebarWidth,
    right: focusMode ? 0 : GUTTER,
    bottom: focusMode ? 0 : GUTTER,
  };
  const insetKey = `${insets.top},${insets.left},${insets.right},${insets.bottom}`;
  useLayoutEffect(() => {
    const [top, left, right, bottom] = insetKey.split(',').map(Number);
    ui.send('ui:insets', { top, left, right, bottom });
  }, [insetKey]);

  const tab = win?.tabs.find((t) => t.id === win.activeTabId) ?? null;
  const settings = state?.settings;
  const bookmarked = !!tab && !!state?.bookmarks.some((b) => b.url === tab.url);
  const command = (name: string) => () => ui.send('ui:command', name);
  const closeFind = () => {
    setFindOpen(false);
    ui.send('find:stop');
  };

  const pageFrame = (
    <div
      aria-hidden
      className="pointer-events-none absolute rounded-[11px] border border-line shadow-[0_18px_50px_-20px_rgb(0_0_0/0.6),0_0_0_1px_color-mix(in_srgb,var(--space)_12%,transparent)]"
      style={{
        top: insets.top - 1,
        left: insets.left - 1,
        right: insets.right - 1,
        bottom: insets.bottom - 1,
      }}
    />
  );

  return (
    <div className="chrome-bg fixed inset-0 overflow-hidden select-none">
      {!win?.fullscreen && !focusMode && pageFrame}

      {(!focusMode || reveal) && state && win && (
        <Sidebar
          tabs={win.tabs}
          activeTabId={win.activeTabId}
          split={win.split}
          spaces={state.spaces}
          spaceId={win.spaceId}
          bookmarks={state.bookmarks}
          showFavorites={settings?.showBookmarksBar ?? true}
          collapsed={!focusMode && collapsed}
          isPrivate={isPrivate}
          account={state.account}
          monitor={state.monitor}
          width={focusMode ? SIDEBAR_WIDTH : sidebarWidth}
          onMouseLeave={focusMode ? () => setReveal(false) : undefined}
        />
      )}

      {focusMode && !reveal && (
        // Hover the left edge to bring the tabs back.
        <div
          className="absolute top-0 bottom-0 left-0 w-1.5 bg-gradient-to-b from-[var(--space)] to-[var(--space-2)] opacity-40 transition-opacity hover:opacity-100"
          onMouseEnter={() => setReveal(true)}
        />
      )}

      {/* Top bar */}
      <header
        className="drag absolute top-0 right-0 flex items-center gap-1"
        style={{
          left: sidebarWidth,
          height: insets.top,
          paddingRight: CAPTION_WIDTH,
          paddingLeft: focusMode ? 10 : 4,
        }}
      >
        {focusMode ? (
          <>
            <span className="min-w-0 flex-1 truncate text-center font-display text-[12px] text-muted">
              {tab?.title}
            </span>
            <button
              type="button"
              className="no-drag flex h-6 items-center gap-1.5 rounded-md px-2 text-[11.5px] text-muted hover:bg-hover hover:text-fg"
              onClick={command('focus-mode')}
              title="Exit focus mode (Ctrl+Shift+F)"
            >
              <Minimize2 className="size-3.5" /> Exit focus
            </button>
          </>
        ) : (
          <>
            <ToolButton
              label="Back (Alt+Left)"
              onClick={command('back')}
              disabled={!tab?.canGoBack}
            >
              <ArrowLeft className="size-[17px]" />
            </ToolButton>
            <ToolButton
              label="Forward (Alt+Right)"
              onClick={command('forward')}
              disabled={!tab?.canGoForward}
            >
              <ArrowRight className="size-[17px]" />
            </ToolButton>
            {tab?.loading ? (
              <ToolButton label="Stop loading" onClick={command('stop')}>
                <X className="size-[17px]" />
              </ToolButton>
            ) : (
              <ToolButton label="Reload (Ctrl+R)" onClick={command('reload')}>
                <RotateCw className="size-4" />
              </ToolButton>
            )}
            {settings?.showHomeButton && (
              <ToolButton label="Home (Alt+Home)" onClick={command('home')}>
                <Home className="size-[17px]" />
              </ToolButton>
            )}

            <div className="mx-2 flex min-w-0 flex-1 justify-center">
              <div className="flex w-full max-w-[780px] min-w-0">
                {findOpen ? (
                  <FindBar onClose={closeFind} />
                ) : (
                  <AddressBar tab={tab} bookmarked={bookmarked} />
                )}
              </div>
            </div>

            {tab?.crashed && (
              <button
                type="button"
                className="no-drag h-7 rounded-lg bg-danger/15 px-2.5 text-[12px] font-semibold text-danger"
                onClick={command('reload')}
              >
                Page crashed · Reload
              </button>
            )}
            {!isPrivate && <browser-action-list alignment="bottom left" />}
            <DownloadsButton downloads={state?.downloads ?? []} />
            <ToolButton
              label={win?.split ? 'Close split view (Ctrl+Shift+S)' : 'Split view (Ctrl+Shift+S)'}
              onClick={command('split-view')}
              active={!!win?.split}
            >
              <Columns2 className="size-[17px]" />
            </ToolButton>
            <ToolButton
              label="Menu"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                ui.send('ui:menu', rect.right - 280, rect.bottom + 4);
              }}
            >
              <EllipsisVertical className="size-[17px]" />
            </ToolButton>
          </>
        )}
      </header>

      <Toast
        top={focusMode ? 2 : 5}
        left={`calc(${sidebarWidth}px + (100% - ${sidebarWidth + CAPTION_WIDTH}px) / 2)`}
      />
    </div>
  );
}
