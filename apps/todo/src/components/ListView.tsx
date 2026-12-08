import { useMemo, useState } from 'react';
import { CalendarClock, ChevronDown, ExternalLink, PhoneCall, RefreshCw } from 'lucide-react';
import { useCrm } from '@/lib/crm';
import { dayDiff, formatDue, formatTime, isOverdue } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { itemsOf, personalBoardId, getState, useStore, type Item } from '@/lib/store';
import { useUi } from '@/lib/ui-state';
import { QuickAdd } from './QuickAdd';
import { TaskRow } from './TaskRow';

const byDue = (a: Item, b: Item) =>
  (a.dueAt ?? '').localeCompare(b.dueAt ?? '') || (a.allDay ? 1 : 0) - (b.allDay ? 1 : 0);

/** Today's CRM follow-ups and calls, read-only: tapping one opens the lead in the Admin CRM. */
function CrmBox({ mine }: { mine: boolean }) {
  const { data, stale } = useCrm(mine);
  const [open, setOpen] = useState(true);
  if (!mine || !data?.available) return null;
  const now = new Date();
  const late = data.followUps.filter((f) => new Date(f.dueAt) < now).length;
  const total = data.followUps.length + data.meetings.length;
  const leadUrl = (id: string) => `${data.adminUrl}/leads/${id}`;

  return (
    <section className="animate-fade-up overflow-hidden rounded-2xl bg-white ring-1 ring-line">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2.5 px-4 py-3 text-left"
      >
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <PhoneCall className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold tracking-tight">From the CRM</span>
          <span className="block text-[12px] text-muted">
            {total ? `${total} for today` : 'Nothing due today'}
            {late > 0 && <span className="font-medium text-red-600"> · {late} late</span>}
            {stale && ` · as of ${formatTime(new Date(data.fetchedAt))}`}
          </span>
        </span>
        {stale && <RefreshCw className="size-3.5 text-amber-600" aria-label="Offline copy" />}
        <ChevronDown className={cn('size-4 text-muted transition', !open && '-rotate-90')} />
      </button>
      {open && total > 0 && (
        <div className="border-t border-line px-2 py-1.5">
          {data.meetings.map((m) => (
            <a
              key={m.id}
              href={leadUrl(m.leadId)}
              target="_blank"
              rel="noreferrer"
              className="group flex items-start gap-2.5 rounded-xl px-2 py-2 hover:bg-canvas"
            >
              <CalendarClock className="mt-0.5 size-4 shrink-0 text-violet-600" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] leading-snug">
                  {m.what} with <span className="font-medium">{m.leadName}</span>
                </span>
                <span className="text-[11.5px] text-muted">{formatDue(m.startsAt, false)}</span>
              </span>
              <ExternalLink className="size-3.5 shrink-0 text-muted opacity-0 group-hover:opacity-100" />
            </a>
          ))}
          {data.followUps.map((f) => {
            const overdue = new Date(f.dueAt) < now;
            return (
              <a
                key={f.id}
                href={leadUrl(f.leadId)}
                target="_blank"
                rel="noreferrer"
                className="group flex items-start gap-2.5 rounded-xl px-2 py-2 hover:bg-canvas"
              >
                <PhoneCall
                  className={cn('mt-0.5 size-4 shrink-0', overdue ? 'text-red-500' : 'text-accent')}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] leading-snug">
                    {f.what}: <span className="font-medium">{f.leadName}</span>
                  </span>
                  {f.note && <span className="block text-[12px] text-muted">{f.note}</span>}
                  <span
                    className={cn(
                      'text-[11.5px]',
                      overdue ? 'font-medium text-red-600' : 'text-muted',
                    )}
                  >
                    {formatDue(f.dueAt, false)}
                  </span>
                </span>
                <ExternalLink className="size-3.5 shrink-0 text-muted opacity-0 group-hover:opacity-100" />
              </a>
            );
          })}
          <p className="px-2 pt-1 pb-1.5 text-[11.5px] text-muted">
            Log calls and outcomes in the CRM: they tick off there and count in your activity.
          </p>
        </div>
      )}
    </section>
  );
}

