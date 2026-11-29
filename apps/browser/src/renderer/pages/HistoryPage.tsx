import { Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HistoryEntry } from '../../shared/types';
import { hostOf } from '../../shared/url';
import { page } from '../common/api';
import { Button, Card, Empty, Favicon, PageShell } from './kit';
import { usePageData } from './data';

function dayLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function HistoryPage() {
  const [query, setQuery] = useState('');
  const [entries] = usePageData<HistoryEntry[]>('history.search', 'history', query);

  const groups = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>();
    for (const e of entries ?? []) {
      const key = dayLabel(e.lastVisit);
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return [...map.entries()];
  }, [entries]);

  return (
    <PageShell
      title="History"
      italic="where you’ve been."
      actions={
        <Button
          variant="danger"
          onClick={() => {
            if (confirm('Clear all browsing history?')) void page.call('history.clear');
          }}
        >
          <Trash2 className="size-4" /> Clear history
        </Button>
      }
    >
      <label className="mb-6 flex h-11 items-center gap-3 rounded-full border border-line bg-surface px-4 focus-within:shadow-[0_0_0_3px_var(--ring)]">
        <Search className="size-4 text-muted" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search history"
          aria-label="Search history"
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
        />
      </label>

      {entries && entries.length === 0 && (
        <Empty>
          {query ? 'No pages match your search.' : 'Pages you visit will show up here.'}
        </Empty>
      )}

      <div className="space-y-6">
        {groups.map(([day, list]) => (
          <Card key={day} className="p-3">
            <h2 className="px-3 pt-1 pb-2 text-[13px] font-semibold text-muted">{day}</h2>
            <ul>
              {list.map((e) => (
                <li
                  key={e.url}
                  className="group flex items-center gap-3 rounded-2xl px-3 py-2 hover:bg-hover"
                >
                  <span className="w-16 shrink-0 text-[12px] text-faint tabular-nums">
                    {new Date(e.lastVisit).toLocaleTimeString(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                    })}
                  </span>
                  <Favicon url={e.url} />
                  <a href={e.url} className="min-w-0 flex-1 truncate text-[13.5px]" title={e.url}>
                    {e.title || e.url}
                    <span className="ml-2 text-muted">{hostOf(e.url)}</span>
                  </a>
                  <button
                    type="button"
                    aria-label="Remove from history"
                    title="Remove from history"
                    className="grid size-7 place-items-center rounded-full text-muted opacity-0 group-hover:opacity-100 hover:bg-press"
                    onClick={() => page.call('history.delete', [e.url])}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </PageShell>
  );
}
