import { useEffect, useState } from 'react';
import { WifiOff, X } from 'lucide-react';
import { startAlerts } from '@/lib/alerts';
import { refreshSubscription } from '@/lib/push';
import { ALL, actions, boardsOf, getState, useStore } from '@/lib/store';
import { accountsUrl, start, syncNow } from '@/lib/sync';
import { dismissToast, setUi, useUi } from '@/lib/ui-state';
import { unlockAudio } from '@/lib/sound';
import { ActivityView } from '@/components/ActivityView';
import { AgendaView } from '@/components/AgendaView';
import { AlertStack, snooze } from '@/components/AlertStack';
import { ClientsGrid, TeamClients } from '@/components/ClientsViews';
import { ListView } from '@/components/ListView';
import { RolePicker } from '@/components/RolePicker';
import { SettingsSheet } from '@/components/SettingsSheet';
import { BoardSheet } from '@/components/BoardSheet';
import { Header } from '@/components/Header';
import { TaskSheet } from '@/components/TaskSheet';
import { completeWithUndo } from '@/components/TaskRow';
import { Button, LogoMark, Spinner } from '@/ui';

/** A task opened (or ticked off, or snoozed) from a notification. */
function handleTaskAction(itemId: string, action: string) {
  const item = getState().items[itemId];
  if (!item) return;
  if (action === 'done' && !item.done) void completeWithUndo(item);
  else if (action === 'snooze') snooze(itemId, 10);
  else setUi({ taskId: itemId });
}

function Toasts() {
  const toasts = useUi((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="animate-fade-up pointer-events-auto flex items-center gap-3 rounded-2xl bg-ink py-2.5 pr-2 pl-4 text-sm text-white shadow-xl"
        >
          <span>{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
              className="rounded-lg px-2 py-1 font-semibold text-[#9fb4ff] hover:bg-white/10"
            >
              {t.action.label}
            </button>
          )}
          <button
            onClick={() => dismissToast(t.id)}
            className="rounded-lg p-1 text-white/60 hover:text-white"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

function Splash({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
      <span className="inline-flex size-12 items-center justify-center rounded-2xl bg-ink text-white">
        <LogoMark className="w-7" />
      </span>
      {children ?? <Spinner className="size-5 text-muted" />}
    </div>
  );
}

export function App() {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'signed-out' | 'needs-connection'>(
    'loading',
  );
  const view = useUi((s) => s.view);
  const status = useStore((s) => s.status);
  const jobRole = useStore((s) => s.jobRole);
  const roleKnown = useStore((s) => s.roleKnown);
  const viewingId = useStore((s) => s.viewingId);
  const meId = useStore((s) => s.me?.id);
  // What the viewed person does: their board grid or their simple list.
  const viewingRole = useStore((s) =>
    s.viewingId === s.me?.id ? s.jobRole : s.people.find((p) => p.id === s.viewingId)?.jobRole,
  );

  useEffect(() => {
    void start().then((result) => {
      setPhase(result);
      if (result === 'signed-out') {
        window.location.replace(accountsUrl());
        return;
      }
      if (result !== 'ready') return;
      startAlerts();
      void refreshSubscription();
      // Opened from a notification.
      const params = new URLSearchParams(window.location.search);
      const task = params.get('task');
      if (task) {
        handleTaskAction(task, params.get('action') ?? 'open');
        window.history.replaceState(null, '', '/');
      }
      // A marketer's first time here, with no clients: start with adding one.
      void syncNow().then(() => {
        const s = getState();
        if (
          s.lastSyncedAt &&
          s.jobRole === 'digital_marketer' &&
          s.viewingId === s.me?.id &&
          !boardsOf(s, s.me.id).length
        ) {
          setUi({ boardId: 'new', newBoardOwner: s.me.id });
        }
      });
    });
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; itemId?: string; action?: string } | null;
      if (data?.type === 'todo-action' && data.itemId)
        handleTaskAction(data.itemId, data.action ?? 'open');
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  // Signed out while using it (e.g. signed out in another app).
  useEffect(() => {
    if (status === 'signed-out' && phase === 'ready' && navigator.onLine) {
      window.location.replace(accountsUrl());
    }
  }, [status, phase]);

  if (phase === 'loading' || phase === 'signed-out') return <Splash />;
  if (phase === 'needs-connection') {
    return (
      <Splash>
        <div className="max-w-xs space-y-1.5">
          <WifiOff className="mx-auto size-6 text-muted" />
          <p className="font-medium">Connect to the internet once</p>
          <p className="text-sm text-muted">
            The first time, Muvance To-do needs a connection to sign you in. After that it works
            offline.
          </p>
        </div>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </Splash>
    );
  }

  // Waiting for the first sync to say whether a role was already chosen (on another device).
  if (jobRole === null && !roleKnown && status !== 'offline' && status !== 'error') {
    return <Splash />;
  }
  if (jobRole === null) return <RolePicker />;

  const owner = viewingId ?? meId ?? '';
  const first =
    viewingId === ALL ? (
      <TeamClients />
    ) : viewingRole === 'bde' ? (
      <ListView ownerId={owner} />
    ) : (
      <ClientsGrid ownerId={owner} />
    );

  return (
    <div className="min-h-dvh">
      <Header />
      <main className="mx-auto max-w-[1800px] px-3 pt-3 pb-24 sm:px-5 sm:pt-4">
        {view === 'clients' ? (
          first
        ) : view === 'activity' ? (
          <ActivityView />
        ) : (
          <AgendaView mode={view} />
        )}
      </main>
      <TaskSheet />
      <BoardSheet />
      <SettingsSheet />
      <AlertStack />
      <Toasts />
    </div>
  );
}

// For the console while testing: window.todo.actions
if (import.meta.env.DEV) (window as unknown as { todo: unknown }).todo = { actions, getState };
