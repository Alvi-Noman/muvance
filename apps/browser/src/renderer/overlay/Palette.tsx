import clsx from 'clsx';
import {
  AppWindow,
  ArrowRight,
  Clock,
  Command,
  Globe,
  Layers,
  Search,
  Star,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PaletteItem } from '../../shared/types';
import { ui, useUiEvent } from '../common/api';

const ICONS: Record<PaletteItem['kind'], LucideIcon> = {
  tab: AppWindow,
  command: Command,
  space: Layers,
  bookmark: Star,
  history: Clock,
  search: Search,
};

const GROUP: Record<PaletteItem['kind'], string> = {
  tab: 'Tabs',
  command: 'Actions',
  space: 'Spaces',
  bookmark: 'Favorites',
  history: 'History',
  search: 'Web',
};

function ItemIcon({ item, active }: { item: PaletteItem; active: boolean }) {
  const [broken, setBroken] = useState(false);
  if (item.icon && !broken && item.icon !== 'data:,') {
    return (
      <img src={item.icon} alt="" className="size-4 shrink-0" onError={() => setBroken(true)} />
    );
  }
  const Icon = item.kind === 'tab' ? Globe : ICONS[item.kind];
  return (
    <Icon className={clsx('size-4 shrink-0', active ? 'text-[var(--space)]' : 'text-muted')} />
  );
}

/** Ctrl+K: search tabs, favorites, history and every browser action in one place. */
export function Palette() {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<PaletteItem[]>([]);
  const [selected, setSelected] = useState(0);
  const [openCount, setOpenCount] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useUiEvent('overlay:palette-open', () => {
    setQuery('');
    setSelected(0);
    setOpenCount((n) => n + 1);
    requestAnimationFrame(() => inputRef.current?.focus());
  });

  useEffect(() => {
    let cancelled = false;
    ui.invoke<PaletteItem[]>('palette:query', query)
      .then((next) => {
        if (cancelled) return;
        setItems(next);
        setSelected(0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [query, openCount]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${selected}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const run = (item: PaletteItem | undefined, newTab = false) => {
    if (item) ui.send('palette:run', item.id, newTab);
  };

  return (
    <div
      className="fixed inset-0 bg-black/35"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) ui.send('palette:close');
      }}
    >
      <div
        role="dialog"
        aria-label="Command palette"
        className="glow mx-auto mt-[12vh] w-[min(660px,calc(100vw-48px))] overflow-hidden rounded-2xl border border-line bg-[var(--chrome-solid)] shadow-pop"
      >
        <label className="flex h-14 items-center gap-3 border-b border-line px-5">
          <Search className="size-5 shrink-0 text-[var(--space)]" />
          <input
            ref={inputRef}
            value={query}
            aria-label="Search tabs, actions, favorites and history"
            placeholder="Search tabs, actions, favorites, history…"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelected((s) => Math.min(items.length - 1, s + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelected((s) => Math.max(0, s - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                run(items[selected], e.ctrlKey || e.altKey);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                ui.send('palette:close');
              }
            }}
          />
          <kbd className="rounded-md border border-line px-1.5 py-0.5 font-display text-[10.5px] text-faint">
            Esc
          </kbd>
        </label>

        <ul ref={listRef} role="listbox" className="max-h-[56vh] overflow-y-auto p-2">
          {items.map((item, i) => {
            const on = i === selected;
            const showGroup = i === 0 || items[i - 1]!.kind !== item.kind;
            return (
              <li key={item.id}>
                {showGroup && (
                  <div className="px-3 pt-2 pb-1 font-display text-[10.5px] font-medium tracking-[0.16em] text-faint uppercase">
                    {GROUP[item.kind]}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={on}
                  data-index={i}
                  className={clsx(
                    'relative flex h-10 cursor-default items-center gap-3 rounded-xl px-3 text-[13.5px]',
                    on ? 'bg-surface-2' : 'hover:bg-hover',
                  )}
                  onMouseMove={() => setSelected(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    run(item, e.ctrlKey);
                  }}
                >
                  {on && (
                    <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-[var(--space)] shadow-[0_0_8px_var(--space)]" />
                  )}
                  <ItemIcon item={item} active={on} />
                  <span className="min-w-0 truncate">{item.title}</span>
                  {item.subtitle && (
                    <span className="min-w-0 shrink truncate text-[12.5px] text-faint">
                      {item.subtitle}
                    </span>
                  )}
                  <span className="ml-auto flex shrink-0 items-center gap-2">
                    {item.hint && (
                      <kbd className="font-display text-[11px] text-faint">{item.hint}</kbd>
                    )}
                    {on && <ArrowRight className="size-3.5 text-[var(--space)]" />}
                  </span>
                </div>
              </li>
            );
          })}
          {items.length === 0 && (
            <li className="px-3 py-8 text-center text-[13px] text-muted">Nothing found</li>
          )}
        </ul>

        <div className="flex items-center gap-4 border-t border-line px-5 py-2 font-display text-[11px] text-faint">
          <span>↑↓ to move</span>
          <span>Enter to open</span>
          <span>Ctrl+Enter in a new tab</span>
        </div>
      </div>
    </div>
  );
}
