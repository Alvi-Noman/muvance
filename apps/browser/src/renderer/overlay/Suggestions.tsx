import clsx from 'clsx';
import { Clock, Globe, Search, Star } from 'lucide-react';
import { useState } from 'react';
import type { Suggestion, SuggestionsState } from '../../shared/types';
import { ui, useUiEvent } from '../common/api';

const ICONS = { search: Search, url: Globe, history: Clock, bookmark: Star } as const;

function label(item: Suggestion) {
  if (item.kind === 'search') return { main: item.text, sub: 'Search' };
  return { main: item.title && item.title !== item.url ? item.title : item.text, sub: item.text };
}

/** Address-bar suggestions, drawn in a transparent view that floats above the page. */
export function Suggestions() {
  const [state, setState] = useState<SuggestionsState>({ items: [], selected: 0 });
  useUiEvent<[SuggestionsState]>('overlay:suggestions', setState);

  return (
    <div className="absolute inset-x-[14px] top-[10px] overflow-hidden rounded-2xl border border-line bg-[var(--chrome-solid)] p-1.5 shadow-pop">
      <ul role="listbox" aria-label="Suggestions">
        {state.items.map((item, i) => {
          const Icon = ICONS[item.kind];
          const { main, sub } = label(item);
          const on = i === state.selected;
          return (
            <li
              key={`${item.kind}:${item.url}`}
              role="option"
              aria-selected={on}
              className={clsx(
                'relative flex h-10 cursor-default items-center gap-3 rounded-xl px-3 text-[13px]',
                on ? 'bg-surface-2' : 'hover:bg-hover',
              )}
              onMouseDown={(e) => {
                e.preventDefault();
                ui.send('overlay:pick', i);
              }}
            >
              {on && (
                <span className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-[var(--space)] shadow-[0_0_8px_var(--space)]" />
              )}
              <Icon
                className={clsx('size-4 shrink-0', on ? 'text-[var(--space)]' : 'text-muted')}
                aria-hidden
              />
              <span className="min-w-0 truncate text-fg">{main}</span>
              {sub && sub !== main && (
                <span className="min-w-0 shrink truncate text-muted">
                  <span className="mr-2 text-faint">/</span>
                  {sub}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
