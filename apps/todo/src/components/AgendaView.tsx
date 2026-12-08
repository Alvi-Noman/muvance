import { useMemo } from 'react';
import { CalendarCheck2 } from 'lucide-react';
import { addDays, dayDiff, formatLongDay, isOverdue, startOfDay } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { ALL, useStore, type Item } from '@/lib/store';
import { useUi } from '@/lib/ui-state';
import { TaskRow } from './TaskRow';

const byDue = (a: Item, b: Item) =>
  (a.allDay ? 1 : 0) - (b.allDay ? 1 : 0) || (a.dueAt ?? '').localeCompare(b.dueAt ?? '');

/** Every client's tasks by day: what's late, today, and coming up. */
export function AgendaView({ mode }: { mode: 'today' | 'upcoming' }) {
  const items = useStore((s) => s.items);
  const boards = useStore((s) => s.boards);
  const viewingId = useStore((s) => s.viewingId);
  const search = useUi((s) => s.search.trim().toLowerCase());

  const groups = useMemo(() => {
    const now = new Date();
    const open = Object.values(items).filter((i) => {
      const b = boards[i.boardId];
      if (!b || b.deleted || (viewingId !== ALL && b.ownerId !== viewingId)) return false;
      if (i.done || i.deleted || !i.dueAt) return false;
      return (
        !search || i.title.toLowerCase().includes(search) || b.name.toLowerCase().includes(search)
      );
    });
    const late = open.filter((i) => isOverdue(i.dueAt, i.allDay, now)).sort(byDue);
    const lateIds = new Set(late.map((i) => i.id));
    const rest = open.filter((i) => !lateIds.has(i.id));
    const out: { key: string; title: string; sub?: string; items: Item[]; tone?: 'late' }[] = [];
    if (late.length) out.push({ key: 'late', title: 'Overdue', items: late, tone: 'late' });
    if (mode === 'today') {
      out.push({
        key: 'today',
        title: 'Today',
        sub: formatLongDay(now),
        items: rest.filter((i) => dayDiff(new Date(i.dueAt!), now) === 0).sort(byDue),
      });
      return out;
    }
    for (let d = 0; d < 14; d++) {
      const day = addDays(startOfDay(now), d);
      const list = rest.filter((i) => dayDiff(new Date(i.dueAt!), now) === d).sort(byDue);
      if (!list.length && d > 1) continue;
      out.push({
        key: `d${d}`,
        title: d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : formatLongDay(day).split(',')[0]!,
        sub: formatLongDay(day).split(', ').slice(1).join(', '),
        items: list,
      });
    }
    const later = rest.filter((i) => dayDiff(new Date(i.dueAt!), now) >= 14).sort(byDue);
    if (later.length) out.push({ key: 'later', title: 'Later', items: later });
    return out;
  }, [items, boards, viewingId, search, mode]);

  const total = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-24">
      {groups.map((g) => (
        <section key={g.key} className="animate-fade-up rounded-2xl bg-white p-2 ring-1 ring-line">
          <header className="flex items-baseline gap-2 px-2 pt-1.5 pb-1">
            <h2
              className={cn(
                'text-[15px] font-semibold tracking-tight',
                g.tone === 'late' && 'text-red-600',
              )}
            >
              {g.title}
            </h2>
            {g.sub && <span className="text-[12.5px] text-muted">{g.sub}</span>}
            <span className="ml-auto text-[12px] font-medium text-muted tabular-nums">
              {g.items.length || ''}
            </span>
          </header>
          {g.items.map((i) => (
            <TaskRow key={i.id} item={i} showClient showOwner={viewingId === ALL} />
          ))}
          {!g.items.length && (
            <p className="px-2 pt-1 pb-2 text-[13px] text-stone-400">Nothing scheduled</p>
          )}
        </section>
      ))}
      {total === 0 && (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted">
          <CalendarCheck2 className="size-8 text-stone-300" />
          {mode === 'today'
            ? 'Nothing due today. Give a task a time and it shows up here, with an alert.'
            : 'Nothing coming up in the next two weeks.'}
        </div>
      )}
    </div>
  );
}
