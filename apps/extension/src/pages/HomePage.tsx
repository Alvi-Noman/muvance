import clsx from 'clsx';
import {
  AppWindow,
  Globe,
  LayoutDashboard,
  Mail,
  MessagesSquare,
  Plus,
  Search,
  ShieldCheck,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LauncherIcon } from '@muvance/shared';
import type { LauncherState, Shortcut } from '../lib/types';
import { hostOf, typedUrl } from '../lib/url';
import { api, loadLauncher, loadStatus, useLive } from './api';

const ICONS: Record<LauncherIcon, LucideIcon> = {
  crm: LayoutDashboard,
  mail: Mail,
  chat: MessagesSquare,
  meet: Video,
  account: ShieldCheck,
  website: Globe,
  app: AppWindow,
};

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function greeting(h: number): string {
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** A Muvance tool: big tile, glowing icon, opens the app (already signed in). */
function ToolTile({ app }: { app: LauncherState['apps'][number] }) {
  const Icon = ICONS[app.icon] ?? AppWindow;
  return (
    <a
      href={app.url}
      className="group relative flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-line bg-[linear-gradient(160deg,rgb(19_56_80/0.45),rgb(7_19_30/0.8))] px-3 pt-6 pb-5 text-center transition duration-200 hover:-translate-y-1 hover:border-[rgb(92_225_255/0.55)] hover:shadow-[0_18px_40px_-18px_rgb(92_225_255/0.55)] focus-visible:-translate-y-1"
    >
      {/* Light sweep along the top edge on hover. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-[linear-gradient(90deg,transparent,var(--hud),transparent)] opacity-0 transition-opacity group-hover:opacity-100"
      />
      <span className="grid size-14 place-items-center rounded-full border border-[rgb(92_225_255/0.35)] bg-[rgb(92_225_255/0.08)] text-hud shadow-[0_0_24px_-6px_rgb(92_225_255/0.7)] transition group-hover:scale-105 group-hover:shadow-[0_0_30px_-4px_rgb(92_225_255/0.9)]">
        <Icon className="size-6" strokeWidth={1.75} />
      </span>
      <span>
        <span className="block text-[15px] font-semibold tracking-wide">{app.name}</span>
        <span className="mt-0.5 block text-[12px] text-muted">{app.description}</span>
      </span>
    </a>
  );
}

function SiteIcon({ url }: { url: string }) {
  const [failed, setFailed] = useState(false);
  let origin = '';
  try {
    origin = new URL(url).origin;
  } catch {
    // Keep the letter.
  }
  if (!origin || failed) {
    return (
      <span className="font-display text-[15px] font-semibold text-hud">
        {(hostOf(url)[0] ?? '?').toUpperCase()}
      </span>
    );
  }
  return (
    <img src={`${origin}/favicon.ico`} alt="" className="size-6" onError={() => setFailed(true)} />
  );
}

/** One of the person's own shortcuts. */
function ShortcutTile({ shortcut }: { shortcut: Shortcut }) {
  return (
    <div className="group relative">
      <a
        href={shortcut.url}
        title={shortcut.url}
        className="flex flex-col items-center gap-2.5 rounded-2xl border border-transparent px-2 py-4 transition hover:border-line hover:bg-[rgb(92_225_255/0.04)]"
      >
        <span className="grid size-12 place-items-center rounded-xl border border-line bg-[rgb(7_19_30/0.8)] transition group-hover:border-[rgb(92_225_255/0.45)]">
          <SiteIcon url={shortcut.url} />
        </span>
        <span className="w-full truncate text-center text-[12.5px] text-muted group-hover:text-fg">
          {shortcut.name}
        </span>
      </a>
      <button
        type="button"
        aria-label={`Remove ${shortcut.name}`}
        title="Remove"
        onClick={() => void api.removeShortcut(shortcut.id)}
        className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full border border-line bg-[var(--void)] text-muted opacity-0 transition group-hover:opacity-100 hover:text-danger focus:opacity-100"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/** The Add tile; turns into a small form. */
function AddShortcut() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const urlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) urlRef.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group flex flex-col items-center gap-2.5 rounded-2xl px-2 py-4"
      >
        <span className="grid size-12 place-items-center rounded-xl border border-dashed border-[rgb(92_225_255/0.35)] text-hud transition group-hover:border-[rgb(92_225_255/0.8)] group-hover:bg-[rgb(92_225_255/0.08)] group-hover:shadow-[0_0_20px_-6px_var(--hud)]">
          <Plus className="size-5" />
        </span>
        <span className="text-[12.5px] text-muted group-hover:text-fg">Add shortcut</span>
      </button>
    );
  }

  const field =
    'h-10 w-full rounded-lg border border-line bg-[rgb(7_19_30/0.85)] px-3 text-[13.5px] outline-none placeholder:text-faint focus:border-[rgb(92_225_255/0.7)] focus:shadow-[0_0_0_1px_rgb(92_225_255/0.4)]';
  return (
    <form
      className="hud-panel col-span-full rounded-2xl p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const result = await api.addShortcut(name, url);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setName('');
        setUrl('');
        setError(null);
        setOpen(false);
      }}
    >
      <p className="hud-label mb-3 text-[10px] text-hud">New shortcut</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={urlRef}
          id="shortcut-url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Address, e.g. business.facebook.com"
          aria-label="Address"
          className={field}
        />
        <input
          id="shortcut-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (optional)"
          aria-label="Name"
          className={clsx(field, 'sm:w-48')}
        />
      </div>
      {error && <p className="mt-2 text-[12.5px] text-danger">{error}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
          className="h-9 rounded-lg px-4 text-[13px] text-muted hover:bg-hover hover:text-fg"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!url.trim()}
          className="hud-button h-9 rounded-lg px-5 text-[13px] font-semibold disabled:opacity-50"
        >
          Add
        </button>
      </div>
    </form>
  );
}

