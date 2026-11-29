import clsx from 'clsx';
import {
  Coffee,
  Columns2,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { AccountInfo, Bookmark, MonitorStatus, Space, TabState } from '../../shared/types';
import { ui, useUiEvent } from '../common/api';
import logo from '../common/logo.svg';
import { spaceGradient } from '../common/spaces';

export const SIDEBAR_WIDTH = 264;
export const SIDEBAR_RAIL = 68;

function Favicon({ tab, className }: { tab: TabState; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (tab.loading) {
    return (
      <span
        aria-hidden
        className={clsx(
          'size-4 shrink-0 animate-spin rounded-full border-2 border-[color-mix(in_srgb,var(--space)_25%,transparent)] border-t-[var(--space)]',
          className,
        )}
      />
    );
  }
  if (tab.url.startsWith('muvance://')) {
    return <img src={logo} alt="" className={clsx('size-4 shrink-0 rounded', className)} />;
  }
  if (tab.favicon && tab.favicon !== 'data:,' && broken !== tab.favicon) {
    return (
      <img
        src={tab.favicon}
        alt=""
        className={clsx('size-4 shrink-0', className)}
        onError={() => setBroken(tab.favicon)}
      />
    );
  }
  return <Globe aria-hidden className={clsx('size-4 shrink-0 text-muted', className)} />;
}

function originIcon(url: string): string | null {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.origin}/favicon.ico` : null;
  } catch {
    return null;
  }
}

function FavoritesDock({ bookmarks }: { bookmarks: Bookmark[] }) {
  const [broken, setBroken] = useState<Set<string>>(new Set());
  if (bookmarks.length === 0) return null;
  return (
    <div className="grid grid-cols-4 gap-1.5 px-2.5 pb-3" aria-label="Favorites">
      {bookmarks.slice(0, 12).map((b) => {
        const icon = originIcon(b.url);
        let letter = '•';
        try {
          letter = new URL(b.url).hostname.replace(/^www\./, '')[0]?.toUpperCase() ?? '•';
        } catch {
          // keep the dot
        }
        return (
          <button
            key={b.id}
            type="button"
            title={`${b.title}\n${b.url}\nShift+click to peek`}
            className="no-drag glass grid h-11 place-items-center rounded-xl transition hover:-translate-y-px hover:border-[color-mix(in_srgb,var(--space)_45%,transparent)]"
            onClick={(e) =>
              ui.send(
                'ui:open-url',
                b.url,
                e.shiftKey ? 'peek' : e.ctrlKey ? 'background' : 'current',
              )
            }
            onAuxClick={(e) => {
              if (e.button === 1) ui.send('ui:open-url', b.url, 'background');
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              ui.send('ui:bookmark-menu', b.url, e.clientX, e.clientY);
            }}
          >
            {icon && !broken.has(b.id) ? (
              <img
                src={icon}
                alt=""
                className="size-[18px]"
                onError={() => setBroken((s) => new Set(s).add(b.id))}
              />
            ) : (
              <span className="font-display text-[13px] font-semibold text-muted">{letter}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function SpaceSwitcher({
  spaces,
  current,
  collapsed,
}: {
  spaces: Space[];
  current: string;
  collapsed: boolean;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useUiEvent<[string]>('ui:space-rename', (id) => setRenaming(id));
  useEffect(() => {
    if (renaming) inputRef.current?.select();
  }, [renaming]);
  const active = spaces.find((s) => s.id === current);

  return (
    <div className="border-t border-line px-2.5 pt-2.5 pb-3">
      {!collapsed && active && (
        <div className="mb-2 flex h-6 items-center px-1">
          {renaming === active.id ? (
            <input
              ref={inputRef}
              defaultValue={active.name}
              aria-label="Space name"
              maxLength={40}
              className="no-drag h-6 w-full rounded-md bg-field px-1.5 font-display text-[13px] font-semibold outline-none"
              onBlur={(e) => {
                ui.send('space:rename', active.id, e.target.value);
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') setRenaming(null);
              }}
            />
          ) : (
            <button
              type="button"
              title="Double-click to rename"
              className="no-drag truncate font-display text-[13px] font-semibold tracking-wide"
              onDoubleClick={() => setRenaming(active.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                ui.send('space:menu', active.id, e.clientX, e.clientY);
              }}
            >
              <span className="text-gradient">{active.name}</span>
            </button>
          )}
          <span className="ml-auto font-display text-[10px] tracking-[0.18em] text-faint uppercase">
            Space
          </span>
        </div>
      )}
      <div className={clsx('flex gap-1.5', collapsed ? 'flex-col items-center' : 'flex-wrap')}>
        {spaces.map((space, i) => {
          const on = space.id === current;
          return (
            <button
              key={space.id}
              type="button"
              aria-label={`${space.name} space (Alt+${i + 1})`}
              aria-pressed={on}
              title={`${space.name}  ·  Alt+${i + 1}\nRight-click for options`}
              className={clsx(
                'no-drag grid size-8 place-items-center rounded-xl transition',
                on ? 'bg-surface-2 glow' : 'hover:bg-hover',
              )}
              onClick={() => ui.send('space:select', space.id)}
              onDoubleClick={() => setRenaming(space.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                ui.send('space:menu', space.id, e.clientX, e.clientY);
              }}
            >
              <span
                className={clsx(
                  'rounded-full transition-all',
                  on ? 'size-3.5' : 'size-2.5 opacity-70',
                )}
                style={{ background: spaceGradient(space.color) }}
              />
            </button>
          );
        })}
        <button
          type="button"
          aria-label="New space"
          title="New space"
          className="no-drag grid size-8 place-items-center rounded-xl text-faint hover:bg-hover hover:text-fg"
          onClick={() => ui.send('space:create')}
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase() ||
    'M'
  );
}

/** The signed-in Muvance account; click for Manage account / Sign out. */
/** Take a break / end it (only during work hours, when activity is recorded). */
function BreakButton({ monitor, collapsed }: { monitor: MonitorStatus; collapsed: boolean }) {
  if (!monitor.tracking) return null;
  const used = Math.floor(monitor.breakUsedSeconds / 60);
  const left = monitor.breakMinutes - used;
  const label = monitor.onBreak ? 'End break' : 'Take a break';
  return (
    <button
      type="button"
      title={`${label} · ${used} of ${monitor.breakMinutes} min used today`}
      onClick={() => ui.send('ui:command', 'toggle-break')}
      className={clsx(
        'no-drag flex shrink-0 items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-medium transition',
        collapsed ? 'size-8' : 'h-8 px-2.5',
        monitor.onBreak
          ? 'animate-pulse bg-amber-400/20 text-amber-300'
          : 'text-muted hover:bg-hover hover:text-fg',
      )}
    >
      <Coffee className="size-4" />
      {!collapsed && (monitor.onBreak ? 'End break' : left < 0 ? `${-left}m over` : `${left}m`)}
    </button>
  );
}

function AccountButton({
  account,
  monitor,
  collapsed,
}: {
  account: AccountInfo;
  monitor: MonitorStatus;
  collapsed: boolean;
}) {
  return (
    <div
      className={clsx(
        'flex gap-1 border-t border-line px-2.5 py-2',
        collapsed ? 'flex-col items-center' : 'items-center',
      )}
    >
      <button
        type="button"
        title={account.email ? `${account.name}\n${account.email}` : account.name}
        className={clsx(
          'no-drag flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-hover',
          collapsed && 'justify-center',
        )}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          ui.send('account:menu', r.left, r.top - 120);
        }}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--space)] to-[var(--space-2)] font-display text-[12px] font-semibold text-white">
          {initials(account.name)}
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-medium">{account.name}</span>
            {account.email && (
              <span className="block truncate text-[11.5px] text-faint">{account.email}</span>
            )}
          </span>
        )}
      </button>
      <BreakButton monitor={monitor} collapsed={collapsed} />
    </div>
  );
}

export function Sidebar({
  tabs,
  activeTabId,
  split,
  spaces,
  spaceId,
  bookmarks,
  showFavorites,
  collapsed,
  isPrivate,
  width,
  account,
  monitor,
  onMouseLeave,
}: {
  tabs: TabState[];
  activeTabId: number | null;
  split: [number, number] | null;
  spaces: Space[];
  spaceId: string;
  bookmarks: Bookmark[];
  showFavorites: boolean;
  collapsed: boolean;
  isPrivate: boolean;
  width: number;
  account: AccountInfo | null;
  monitor: MonitorStatus;
  onMouseLeave?: () => void;
}) {
  const [dragId, setDragId] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const list = tabs.filter((t) => t.spaceId === spaceId);

  const onDrop = () => {
    if (dragId !== null && dropIndex !== null) {
      const from = list.findIndex((t) => t.id === dragId);
      ui.send('ui:move-tab', dragId, dropIndex > from ? dropIndex - 1 : dropIndex);
    }
    setDragId(null);
    setDropIndex(null);
  };

  return (
    <aside
      aria-label="Tabs"
      className="absolute top-0 bottom-0 left-0 flex flex-col overflow-hidden"
      style={{ width }}
      onMouseLeave={onMouseLeave}
    >
      {/* Header: brand + collapse */}
      <div
        className={clsx(
          'drag flex h-11 shrink-0 items-center gap-2',
          collapsed ? 'justify-center px-2' : 'px-3.5',
        )}
      >
        <img src={logo} alt="" className="size-6 rounded-lg shadow-[0_0_18px_-2px_var(--space)]" />
        {!collapsed && (
          <span className="font-display text-[14px] font-semibold tracking-wide">
            Muvance
            {isPrivate && (
              <span className="ml-2 rounded-md bg-[color-mix(in_srgb,var(--space)_22%,transparent)] px-1.5 py-0.5 text-[10px] tracking-[0.14em] text-[var(--space)] uppercase">
                Private
              </span>
            )}
          </span>
        )}
        {!collapsed && (
          <button
            type="button"
            aria-label="Collapse sidebar (Ctrl+\)"
            title="Collapse sidebar (Ctrl+\)"
            className="no-drag ml-auto grid size-7 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg"
            onClick={() => ui.send('ui:command', 'toggle-sidebar')}
          >
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>

      {collapsed && (
        <button
          type="button"
          aria-label="Expand sidebar (Ctrl+\)"
          title="Expand sidebar (Ctrl+\)"
          className="no-drag mx-auto mb-1 grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg"
          onClick={() => ui.send('ui:command', 'toggle-sidebar')}
        >
          <PanelLeftOpen className="size-4" />
        </button>
      )}

      {showFavorites && !collapsed && !isPrivate && <FavoritesDock bookmarks={bookmarks} />}

      {/* New tab */}
      <div className="px-2.5 pb-1.5">
        <button
          type="button"
          title="New tab (Ctrl+T)"
          className={clsx(
            'no-drag flex h-9 w-full items-center gap-2.5 rounded-xl text-[13px] text-muted transition hover:bg-hover hover:text-fg',
            collapsed ? 'justify-center' : 'px-3',
          )}
          onClick={() => ui.send('ui:command', 'new-tab')}
        >
          <Plus className="size-4" />
          {!collapsed && <span>New tab</span>}
          {!collapsed && (
            <kbd className="ml-auto font-display text-[10.5px] text-faint">Ctrl T</kbd>
          )}
        </button>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-orientation="vertical"
        className="no-drag min-h-0 flex-1 space-y-0.5 overflow-x-hidden overflow-y-auto px-2.5 pb-2"
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
      >
        {list.map((tab, index) => {
          const active = tab.id === activeTabId;
          const inSplit = !!split?.includes(tab.id);
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              title={collapsed ? tab.title : `${tab.title}\n${tab.url}`}
              draggable
              onDragStart={(e) => {
                setDragId(tab.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                setDropIndex(e.clientY < rect.top + rect.height / 2 ? index : index + 1);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDropIndex(null);
              }}
              onMouseDown={(e) => {
                if (e.button === 0) ui.send('ui:select-tab', tab.id);
              }}
              onAuxClick={(e) => {
                if (e.button === 1) ui.send('ui:close-tab', tab.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                ui.send('ui:tab-menu', tab.id, e.clientX, e.clientY);
              }}
              className={clsx(
                'group relative flex h-9 items-center gap-2.5 rounded-xl text-[13px] transition-colors select-none',
                collapsed ? 'justify-center' : 'pr-1.5 pl-3',
                active
                  ? 'bg-surface-2 text-fg shadow-[inset_0_0_0_1px_var(--line)]'
                  : inSplit
                    ? 'bg-surface text-fg'
                    : 'text-muted hover:bg-hover hover:text-fg',
                dragId === tab.id && 'opacity-40',
              )}
            >
              {active && (
                <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-gradient-to-b from-[var(--space)] to-[var(--space-2)] shadow-[0_0_10px_var(--space)]" />
              )}
              {dropIndex === index && dragId !== null && (
                <span className="absolute -top-px right-2 left-2 h-0.5 rounded bg-[var(--space)]" />
              )}
              <Favicon tab={tab} />
              {!collapsed && (
                <span className="min-w-0 flex-1 truncate">{tab.title || 'New tab'}</span>
              )}
              {!collapsed && inSplit && (
                <Columns2
                  aria-label="In split view"
                  className="size-3.5 shrink-0 text-[var(--space)]"
                />
              )}
              {!collapsed && (tab.audible || tab.muted) && (
                <button
                  type="button"
                  aria-label={tab.muted ? 'Unmute tab' : 'Mute tab'}
                  className="grid size-6 shrink-0 place-items-center rounded-lg hover:bg-press"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => ui.send('ui:toggle-mute', tab.id)}
                >
                  {tab.muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                </button>
              )}
              {!collapsed && (
                <button
                  type="button"
                  aria-label="Close tab"
                  className="grid size-6 shrink-0 place-items-center rounded-lg opacity-0 group-hover:opacity-100 hover:bg-press focus:opacity-100"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => ui.send('ui:close-tab', tab.id)}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          );
        })}
        {dropIndex === list.length && dragId !== null && (
          <span className="mx-2 block h-0.5 rounded bg-[var(--space)]" />
        )}
      </div>

      {!isPrivate && <SpaceSwitcher spaces={spaces} current={spaceId} collapsed={collapsed} />}
      {account && <AccountButton account={account} monitor={monitor} collapsed={collapsed} />}
    </aside>
  );
}
