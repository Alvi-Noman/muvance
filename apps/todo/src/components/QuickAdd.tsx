import { useMemo, useRef, useState } from 'react';
import { Bell, CalendarDays, Flag, Plus, Repeat, X } from 'lucide-react';
import { todoRepeatLabels } from '@muvance/shared';
import { formatDue } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { parseQuickAdd } from '@/lib/parse';
import { actions } from '@/lib/store';

/**
 * "Add a task" on a client card. Times typed in the line are picked up:
 * "Send report tomorrow 4pm", "Call in 30 min !", "Invoice every month 10am".
 */
export function QuickAdd({ boardId, autoFocus }: { boardId: string; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [ignoreDate, setIgnoreDate] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text) : null), [text]);
  const usable = parsed && !ignoreDate;
  const hasExtras = usable && (parsed.dueAt || parsed.priority || parsed.repeat !== 'none');

  const add = async () => {
    if (!parsed) return;
    const fields = usable
      ? {
          title: parsed.title,
          dueAt: parsed.dueAt?.toISOString() ?? null,
          allDay: parsed.allDay,
          priority: parsed.priority,
          repeat: parsed.dueAt ? parsed.repeat : ('none' as const),
        }
      : { title: text.trim() };
    setText('');
    setIgnoreDate(false);
    await actions.addItem(boardId, fields);
    input.current?.focus();
  };

  return (
    <div className="px-1">
      <div className="flex items-center gap-2 rounded-xl px-2 py-1.5 ring-1 ring-transparent transition focus-within:bg-white focus-within:ring-line hover:bg-canvas/70">
        <Plus className="size-4 shrink-0 text-muted" />
        <input
          ref={input}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value);
            if (!e.target.value) setIgnoreDate(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) void add();
            if (e.key === 'Escape') {
              setText('');
              input.current?.blur();
            }
          }}
          placeholder="Add a task…"
          enterKeyHint="done"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-stone-400"
        />
      </div>
      {hasExtras && (
        <div className="animate-fade-up mt-1 flex flex-wrap items-center gap-1 px-2 pb-1">
          {parsed.dueAt && (
            <Chip>
              {parsed.allDay ? <CalendarDays className="size-3" /> : <Bell className="size-3" />}
              {formatDue(parsed.dueAt.toISOString(), parsed.allDay)}
            </Chip>
          )}
          {parsed.dueAt && parsed.repeat !== 'none' && (
            <Chip>
              <Repeat className="size-3" />
              {todoRepeatLabels[parsed.repeat]}
            </Chip>
          )}
          {parsed.priority > 0 && (
            <Chip
              className={
                parsed.priority === 2 ? 'bg-red-50 text-red-600' : 'bg-orange-50 text-orange-600'
              }
            >
              <Flag className="size-3" />
              {parsed.priority === 2 ? 'Urgent' : 'High'}
            </Chip>
          )}
          <button
            onClick={() => setIgnoreDate(true)}
            className="rounded-md p-0.5 text-muted hover:bg-canvas hover:text-ink"
            title="Keep it as typed"
            aria-label="Keep it as typed"
          >
            <X className="size-3" />
          </button>
        </div>
      )}
    </div>
  );
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent',
        className,
      )}
    >
      {children}
    </span>
  );
}
