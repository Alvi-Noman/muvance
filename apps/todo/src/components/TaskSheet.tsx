import { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, CalendarDays, Check, Flag, Plus, Repeat, Trash2, X } from 'lucide-react';
import { todoRepeatLabels, todoRepeats, type TodoRepeat } from '@muvance/shared';
import {
  formatLongDay,
  formatTime,
  fromInputs,
  quickTimes,
  toDateInput,
  toTimeInput,
} from '@/lib/dates';
import { cn } from '@/lib/cn';
import { actions, boardsOf, isPersonal, newId, useStore, type Item } from '@/lib/store';
import { getSettings, ringsFor, useSettings } from '@/lib/settings';
import { previewRingtone, stopRinging } from '@/lib/sound';
import { setUi, toast, useUi } from '@/lib/ui-state';
import { Button, colorStyles, Sheet } from '@/ui';
import { completeWithUndo } from './TaskRow';

/** Grows with its text. */
function AutoText({
  value,
  onChange,
  className,
  ...props
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> & {
  value: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn('w-full resize-none bg-transparent outline-none', className)}
      {...props}
    />
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-muted uppercase">
      {children}
    </p>
  );
}

/** Everything about one task: when, how often, how urgent, a checklist and notes. */
export function TaskSheet() {
  const taskId = useUi((s) => s.taskId);
  const item = useStore((s) => (taskId ? s.items[taskId] : undefined));
  const close = () => setUi({ taskId: null });
  return (
    <Sheet
      open={Boolean(item && !item.deleted)}
      onClose={close}
      title={item && <TaskTitle item={item} />}
      footer={item && <TaskFooter item={item} />}
    >
      {item && <TaskBody key={item.id} item={item} />}
    </Sheet>
  );
}

function TaskTitle({ item }: { item: Item }) {
  return (
    <div className="flex items-start gap-3">
      <button
        onClick={() =>
          item.done
            ? void actions.updateItem(item.id, { done: false, doneAt: null })
            : void completeWithUndo(item)
        }
        className={cn(
          'mt-1 flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition',
          item.done ? 'border-ink bg-ink text-white' : 'border-stone-300 hover:bg-stone-100',
        )}
        aria-label={item.done ? 'Mark as not done' : 'Mark as done'}
      >
        <Check className={cn('size-3 stroke-[3]', !item.done && 'opacity-0')} />
      </button>
      <AutoText
        value={item.title}
        onChange={(title) =>
          title.trim() && void actions.updateItem(item.id, { title: title.replace(/\n/g, ' ') })
        }
        className={cn(
          'text-lg leading-snug font-semibold tracking-tight',
          item.done && 'text-muted line-through',
        )}
        aria-label="Task"
      />
    </div>
  );
}

function TaskFooter({ item }: { item: Item }) {
  const remove = () => {
    void actions.updateItem(item.id, { deleted: true });
    setUi({ taskId: null });
    toast('Task deleted', {
      label: 'Undo',
      run: () => void actions.restore({ ...item, deleted: false }),
    });
  };
  return (
    <div className="flex items-center gap-2">
      <Button variant="danger" onClick={remove} className="px-3">
        <Trash2 className="size-4" />
        Delete
      </Button>
      <div className="flex-1" />
      {!item.done && (
        <Button
          onClick={() => {
            void completeWithUndo(item);
            setUi({ taskId: null });
          }}
        >
          <Check className="size-4" />
          Mark done
        </Button>
      )}
    </div>
  );
}

