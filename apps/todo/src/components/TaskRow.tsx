import { useState } from 'react';
import { AlignLeft, Bell, BellRing, CalendarDays, Check, ListChecks, Repeat } from 'lucide-react';
import { formatDue, isOverdue, sameDay } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { actions, getState, isPersonal, type Item } from '@/lib/store';
import { setUi, toast } from '@/lib/ui-state';
import { colorStyles } from '@/ui';

/** Ticks a task off, with an Undo. */
export async function completeWithUndo(item: Item) {
  const before = { ...item };
  const next = await actions.complete(item.id);
  if (next) {
    toast(`Done. Next one: ${formatDue(next, item.allDay)}`, {
      label: 'Undo',
      run: () => void actions.restore(before),
    });
  } else {
    toast('Task done', { label: 'Undo', run: () => void actions.restore(before) });
  }
}

const ringByPriority = ['border-stone-300', 'border-orange-400', 'border-red-500'] as const;
const fillByPriority = ['hover:bg-stone-100', 'hover:bg-orange-50', 'hover:bg-red-50'] as const;

export function DueChip({ item, className }: { item: Item; className?: string }) {
  if (!item.dueAt) return null;
  const overdue = !item.done && isOverdue(item.dueAt, item.allDay);
  const today = sameDay(new Date(item.dueAt), new Date());
  const Icon = item.allDay ? CalendarDays : item.ring ? BellRing : Bell;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
        overdue
          ? 'bg-red-50 text-red-600'
          : today
            ? 'bg-accent-soft text-accent'
            : 'bg-canvas text-muted',
        className,
      )}
    >
      <Icon className="size-3" />
      {formatDue(item.dueAt, item.allDay)}
      {item.repeat !== 'none' && <Repeat className="size-3" />}
    </span>
  );
}

export function TaskRow({
  item,
  showClient,
  showOwner,
  dragProps,
  dropHint,
}: {
  item: Item;
  showClient?: boolean;
  /** Whose task it is (when everyone's are shown). */
  showOwner?: boolean;
  dragProps?: React.HTMLAttributes<HTMLDivElement> & { draggable?: boolean };
  dropHint?: 'before' | 'after' | null;
}) {
  const [ticking, setTicking] = useState(false);
  const s = getState();
  const board = showClient && !isPersonal(item.boardId) ? s.boards[item.boardId] : undefined;
  const owner = showOwner ? s.people.find((p) => p.id === item.ownerId) : undefined;
  const subDone = item.subtasks.filter((s) => s.done).length;
  const done = item.done || ticking;

  const tick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.done) {
      void actions.updateItem(item.id, { done: false, doneAt: null });
      return;
    }
    setTicking(true);
    // A moment to see the tick before it moves away.
    setTimeout(() => {
      void completeWithUndo(item);
      setTicking(false);
    }, 380);
  };

  return (
    <div
      {...dragProps}
      onClick={() => setUi({ taskId: item.id })}
      className={cn(
        'group relative flex cursor-pointer gap-2.5 rounded-xl px-2 py-2 transition hover:bg-canvas',
        dropHint === 'before' &&
          'before:absolute before:inset-x-2 before:-top-px before:h-0.5 before:rounded before:bg-accent',
        dropHint === 'after' &&
          'after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded after:bg-accent',
      )}
    >
      <button
        onClick={tick}
        aria-label={item.done ? 'Mark as not done' : 'Mark as done'}
        className={cn(
          'mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition',
          done
            ? 'animate-tick border-ink bg-ink text-white'
            : cn(ringByPriority[item.priority], fillByPriority[item.priority]),
        )}
      >
        <Check
          className={cn(
            'size-3 stroke-[3]',
            done ? 'opacity-100' : 'opacity-0 group-hover:opacity-30',
          )}
        />
      </button>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-[13.5px] leading-snug break-words transition',
            done && 'text-muted line-through decoration-stone-400',
          )}
        >
          {item.title}
        </p>
        {(item.dueAt || item.subtasks.length > 0 || item.notes || board || owner) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {board && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                  colorStyles[board.color].soft,
                  colorStyles[board.color].text,
                )}
              >
                <span className={cn('size-1.5 rounded-full', colorStyles[board.color].dot)} />
                {board.name}
              </span>
            )}
            {owner && (
              <span className="rounded-md bg-canvas px-1.5 py-0.5 text-[11px] font-medium text-muted">
                {owner.name.split(' ')[0]}
              </span>
            )}
            {!item.done && <DueChip item={item} />}
            {item.subtasks.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                <ListChecks className="size-3" />
                {subDone}/{item.subtasks.length}
              </span>
            )}
            {item.notes && <AlignLeft className="size-3 text-muted" aria-label="Has notes" />}
          </div>
        )}
      </div>
    </div>
  );
}
