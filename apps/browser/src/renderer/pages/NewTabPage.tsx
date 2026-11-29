import { Columns2, Command, Layers, MousePointerClick, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { TopSite } from '../../shared/types';
import { hostOf } from '../../shared/url';
import { page } from '../common/api';
import { usePageData } from './data';
import { Favicon } from './kit';

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function greeting(h: number): string {
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

const TIPS = [
  { Icon: Command, keys: 'Ctrl K', text: 'Command palette' },
  { Icon: Columns2, keys: 'Ctrl Shift S', text: 'Split view' },
  { Icon: MousePointerClick, keys: 'Shift + click', text: 'Peek at a link' },
  { Icon: Layers, keys: 'Alt 1–9', text: 'Switch spaces' },
];

export function NewTabPage() {
  const [query, setQuery] = useState('');
  const [sites] = usePageData<TopSite[]>('topSites', 'history');
  const now = useNow();
  const time = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="aurora relative flex min-h-screen flex-col items-center overflow-hidden px-6">
      {/* Faint grid that fades out toward the edges. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
        style={{
          backgroundImage:
            'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
      />

      <div className="relative flex w-full max-w-2xl flex-1 flex-col items-center justify-center pb-[10vh]">
        <p className="font-display text-[12px] font-medium tracking-[0.3em] text-muted uppercase">
          {greeting(now.getHours())} · {date}
        </p>
        <h1 className="text-gradient mt-3 font-display text-[88px] leading-none font-semibold tracking-tighter tabular-nums">
          {time}
        </h1>

        <form
          className="mt-10 w-full"
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) void page.call('navigate', query);
          }}
        >
          <label className="glass group flex h-14 w-full items-center gap-3 rounded-2xl px-5 transition-shadow focus-within:shadow-[0_0_0_1px_var(--space),0_0_40px_-8px_var(--space)]">
            <Search className="size-5 shrink-0 text-[var(--space)]" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search the web or type a URL"
              placeholder="Search the web or type a URL"
              className="min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
            />
            <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 font-display text-[10.5px] text-faint sm:block">
              Enter
            </kbd>
          </label>
        </form>

        {sites && sites.length > 0 && (
          <ul
            className="mt-10 grid w-full grid-cols-4 gap-3 sm:grid-cols-8"
            aria-label="Most visited"
          >
            {sites.map((site) => (
              <li key={site.url}>
                <a
                  href={site.url}
                  title={site.title}
                  className="group flex flex-col items-center gap-2 rounded-2xl p-2"
                >
                  <span className="glass grid size-14 place-items-center rounded-2xl transition group-hover:-translate-y-0.5 group-hover:border-[color-mix(in_srgb,var(--space)_50%,transparent)] group-hover:shadow-[0_10px_30px_-10px_var(--space)]">
                    <Favicon url={site.url} className="size-6" />
                  </span>
                  <span className="w-full truncate text-center text-[11.5px] text-muted group-hover:text-fg">
                    {hostOf(site.url)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}

        <ul className="mt-12 flex flex-wrap justify-center gap-2" aria-label="Tips">
          {TIPS.map(({ Icon, keys, text }) => (
            <li
              key={text}
              className="glass flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] text-muted"
            >
              <Icon className="size-3.5 text-[var(--space)]" aria-hidden />
              <span>{text}</span>
              <kbd className="font-display text-[10.5px] text-faint">{keys}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