/** Chime (a short sound) or Ring (like a phone call, until stopped). */
function AlertStyle({ item }: { item: Item }) {
  useSettings();
  const ringing = ringsFor(item);
  const bySetting = ringing && !item.ring;
  return (
    <div className="mt-3">
      <div className="flex h-10 rounded-xl bg-canvas p-1">
        {(
          [
            [false, 'Chime', Bell],
            [true, 'Ring', BellRing],
          ] as const
        ).map(([ring, label, Icon]) => (
          <button
            key={label}
            onClick={() => {
              void actions.updateItem(item.id, { ring });
              if (ring) previewRingtone(getSettings().ringtone);
              else stopRinging();
            }}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] transition',
              item.ring === ring || (!ring && !item.ring)
                ? cn('bg-white font-medium shadow-sm', ring && 'text-accent')
                : 'text-muted hover:text-ink',
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[12px] text-muted">
        {item.ring
          ? 'Rings like a phone call until you stop it.'
          : bySetting
            ? 'Rings anyway, because of your settings.'
            : 'A short sound and a notification.'}
      </p>
    </div>
  );
}

function TaskBody({ item }: { item: Item }) {
  const me = useStore((s) => s.me);
  const people = useStore((s) => s.people);
  const boards = useStore((s) => boardsOf(s, item.ownerId));
  const [notes, setNotes] = useState(item.notes);
  const [newSub, setNewSub] = useState('');
  const due = item.dueAt ? new Date(item.dueAt) : null;
  const owner = people.find((p) => p.id === item.ownerId);

  // Notes are saved as you type, a moment after you stop.
  useEffect(() => {
    if (notes === item.notes) return;
    const t = setTimeout(() => void actions.updateItem(item.id, { notes }), 400);
    return () => clearTimeout(t);
  }, [notes, item.id, item.notes]);

  const setDue = (date: Date | null, allDay = false) =>
    void actions.updateItem(item.id, {
      dueAt: date?.toISOString() ?? null,
      allDay: date ? allDay : false,
      ...(date ? {} : { repeat: 'none' as TodoRepeat }),
    });

  const subtasks = item.subtasks;
  const setSubtasks = (next: typeof subtasks) =>
    void actions.updateItem(item.id, { subtasks: next });

  return (
    <div className="space-y-6 pt-1">
      {/* Client (a BDE's own tasks have none) */}
      <div className={isPersonal(item.boardId) ? 'hidden' : undefined}>
        <Label>Client</Label>
        <div className="flex flex-wrap gap-1.5">
          {boards.map((b) => (
            <button
              key={b.id}
              onClick={() =>
                b.id !== item.boardId && void actions.updateItem(item.id, { boardId: b.id })
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] ring-1 transition',
                b.id === item.boardId
                  ? cn(
                      colorStyles[b.color].soft,
                      colorStyles[b.color].text,
                      'font-medium ring-transparent',
                    )
                  : 'ring-line hover:bg-canvas',
              )}
            >
              <span className={cn('size-2 rounded-full', colorStyles[b.color].dot)} />
              {b.name}
            </button>
          ))}
        </div>
      </div>

      {/* When */}
      <div>
        <Label>When</Label>
        <div className="flex flex-wrap gap-1.5">
          {quickTimes().map((q) => (
            <button
              key={q.label}
              onClick={() => setDue(q.date)}
              className="rounded-full px-2.5 py-1 text-[13px] ring-1 ring-line transition hover:bg-canvas"
            >
              {q.label}
            </button>
          ))}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <label className="flex h-10 items-center gap-2 rounded-xl bg-canvas px-3 text-sm">
            <CalendarDays className="size-4 text-muted" />
            <input
              type="date"
              value={due ? toDateInput(due) : ''}
              onChange={(e) => {
                if (!e.target.value) return setDue(null);
                setDue(
                  fromInputs(e.target.value, due && !item.allDay ? toTimeInput(due) : null),
                  !due || item.allDay,
                );
              }}
              className="bg-transparent outline-none"
              aria-label="Date"
            />
          </label>
          <label className="flex h-10 items-center gap-2 rounded-xl bg-canvas px-3 text-sm">
            <Bell className="size-4 text-muted" />
            <input
              type="time"
              value={due && !item.allDay ? toTimeInput(due) : ''}
              onChange={(e) => {
                const day = due ? toDateInput(due) : toDateInput(new Date());
                if (!e.target.value) return setDue(fromInputs(day, null), true);
                setDue(fromInputs(day, e.target.value));
              }}
              className="bg-transparent outline-none"
              aria-label="Time"
            />
          </label>
          {due && (
            <button
              onClick={() => setDue(null)}
              className="inline-flex h-10 items-center gap-1 rounded-xl px-2.5 text-sm text-muted hover:bg-canvas hover:text-ink"
            >
              <X className="size-4" /> Clear
            </button>
          )}
        </div>
        {due && (
          <p className="mt-2 text-[13px] text-muted">
            {item.allDay ? (
              <>{formatLongDay(due)}. Add a time to get an alert.</>
            ) : (
              <>
                <Bell className="mr-1 inline size-3.5 -translate-y-px text-accent" />
                Alert {owner && owner.id !== me?.id
                  ? `for ${owner.name.split(' ')[0]} `
                  : ''}on {formatLongDay(due)} at {formatTime(due)}.
              </>
            )}
          </p>
        )}
        {due && !item.allDay && <AlertStyle item={item} />}
      </div>

      {/* Repeat + priority */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Repeat</Label>
          <label className="flex h-10 items-center gap-2 rounded-xl bg-canvas px-3 text-sm">
            <Repeat className="size-4 text-muted" />
            <select
              value={item.repeat}
              disabled={!due}
              onChange={(e) =>
                void actions.updateItem(item.id, { repeat: e.target.value as TodoRepeat })
              }
              className="min-w-0 flex-1 bg-transparent outline-none disabled:text-muted"
            >
              {todoRepeats.map((r) => (
                <option key={r} value={r}>
                  {todoRepeatLabels[r]}
                </option>
              ))}
            </select>
          </label>
          {!due && <p className="mt-1 text-[12px] text-muted">Pick a date first.</p>}
        </div>
        <div>
          <Label>Priority</Label>
          <div className="flex h-10 rounded-xl bg-canvas p-1">
            {(
              [
                [0, 'Normal', 'text-ink'],
                [1, 'High', 'text-orange-600'],
                [2, 'Urgent', 'text-red-600'],
              ] as const
            ).map(([p, label, color]) => (
              <button
                key={p}
                onClick={() => void actions.updateItem(item.id, { priority: p })}
                className={cn(
                  'flex flex-1 items-center justify-center gap-1 rounded-lg text-[13px] transition',
                  item.priority === p
                    ? cn('bg-white font-medium shadow-sm', color)
                    : 'text-muted hover:text-ink',
                )}
              >
                {p > 0 && <Flag className="size-3" />}
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Checklist */}
      <div>
        <Label>
          Checklist
          {subtasks.length > 0 && ` · ${subtasks.filter((s) => s.done).length}/${subtasks.length}`}
        </Label>
        <div className="space-y-0.5">
          {subtasks.map((s) => (
            <div
              key={s.id}
              className="group flex items-center gap-2.5 rounded-lg px-1 py-1 hover:bg-canvas"
            >
              <button
                onClick={() =>
                  setSubtasks(subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)))
                }
                className={cn(
                  'flex size-4 shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition',
                  s.done ? 'border-ink bg-ink text-white' : 'border-stone-300',
                )}
                aria-label={s.done ? 'Not done' : 'Done'}
              >
                {s.done && <Check className="size-2.5 stroke-[3.5]" />}
              </button>
              <input
                defaultValue={s.title}
                onBlur={(e) => {
                  const title = e.target.value.trim();
                  if (title && title !== s.title)
                    setSubtasks(subtasks.map((x) => (x.id === s.id ? { ...x, title } : x)));
                }}
                className={cn(
                  'min-w-0 flex-1 bg-transparent text-sm outline-none',
                  s.done && 'text-muted line-through',
                )}
              />
              <button
                onClick={() => setSubtasks(subtasks.filter((x) => x.id !== s.id))}
                className="rounded p-0.5 text-muted opacity-0 group-hover:opacity-100 hover:text-red-600 max-md:opacity-60"
                aria-label="Remove"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-2.5 px-1 py-1">
            <Plus className="size-4 text-muted" />
            <input
              value={newSub}
              onChange={(e) => setNewSub(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newSub.trim() && subtasks.length < 50) {
                  setSubtasks([...subtasks, { id: newId(), title: newSub.trim(), done: false }]);
                  setNewSub('');
                }
              }}
              placeholder="Add a step"
              enterKeyHint="done"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-stone-400"
            />
          </div>
        </div>
      </div>

      {/* Notes */}
      <div>
        <Label>Notes</Label>
        <AutoText
          value={notes}
          onChange={setNotes}
          onBlur={() => notes !== item.notes && void actions.updateItem(item.id, { notes })}
          placeholder="Links, details, what the client said…"
          className="min-h-24 rounded-xl bg-canvas px-3 py-2.5 text-sm leading-relaxed placeholder:text-stone-400"
        />
      </div>

      <p className="text-[12px] text-stone-400">
        Added{' '}
        {new Date(item.createdAt).toLocaleString('en-US', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}
        {item.done &&
          item.doneAt &&
          ` · Done ${new Date(item.doneAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`}
      </p>
    </div>
  );
}