/** Searches with the search engine chosen in Chrome, or opens an address. */
function go(text: string) {
  const url = typedUrl(text);
  if (url) window.location.assign(url);
  else void chrome.search.query({ text, disposition: 'CURRENT_TAB' });
}

export function HomePage() {
  const [query, setQuery] = useState('');
  const [status] = useLive(loadStatus);
  const [launcher] = useLive(loadLauncher);
  const now = useNow();
  const time = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const locked = status?.unlocked === false;
  useEffect(() => {
    if (locked) window.location.replace(chrome.runtime.getURL('signin.html'));
  }, [locked]);
  if (!status || locked) return <div className="aurora min-h-screen" />;

  return (
    <div className="aurora min-h-screen px-6">
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center pt-[11vh] pb-20">
        <p className="hud-label text-[11px] text-muted">
          {greeting(now.getHours())} · {date}
        </p>
        <h1 className="text-gradient mt-4 hud-title text-[64px] leading-none tabular-nums">
          {time}
        </h1>

        <form
          className="mt-9 w-full max-w-2xl"
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) go(query.trim());
          }}
        >
          <label className="flex w-full items-center gap-3 rounded-xl border border-line bg-[rgb(7_19_30/0.85)] px-5 transition focus-within:border-[rgb(92_225_255/0.7)] focus-within:shadow-[0_0_0_1px_rgb(92_225_255/0.35),0_0_36px_-10px_var(--hud)]">
            <Search className="size-5 shrink-0 text-hud" aria-hidden />
            <input
              id="home-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search the web or type a URL"
              placeholder="Search the web or type a URL"
              className="h-12 min-w-0 flex-1 bg-transparent text-[15.5px] outline-none placeholder:text-faint"
            />
          </label>
        </form>

        <section className="mt-14 w-full" aria-labelledby="tools-title">
          <div className="mb-4 flex items-center gap-3">
            <h2 id="tools-title" className="hud-label text-[10.5px] text-hud">
              Muvance tools
            </h2>
            <span className="hud-rule flex-1" />
          </div>
          {launcher && launcher.apps.length > 0 ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(7.25rem,1fr))] gap-3">
              {launcher.apps.map((app) => (
                <ToolTile key={app.id} app={app} />
              ))}
            </div>
          ) : (
            launcher && (
              <p className="rounded-xl border border-dashed border-line px-5 py-6 text-center text-[13.5px] text-muted">
                Your Muvance tools appear here once Chrome reaches the Muvance server.
              </p>
            )
          )}
        </section>

        <section className="mt-10 w-full" aria-labelledby="shortcuts-title">
          <div className="mb-3 flex items-center gap-3">
            <h2 id="shortcuts-title" className="hud-label text-[10.5px] text-muted">
              Your shortcuts
            </h2>
            <span className="h-px flex-1 bg-line" />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-8">
            {launcher?.custom.map((s) => (
              <ShortcutTile key={s.id} shortcut={s} />
            ))}
            <AddShortcut />
          </div>
        </section>
      </div>
    </div>
  );
}