function Group({ title, items, tone }: { title: string; items: Item[]; tone?: 'late' }) {
  if (!items.length) return null;
  return (
    <div className="pt-2">
      <p
        className={cn(
          'flex items-center gap-2 px-3 pb-1 text-[12px] font-semibold tracking-wide uppercase',
          tone === 'late' ? 'text-red-600' : 'text-muted',
        )}
      >
        {title}
        <span className="font-medium tabular-nums">{items.length}</span>
      </p>
      {items.map((i) => (
        <TaskRow key={i.id} item={i} />
      ))}
    </div>
  );
}

/** A BDE's own to-do list: one simple list, grouped by when. */
export function ListView({ ownerId }: { ownerId: string }) {
  const all = useStore((s) => s.items);
  const meId = useStore((s) => s.me?.id);
  const search = useUi((s) => s.search.trim().toLowerCase());
  const [showDone, setShowDone] = useState(false);
  const boardId = personalBoardId(ownerId);
  const hasBoard = useStore((s) => Boolean(s.boards[boardId] && !s.boards[boardId].deleted));

  const g = useMemo(() => {
    void all;
    const now = new Date();
    const items = itemsOf(getState(), boardId).filter(
      (i) =>
        !search || i.title.toLowerCase().includes(search) || i.notes.toLowerCase().includes(search),
    );
    const open = items.filter((i) => !i.done);
    return {
      late: open.filter((i) => isOverdue(i.dueAt, i.allDay, now)).sort(byDue),
      today: open
        .filter(
          (i) =>
            i.dueAt && !isOverdue(i.dueAt, i.allDay, now) && dayDiff(new Date(i.dueAt), now) === 0,
        )
        .sort(byDue),
      upcoming: open.filter((i) => i.dueAt && dayDiff(new Date(i.dueAt), now) > 0).sort(byDue),
      anytime: open.filter((i) => !i.dueAt),
      done: items
        .filter((i) => i.done)
        .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')),
      count: open.length,
    };
  }, [all, boardId, search]);

  return (
    <div className="mx-auto max-w-2xl space-y-3 pb-24">
      <CrmBox mine={ownerId === meId} />
      <section className="animate-fade-up rounded-2xl bg-white p-2 ring-1 ring-line">
        <header className="flex items-baseline gap-2 px-3 pt-2 pb-2">
          <h2 className="text-[17px] font-semibold tracking-tight">My tasks</h2>
          <span className="text-[12.5px] text-muted tabular-nums">{g.count} open</span>
        </header>
        {hasBoard ? <QuickAdd boardId={boardId} /> : null}
        <Group title="Overdue" items={g.late} tone="late" />
        <Group title="Today" items={g.today} />
        <Group title="Upcoming" items={g.upcoming} />
        <Group title="Anytime" items={g.anytime} />
        {g.count === 0 && (
          <p className="px-3 py-8 text-center text-[13px] text-stone-400">
            {search
              ? 'Nothing matches'
              : 'Nothing to do yet. Type a task above, like “Send proposal to Karim tomorrow 11am”.'}
          </p>
        )}
        {g.done.length > 0 && (
          <div className="mt-1 border-t border-line pt-1">
            <button
              onClick={() => setShowDone((v) => !v)}
              className="flex w-full items-center gap-1 rounded-lg px-3 py-2 text-[12px] font-medium text-muted hover:text-ink"
            >
              <ChevronDown className={cn('size-3.5 transition', !showDone && '-rotate-90')} />
              {g.done.length} done
            </button>
            {showDone && g.done.slice(0, 50).map((i) => <TaskRow key={i.id} item={i} />)}
          </div>
        )}
      </section>
    </div>
  );
}
