import { BellOff, BellRing, Check, Clock, X } from 'lucide-react';
import { dismissAlert, dismissAll, silence, useActiveAlerts } from '@/lib/alerts';
import { addDays, formatDue } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { actions, useStore } from '@/lib/store';
import { setUi, toast } from '@/lib/ui-state';
import { colorStyles, Menu, MenuItem } from '@/ui';
import { completeWithUndo } from './TaskRow';

/** Snoozes a task: it alerts again at the new time. */
export function snooze(id: string, minutes: number | 'tomorrow') {
  let at: Date;
  if (minutes === 'tomorrow') {
    const t = addDays(new Date(), 1);
    at = new Date(t.getFullYear(), t.getMonth(), t.getDate(), 10, 0);
  } else {
    at = new Date(Date.now() + minutes * 60_000);
    at.setSeconds(0, 0);
  }
  void actions.updateItem(id, { dueAt: at.toISOString(), allDay: false });
  dismissAlert(id);
  toast(`Snoozed until ${formatDue(at.toISOString(), false)}`);
}

/** Reminders whose time came, until you act on them. */
export function AlertStack() {
  const { ids, ringingId } = useActiveAlerts();
  const items = useStore((s) => s.items);
  const boards = useStore((s) => s.boards);
  const shown = ids
    .map((id) => items[id])
    .filter(Boolean)
    .slice(0, 3);
  if (!shown.length) return null;
  const more = ids.length - shown.length;

  return (
    <div className="pointer-events-none fixed inset-x-3 top-3 z-50 flex flex-col items-end gap-2 md:inset-x-auto md:right-5 md:top-5 md:w-[380px]">
      {shown.map((item) => {
        const board = boards[item!.boardId];
        const style = board ? colorStyles[board.color] : colorStyles.slate;
        const ringing = ringingId === item!.id;
        return (
          <div
            key={item!.id}
            role="alert"
            className={cn(
              'animate-alert-in pointer-events-auto w-full rounded-2xl bg-white p-3.5 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.35)] ring-1 ring-line',
              ringing && 'ring-2 ring-accent',
            )}
          >
            <div className="flex items-start gap-3">
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white',
                  ringing ? 'animate-ring-fast' : 'animate-ring',
                )}
              >
                <BellRing className="size-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                {ringing && (
                  <p className="mb-0.5 text-[11px] font-semibold tracking-wide text-accent uppercase">
                    Ringing
                  </p>
                )}
                <p className="text-[14.5px] leading-snug font-semibold">{item!.title}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
                  {board && (
                    <>
                      <span className={cn('size-2 rounded-full', style.dot)} />
                      {board.name} ·{' '}
                    </>
                  )}
                  {item!.dueAt && formatDue(item!.dueAt, item!.allDay)}
                </p>
              </div>
              <button
                onClick={() => dismissAlert(item!.id)}
                className="-mt-1 -mr-1 rounded-full p-1 text-muted hover:bg-canvas hover:text-ink"
                aria-label="Dismiss"
              >
                <X className="size-4" />
              </button>
            </div>
            {ringing && (
              <button
                onClick={silence}
                className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-accent-soft text-[13px] font-semibold text-accent hover:bg-[#e2e8ff]"
              >
                <BellOff className="size-4" /> Stop ringing
              </button>
            )}
            <div className="mt-2 flex gap-1.5">
              <button
                onClick={() => {
                  dismissAlert(item!.id);
                  void completeWithUndo(item!);
                }}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink text-[13px] font-medium text-white hover:bg-black"
              >
                <Check className="size-4" /> Done
              </button>
              <Menu
                align="right"
                className="flex-1"
                button={(_, toggle) => (
                  <button
                    onClick={toggle}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-canvas text-[13px] font-medium hover:bg-line"
                  >
                    <Clock className="size-4" /> Snooze
                  </button>
                )}
              >
                {(close) => (
                  <>
                    {([10, 30, 60, 180] as const).map((m) => (
                      <MenuItem key={m} onClick={() => (close(), snooze(item!.id, m))}>
                        {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}
                      </MenuItem>
                    ))}
                    <MenuItem onClick={() => (close(), snooze(item!.id, 'tomorrow'))}>
                      Tomorrow 10 AM
                    </MenuItem>
                  </>
                )}
              </Menu>
              <button
                onClick={() => {
                  dismissAlert(item!.id);
                  setUi({ taskId: item!.id });
                }}
                className="inline-flex h-9 items-center justify-center rounded-xl px-3 text-[13px] font-medium text-muted hover:bg-canvas hover:text-ink"
              >
                Open
              </button>
            </div>
          </div>
        );
      })}
      {(more > 0 || shown.length > 1) && (
        <button
          onClick={dismissAll}
          className="pointer-events-auto rounded-full bg-ink/85 px-3 py-1 text-[12px] font-medium text-white backdrop-blur"
        >
          {more > 0 ? `${more} more · ` : ''}Dismiss all
        </button>
      )}
    </div>
  );
}
