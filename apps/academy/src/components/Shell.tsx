import { useEffect, useState } from 'react';
import { GraduationCap, LogOut, Monitor, Moon, Search, Sun, UserRound } from 'lucide-react';
import { NavLink, Outlet, ScrollRestoration } from 'react-router';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { accountsUrl, useIsManager, useMe } from '@/lib/queries';
import { setTheme, useTheme, type Theme } from '@/lib/theme';
import { Avatar, LogoMark, Menu, MenuItem } from '@/ui';
import { SearchDialog } from './SearchDialog';

const themes: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Auto', icon: Monitor },
];

function ThemePicker() {
  const theme = useTheme();
  return (
    <div
      className="m-1 grid grid-cols-3 gap-1 rounded-xl bg-sunken p-1"
      role="group"
      aria-label="Theme"
    >
      {themes.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={theme === t.id}
          onClick={() => setTheme(t.id)}
          className={cn(
            'flex flex-col items-center gap-1 rounded-lg py-1.5 text-[11px] font-medium text-muted transition',
            theme === t.id && 'bg-surface text-ink shadow-sm',
          )}
        >
          <t.icon className="size-4" />
          {t.label}
        </button>
      ))}
    </div>
  );
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

export function Shell() {
  const me = useMe().data!;
  const manager = useIsManager();
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const signOut = async () => {
    await api.post('/auth/logout').catch(() => {});
    window.location.href = accountsUrl('/', `${window.location.origin}/`);
  };

  const tabs = [
    { to: '/', label: 'Library' },
    ...(manager
      ? [
          { to: '/studio', label: 'Studio' },
          { to: '/team', label: 'Team' },
        ]
      : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1480px] items-center gap-1 px-3 sm:gap-2 sm:px-6">
          <NavLink
            to="/"
            className="flex items-center gap-2 rounded-lg"
            aria-label="Muvance Academy"
          >
            <span className="inline-flex size-8 items-center justify-center rounded-[10px] bg-ink text-canvas">
              <LogoMark className="w-[18px]" />
            </span>
            <span className="hidden font-display text-[17px] font-semibold tracking-[-0.03em] sm:inline">
              Academy
            </span>
          </NavLink>
          <nav className="ml-1 flex sm:ml-5 sm:gap-1">
            {tabs.length > 1 &&
              tabs.map((t) => (
                <NavLink
                  key={t.to}
                  to={t.to}
                  end={t.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted transition hover:text-ink sm:px-3',
                      isActive && 'bg-sunken text-ink',
                    )
                  }
                >
                  {t.label}
                </NavLink>
              ))}
          </nav>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setSearching(true)}
            className="flex h-9 items-center gap-2 rounded-xl text-sm text-muted transition hover:text-ink max-sm:size-9 max-sm:justify-center sm:w-52 sm:bg-surface sm:px-3 sm:ring-1 sm:ring-line"
            aria-label="Search courses and lessons"
          >
            <Search className="size-4 shrink-0 max-sm:size-[18px]" />
            <span className="hidden flex-1 text-left sm:inline">Search</span>
            <kbd className="hidden font-sans text-[11px] sm:inline">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
          <Menu
            button={(_open, toggle) => (
              <button
                type="button"
                onClick={toggle}
                aria-label="Your account"
                className="ml-1 rounded-full"
              >
                <Avatar name={me.name} url={me.avatarUrl ?? null} />
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="px-2.5 pt-1.5 pb-2">
                  <div className="truncate text-sm font-medium">{me.name}</div>
                  <div className="truncate text-xs text-muted">{me.email}</div>
                </div>
                <ThemePicker />
                <MenuItem
                  icon={<UserRound />}
                  onClick={() => {
                    close();
                    window.location.href = accountsUrl('/');
                  }}
                >
                  Your Muvance account
                </MenuItem>
                <MenuItem icon={<LogOut />} onClick={() => void signOut()}>
                  Sign out
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </header>
      <Outlet />
      <ScrollRestoration />
      {searching && <SearchDialog onClose={() => setSearching(false)} />}
    </div>
  );
}

export function NotFound({ what = 'page' }: { what?: string }) {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center p-8 text-center">
      <GraduationCap className="size-10 text-muted" />
      <h1 className="mt-4 font-display text-xl font-semibold tracking-tight">
        This {what} isn’t here
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        It may have been moved, hidden or deleted. Everything you can open is in the library.
      </p>
      <NavLink
        to="/"
        className="mt-5 text-sm font-medium text-accent-ink underline underline-offset-4"
      >
        Go to the library
      </NavLink>
    </main>
  );
}
