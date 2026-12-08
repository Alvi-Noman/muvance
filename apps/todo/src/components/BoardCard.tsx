import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  MoreHorizontal,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { isOverdue } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { actions, getState, itemsOf, useStore, type Board, type Item } from '@/lib/store';
import { setUi, toast, useUi } from '@/lib/ui-state';
import { colorStyles, Menu, MenuItem } from '@/ui';
import { QuickAdd } from './QuickAdd';
import { TaskRow } from './TaskRow';

const DRAG_TYPE = 'application/x-muvance-task';

/** Where a dropped task goes: between its new neighbours. */
function positionAt(list: Item[], index: number) {
  const prev = list[index - 1];
  const next = list[index];
  if (prev && next) return (prev.position + next.position) / 2;
  if (next) return next.position - 1;
  if (prev) return prev.position + 1;
  return 0;
}

const matches = (item: Item, q: string) =>
  item.title.toLowerCase().includes(q) ||
  item.notes.toLowerCase().includes(q) ||
  item.subtasks.some((s) => s.title.toLowerCase().includes(q));

/** One client: its tasks at a glance, a quick add on top, done ones folded away. */
export function BoardCard({ board, index, count }: { board: Board; index: number; count: number }) {
  const all = useStore((s) => s.items);
  const search = useUi((s) => s.search.trim().toLowerCase());
  const [showDone, setShowDone] = useState(false);
  const [drop, setDrop] = useState<{ id: string | null; where: 'before' | 'after' } | null>(null);
  const style = colorStyles[board.color];

  const { open, done, overdue } = useMemo(() => {
    void all;
    const items = itemsOf(getState(), board.id);
    const nameHit = search && board.name.toLowerCase().includes(search);
    const visible = search && !nameHit ? items.filter((i) => matches(i, search)) : items;
    const open = visible.filter((i) => !i.done);
    const done = visible
      .filter((i) => i.done)
      .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
    return { open, done, overdue: open.filter((i) => isOverdue(i.dueAt, i.allDay)).length };
  }, [all, board.id, board.name, search]);

  const onDrop = (e: React.DragEvent, targetId: string | null, where: 'before' | 'after') => {
    const id = e.dataTransfer.getData(DRAG_TYPE);
    setDrop(null);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    const item = getState().items[id];
    if (!item) return;
    const list = itemsOf(getState(), board.id).filter((i) => !i.done && i.id !== id);
    let index = targetId ? list.findIndex((i) => i.id === targetId) : list.length;
    if (index < 0) index = list.length;
    if (targetId && where === 'after') index += 1;
    const moved = item.boardId !== board.id;
    void actions.updateItem(id, { boardId: board.id, position: positionAt(list, index) });
    if (moved) toast(`Moved to ${board.name}`);
  };

  const remove = () => {
    if (!window.confirm(`Delete ${board.name} and its ${open.length + done.length} tasks?`)) return;
    void actions.updateBoard(board.id, { deleted: true });
    toast(`${board.name} deleted`, {
      label: 'Undo',
      run: () => void actions.updateBoard(board.id, { deleted: false }),
    });
  };

  return (
    <section
      className={cn(
        'animate-fade-up flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-line',
        'md:h-[430px] xl:h-[max(300px,calc((100dvh-8.5rem)/2))]',
      )}
      style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(null);
      }}
      onDrop={(e) => onDrop(e, null, 'after')}
    >
      <div className={cn('h-1 bg-gradient-to-r to-transparent', style.bar)} />
      <header className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
        <button
          onClick={() => setUi({ boardId: board.id })}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-0.5 text-left"
          title="Client details"
        >
          <span className={cn('size-2.5 shrink-0 rounded-full', style.dot)} />
          <h2 className="truncate text-[14.5px] font-semibold tracking-tight">{board.name}</h2>
          {board.note && (
            <StickyNote className="size-3.5 shrink-0 text-muted" aria-label="Has notes" />
          )}
        </button>
        {overdue > 0 && (
          <span className="rounded-full bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-600">
            {overdue} late
          </span>
        )}
        <span className="rounded-full bg-canvas px-1.5 py-0.5 text-[11px] font-semibold text-muted tabular-nums">
          {open.length}
        </span>
        <Menu
          button={(o, toggle) => (
            <button
              onClick={toggle}
              className={cn(
                'rounded-lg p-1 text-muted transition hover:bg-canvas hover:text-ink',
                o && 'bg-canvas text-ink',
              )}
              aria-label="Client menu"
            >
              <MoreHorizontal className="size-4" />
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem icon={<Pencil />} onClick={() => (close(), setUi({ boardId: board.id }))}>
                Edit client and notes
              </MenuItem>
              <MenuItem
                icon={<ArrowLeft />}
                disabled={index === 0}
                onClick={() => (close(), void actions.moveBoard(board.id, -1))}
              >
                Move earlier
              </MenuItem>
              <MenuItem
                icon={<ArrowRight />}
                disabled={index === count - 1}
                onClick={() => (close(), void actions.moveBoard(board.id, 1))}
              >
                Move later
              </MenuItem>
              <div className="my-1 h-px bg-line" />
              <MenuItem icon={<Trash2 />} danger onClick={() => (close(), remove())}>
                Delete client
              </MenuItem>
            </>
          )}
        </Menu>
      </header>

      <QuickAdd boardId={board.id} />

      <div className="scrollbar-thin min-h-0 flex-1 px-1 pb-2 md:overflow-y-auto">
        {open.map((item) => (
          <TaskRow
            key={item.id}
            item={item}
            dropHint={drop?.id === item.id ? drop.where : null}
            dragProps={{
              draggable: true,
              onDragStart: (e) => {
                e.dataTransfer.setData(DRAG_TYPE, item.id);
                e.dataTransfer.effectAllowed = 'move';
              },
              onDragOver: (e) => {
                if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const where = e.clientY < r.top + r.height / 2 ? 'before' : 'after';
                if (drop?.id !== item.id || drop.where !== where) setDrop({ id: item.id, where });
              },
              onDrop: (e) => onDrop(e, item.id, drop?.where ?? 'before'),
            }}
          />
        ))}
        {open.length === 0 && (
          <p className="px-3 py-6 text-center text-[13px] text-stone-400">
            {search ? 'Nothing matches' : 'All clear for this client'}
          </p>
        )}
        {done.length > 0 && (
          <div className="mt-1">
            <button
              onClick={() => setShowDone((v) => !v)}
              className="flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted hover:text-ink"
            >
              <ChevronDown className={cn('size-3.5 transition', !showDone && '-rotate-90')} />
              {done.length} done
            </button>
            {showDone && done.slice(0, 50).map((item) => <TaskRow key={item.id} item={item} />)}
          </div>
        )}
      </div>
    </section>
  );
}

/** An empty spot on the grid, up to ten clients. */
export function EmptySlot({
  first,
  index,
  ownerId,
}: {
  first: boolean;
  index: number;
  ownerId: string;
}) {
  return (
    <button
      onClick={() => setUi({ boardId: 'new', newBoardOwner: ownerId })}
      style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
      className={cn(
        'animate-fade-up group flex flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line text-sm text-muted transition hover:border-stone-400 hover:bg-white/60 hover:text-ink',
        'h-24 md:h-[430px] xl:h-[max(300px,calc((100dvh-8.5rem)/2))]',
        !first && 'hidden md:flex md:opacity-60',
      )}
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-white ring-1 ring-line transition group-hover:scale-105">
        <Plus className="size-4" />
      </span>
      Add a client
    </button>
  );
}
