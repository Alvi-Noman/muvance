import { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Users,
  UserRound,
  X,
} from 'lucide-react';
import { isOverdue, sameDay } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { alertsState, turnOnAlerts, type AlertsState } from '@/lib/push';
import { ALL, useStore, viewPerson } from '@/lib/store';
import { accountsUrl, syncNow } from '@/lib/sync';
import { setUi, toast, useUi, type View } from '@/lib/ui-state';
import { Avatar, LogoMark, Menu, MenuItem, Spinner } from '@/ui';

/** On an Android phone, outside the Android app: offer the app (it rings tasks like an alarm). */
const offerAndroidApp =
  /Android/i.test(navigator.userAgent) &&
  !document.referrer.startsWith('android-app://com.muvance.todo') &&
  sessionStorage.getItem('muvance-todo-in-app') !== '1';
if (document.referrer.startsWith('android-app://com.muvance.todo'))
  sessionStorage.setItem('muvance-todo-in-app', '1');

/** The browser's "install this app" prompt, kept for the menu. */
type InstallPrompt = Event & { prompt: () => Promise<void> };
let installPrompt: InstallPrompt | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
});

function useDueCount() {
  return useStore((s) => {
    const now = new Date();
    let n = 0;
    for (const i of Object.values(s.items)) {
      const b = s.boards[i.boardId];
      if (!b || b.deleted || i.done || i.deleted || !i.dueAt) continue;
      if (s.viewingId !== ALL && b.ownerId !== s.viewingId) continue;
      if (isOverdue(i.dueAt, i.allDay, now) || sameDay(new Date(i.dueAt), now)) n++;
    }
    return n;
  });
}

function SyncPill() {
  const status = useStore((s) => s.status);
  const waiting = useStore((s) => s.dirty.size);
  if (status === 'offline') {
    return (
      <span
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-amber-50 px-2.5 text-[12px] font-medium text-amber-700"
        title="Your changes are kept on this device and sent when you're back online."
      >
        <CloudOff className="size-3.5" />
        Offline{waiting ? ` · ${waiting} saved here` : ''}
      </span>
    );
  }
  if (status === 'syncing' || waiting) {
    return (
      <span className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] text-muted">
        <Spinner className="size-3" /> Saving
      </span>
    );
  }
  if (status === 'error') {
    return (
      <button
        onClick={() => void syncNow()}
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-red-50 px-2.5 text-[12px] font-medium text-red-600"
      >
        <RefreshCw className="size-3.5" /> Retry
      </button>
    );
  }
  return (
    <span
      className="hidden h-8 items-center gap-1 rounded-full px-2 text-[12px] text-muted sm:inline-flex"
      title="Saved"
    >
      <Check className="size-3.5" /> Saved
    </span>
  );
}

export function useAlertsState() {
  const [state, setState] = useState<AlertsState | null>(null);
  useEffect(() => {
    void alertsState().then(setState);
  }, []);
  const turnOn = async () => {
    try {
      const next = await turnOnAlerts();
      setState(next);
      if (next === 'on') toast('Alerts are on for this device');
      if (next === 'blocked')
        toast('Alerts are blocked. Allow notifications for this site in your browser settings.');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not turn on alerts');
    }
  };
  return { state, turnOn };
}

const tabs: { id: View; label: string }[] = [
  { id: 'clients', label: 'Clients' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'activity', label: 'Activity' },
];

