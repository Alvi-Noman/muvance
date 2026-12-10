import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import type { AcademyCourseDto, AcademyLesson } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { count, duration } from '@/lib/format';
import { totalSeconds } from '@/lib/course';
import { KindIcon } from './KindIcon';

function Row({
  course,
  lesson,
  current,
}: {
  course: AcademyCourseDto;
  lesson: AcademyLesson;
  current: boolean;
}) {
  const progress = course.progress[lesson.id];
  const started =
    !progress?.completed && lesson.durationSec && progress?.position
      ? Math.min(1, progress.position / lesson.durationSec)
      : 0;
  return (
    <Link
      to={`/c/${course.id}/l/${lesson.id}`}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-sunken',
        current && 'bg-accent-soft hover:bg-accent-soft',
      )}
    >
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full',
          progress?.completed
            ? 'bg-good-soft text-good'
            : current
              ? 'bg-[#2f5bff] text-white'
              : 'bg-sunken text-muted',
        )}
      >
        {progress?.completed ? (
          <Check className="size-4" strokeWidth={2.5} aria-label="Finished" />
        ) : (
          <KindIcon kind={lesson.kind} className="size-3.5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn('line-clamp-2 text-sm leading-5', current && 'font-medium text-accent-ink')}
        >
          {lesson.title}
        </span>
        {started > 0 && (
          <span className="mt-1.5 block h-[3px] max-w-40 overflow-hidden rounded-full bg-ink/10">
            <span className="block h-full bg-accent" style={{ width: `${started * 100}%` }} />
          </span>
        )}
      </span>
      {lesson.durationSec ? (
        <span className="shrink-0 text-xs text-muted tabular-nums">
          {duration(lesson.durationSec)}
        </span>
      ) : null}
    </Link>
  );
}

/** A course's sections and lessons, with what's finished. */
export function Curriculum({
  course,
  currentId,
}: {
  course: AcademyCourseDto;
  /** Beside a lesson: the one that's open. */
  currentId?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Beside a lesson the list scrolls by itself: bring the open lesson into view, not the page.
  useEffect(() => {
    const row = list.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = list.current?.closest<HTMLElement>('[data-follow]');
    if (!row || !box) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top;
    if (top < 0 || top > box.clientHeight - row.offsetHeight)
      box.scrollTop += top - box.clientHeight / 3;
  }, [currentId]);

  const single = course.sections.filter((s) => s.lessons.length).length === 1;
  return (
    <div ref={list} className="space-y-5">
      {course.sections.map((section) => {
        if (!section.lessons.length) return null;
        const seconds = totalSeconds(section.lessons);
        return (
          <section key={section.id}>
            {!(single && currentId) && (
              <div className="mb-1 flex items-baseline gap-3 px-3">
                <h3 className="min-w-0 flex-1 text-[13px] font-semibold">{section.title}</h3>
                <span className="shrink-0 text-xs text-muted">
                  {count(section.lessons.length, 'lesson')}
                  {seconds ? `, ${duration(seconds)}` : ''}
                </span>
              </div>
            )}
            {section.lessons.map((lesson) => (
              <Row
                key={lesson.id}
                course={course}
                lesson={lesson}
                current={lesson.id === currentId}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}
