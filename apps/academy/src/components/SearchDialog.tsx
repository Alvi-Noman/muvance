import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { AcademyLessonKind } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { useCourses } from '@/lib/queries';
import { Dialog } from '@/ui';
import { Cover } from './Cover';
import { KindIcon } from './KindIcon';

interface Hit {
  key: string;
  to: string;
  title: string;
  detail: string;
  kind: AcademyLessonKind | null;
  course: { id: string; color: Parameters<typeof Cover>[0]['color']; coverId: string | null };
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const courses = useCourses().data;
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);

  const hits = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (...parts: string[]) => {
      const all = parts.join(' ').toLowerCase();
      return words.every((w) => all.includes(w));
    };
    const found: Hit[] = [];
    const lessons: Hit[] = [];
    for (const course of courses ?? []) {
      if (matches(course.title, course.summary, course.category))
        found.push({
          key: course.id,
          to: `/c/${course.id}`,
          title: course.title,
          detail: course.category || 'Course',
          kind: null,
          course,
        });
      if (words.length)
        for (const l of course.lessons)
          if (matches(l.title))
            lessons.push({
              key: `${course.id}/${l.id}`,
              to: `/c/${course.id}/l/${l.id}`,
              title: l.title,
              detail: course.title,
              kind: l.kind,
              course,
            });
    }
    return [...found.slice(0, words.length ? 6 : 8), ...lessons.slice(0, 20)];
  }, [courses, text]);

  const go = (hit: Hit | undefined) => {
    if (!hit) return;
    onClose();
    void navigate(hit.to);
  };

  return (
    <Dialog label="Search" onClose={onClose} className="max-w-xl overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5">
        <Search className="size-[18px] shrink-0 text-muted" />
        <input
          autoFocus
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') go(hits[at]);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setAt((i) => (hits.length ? (i + step + hits.length) % hits.length : 0));
            }
          }}
          placeholder="Search courses and lessons"
          aria-label="Search courses and lessons"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted/70"
        />
      </div>
      <div className="scrollbar-thin max-h-[50vh] overflow-y-auto p-2">
        {hits.map((hit, i) => (
          <button
            key={hit.key}
            type="button"
            ref={(el) => {
              if (i === at) el?.scrollIntoView({ block: 'nearest' });
            }}
            onMouseMove={() => i !== at && setAt(i)}
            onClick={() => go(hit)}
            className={cn(
              'flex w-full items-center gap-3 rounded-2xl p-2 text-left',
              i === at && 'bg-sunken',
            )}
          >
            {hit.kind ? (
              <span className="flex h-9 w-14 shrink-0 items-center justify-center text-muted">
                <KindIcon kind={hit.kind} className="size-[18px]" />
              </span>
            ) : (
              <Cover {...hit.course} className="h-9 w-14 shrink-0 rounded-lg" />
            )}
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{hit.title}</span>
              <span className="block truncate text-xs text-muted">{hit.detail}</span>
            </span>
          </button>
        ))}
        {!hits.length && (
          <p className="px-4 py-10 text-center text-sm text-muted">
            {text ? `Nothing matches “${text}”.` : 'No courses yet.'}
          </p>
        )}
      </div>
    </Dialog>
  );
}