export function Header() {
  const view = useUi((s) => s.view);
  const search = useUi((s) => s.search);
  const me = useStore((s) => s.me);
  const people = useStore((s) => s.people);
  const canSeeTeam = useStore((s) => s.canSeeTeam);
  const viewingId = useStore((s) => s.viewingId);
  const due = useDueCount();
  const [searching, setSearching] = useState(false);
  const alerts = useAlertsState();
  const viewing = people.find((p) => p.id === viewingId);
  const everyone = viewingId === ALL;
  // BDEs (or a manager looking at one) see their list, not client boards.
  const firstTab = useStore((s) => {
    if (s.viewingId === ALL) return 'Clients';
    const role =
      s.viewingId === s.me?.id ? s.jobRole : s.people.find((p) => p.id === s.viewingId)?.jobRole;
    return role === 'bde' ? 'Tasks' : 'Clients';
  });
  const tabsNow = tabs.map((t) => (t.id === 'clients' ? { ...t, label: firstTab } : t));

  const signOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    window.location.href = accountsUrl();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-canvas/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1800px] items-center gap-2 px-3 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-8 items-center justify-center rounded-[10px] bg-ink text-white">
            <LogoMark className="w-[18px]" />
          </span>
          <span className="font-logo text-[17px] font-semibold tracking-[-0.03em]">To-do</span>
        </div>

        <nav className="ml-4 hidden rounded-xl bg-black/[0.04] p-1 md:flex">
          {tabsNow.map((t) => (
            <TabButton
              key={t.id}
              tab={t}
              active={view === t.id}
              badge={t.id === 'today' ? due : 0}
            />
          ))}
        </nav>

        <div className="flex-1" />

        <div
          className={cn(
            'items-center gap-2 rounded-xl bg-white px-3 ring-1 ring-line transition focus-within:ring-ink/30',
            searching
              ? 'absolute inset-x-3 flex h-10 md:static md:w-64'
              : 'hidden h-9 md:flex md:w-56 lg:w-64',
          )}
        >
          <Search className="size-4 shrink-0 text-muted" />
          <input
            value={search}
            autoFocus={searching}
            onChange={(e) => setUi({ search: e.target.value })}
            onKeyDown={(e) => e.key === 'Escape' && (setUi({ search: '' }), setSearching(false))}
            placeholder="Search tasks and clients"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-stone-400"
          />
          {(search || searching) && (
            <button
              onClick={() => (setUi({ search: '' }), setSearching(false))}
              className="text-muted hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <button
          onClick={() => setSearching(true)}
          className="rounded-xl p-2 text-muted hover:bg-white hover:text-ink md:hidden"
          aria-label="Search"
        >
          <Search className="size-5" />
        </button>

        <SyncPill />

        {alerts.state && alerts.state !== 'on' && alerts.state !== 'unsupported' && (
          <button
            onClick={() => void alerts.turnOn()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3 text-[13px] font-medium text-white shadow-sm hover:bg-[#2449d8]"
            title="Get an alert when a task's time comes, even with the app closed"
          >
            {alerts.state === 'blocked' ? (
              <BellOff className="size-4" />
            ) : (
              <Bell className="size-4" />
            )}
            <span className="hidden sm:inline">Turn on alerts</span>
          </button>
        )}

        {canSeeTeam && people.length > 1 && (
          <Menu
            button={(_, toggle) => (
              <button
                onClick={toggle}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white pr-2 pl-1 text-[13px] font-medium ring-1 ring-line hover:bg-canvas"
              >
                {everyone ? (
                  <span className="flex size-7 items-center justify-center rounded-full bg-canvas">
                    <Users className="size-4" />
                  </span>
                ) : (
                  viewing && (
                    <Avatar
                      name={viewing.name}
                      url={viewing.avatarUrl}
                      className="size-7 text-[10px]"
                    />
                  )
                )}
                <span className="hidden max-w-[120px] truncate lg:inline">
                  {everyone
                    ? 'Everyone'
                    : viewing?.id === me?.id
                      ? 'Me'
                      : viewing?.name.split(' ')[0]}
                </span>
                <ChevronDown className="size-3.5 text-muted" />
              </button>
            )}
          >
            {(close) => (
              <div className="max-h-[60vh] overflow-y-auto">
                <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
                  Whose to-dos
                </p>
                <MenuItem
                  icon={
                    <span className="flex size-6 items-center justify-center rounded-full bg-canvas">
                      <Users className="size-3.5" />
                    </span>
                  }
                  onClick={() => {
                    close();
                    void viewPerson(ALL);
                  }}
                >
                  <span className="flex-1">Everyone's clients</span>
                  {everyone && <Check className="size-4 text-accent" />}
                </MenuItem>
                <div className="my-1 h-px bg-line" />
                {people.map((p) => (
                  <MenuItem
                    key={p.id}
                    icon={<Avatar name={p.name} url={p.avatarUrl} className="size-6 text-[9px]" />}
                    onClick={() => {
                      close();
                      void viewPerson(p.id);
                    }}
                  >
                    <span className="flex-1">
                      {p.id === me?.id ? `${p.name} (you)` : p.name}
                      {p.jobRole && (
                        <span className="block text-[11px] text-muted">
                          {p.jobRole === 'bde' ? 'Business Development' : 'Digital Marketer'}
                        </span>
                      )}
                    </span>
                    {p.id === viewingId && <Check className="size-4 text-accent" />}
                  </MenuItem>
                ))}
              </div>
            )}
          </Menu>
        )}

        {me && (
          <Menu
            button={(_, toggle) => (
              <button
                onClick={toggle}
                className="rounded-full ring-offset-2 hover:ring-2 hover:ring-line"
                aria-label="Account"
              >
                <Avatar name={me.name} url={me.avatarUrl} />
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="px-2.5 pt-1.5 pb-2">
                  <p className="text-sm font-semibold">{me.name}</p>
                  <p className="text-[12px] text-muted">Muvance account</p>
                </div>
                <div className="mb-1 h-px bg-line" />
                {offerAndroidApp && (
                  <MenuItem
                    icon={<Smartphone />}
                    onClick={() => {
                      close();
                      window.location.href = '/downloads/muvance-todo.apk';
                    }}
                  >
                    <span>
                      Get the Android app
                      <span className="block text-[11px] text-muted">
                        Ringing tasks ring even when it's closed
                      </span>
                    </span>
                  </MenuItem>
                )}
                {installPrompt && (
                  <MenuItem
                    icon={<Download />}
                    onClick={() => {
                      close();
                      void installPrompt?.prompt();
                      installPrompt = null;
                    }}
                  >
                    Install the app
                  </MenuItem>
                )}
                {alerts.state === 'on' && (
                  <MenuItem icon={<Bell />} onClick={close} disabled>
                    Alerts are on here
                  </MenuItem>
                )}
                <MenuItem
                  icon={<Settings />}
                  onClick={() => {
                    close();
                    setUi({ settingsOpen: true });
                  }}
                >
                  Settings
                </MenuItem>
                <MenuItem
                  icon={<UserRound />}
                  onClick={() => (window.location.href = accountsUrl())}
                >
                  Your account
                </MenuItem>
                <MenuItem icon={<LogOut />} onClick={() => void signOut()}>
                  Sign out
                </MenuItem>
              </>
            )}
          </Menu>
        )}
      </div>

      <nav className="flex gap-1 px-3 pb-2 md:hidden">
        {tabsNow.map((t) => (
          <TabButton
            key={t.id}
            tab={t}
            active={view === t.id}
            badge={t.id === 'today' ? due : 0}
            wide
          />
        ))}
      </nav>
    </header>
  );
}

function TabButton({
  tab,
  active,
  badge,
  wide,
}: {
  tab: { id: View; label: string };
  active: boolean;
  badge: number;
  wide?: boolean;
}) {
  return (
    <button
      onClick={() => setUi({ view: tab.id })}
      className={cn(
        'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition',
        wide && 'flex-1 bg-black/[0.04]',
        active ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink',
      )}
    >
      {tab.label}
      {badge > 0 && (
        <span className="min-w-[18px] rounded-full bg-accent px-1 text-[10.5px] leading-[18px] font-semibold text-white tabular-nums">
          {badge}
        </span>
      )}
    </button>
  );
}
