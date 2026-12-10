import { Pencil, Play } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Bars } from '@/components/Bars';
import { Cover } from '@/components/Cover';
import { Curriculum } from '@/components/Curriculum';
import { NotFound } from '@/components/Shell';
import { lastLessonId, lessonsOf, resumeLesson, totalSeconds } from '@/lib/course';
import { count, duration } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { useCourse, useIsManager } from '@/lib/queries';
import { buttonClass, Spinner } from '@/ui';

export function CoursePage() {
  const { id = '' } = useParams();
  const manager = useIsManager();
  const query = useCourse(id);
  const course = query.data;
  if (!course)
    return query.isError ? (
      <NotFound what="course" />
    ) : (
      <main className="flex flex-1 items-center justify-center">
        <Spinner className="size-6 text-muted" />
      </main>
    );

  const lessons = lessonsOf(course).map((l) => ({
    ...l,
    completed: course.progress[l.id]?.completed ?? false,
  }));
  const last = lastLessonId(course);
  const next = resumeLesson(lessons, last);
  const finished = lessons.filter((l) => l.completed).length;
  const seconds = totalSeconds(lessons);

  return (
    <main className="mx-auto grid w-full max-w-[1200px] flex-1 items-start gap-8 px-4 py-6 pb-20 sm:px-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-12 md:py-10">
      <title>{`${course.title} · Muvance Academy`}</title>
      <div className="md:sticky md:top-24">
        <Cover
          id={course.id}
          color={course.color}
          coverId={course.coverId}
          className="aspect-video w-full rounded-3xl"
        />
        <h1 className="mt-6 font-display text-3xl leading-[1.15] font-semibold tracking-[-0.03em] text-balance">
          {course.title}
        </h1>
        {course.summary && (
          <p className="mt-3 text-[15px] leading-7 text-muted">{course.summary}</p>
        )}
        <p className="mt-3 text-sm text-muted">
          {count(lessons.length, 'lesson')}
          {seconds ? `, ${duration(seconds)}` : ''}
          {course.category ? ` in ${course.category}` : ''}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {next && (
            <Link
              to={`/c/${course.id}/l/${next.id}`}
              state={{ play: true }}
              className={buttonClass('accent', 'h-12 rounded-2xl px-6 text-[15px]')}
            >
              <Play className="fill-current" />
              {!last
                ? 'Start course'
                : finished === lessons.length
                  ? 'Go through again'
                  : 'Continue'}
            </Link>
          )}
          {manager && (
            <Link
              to={`/studio/${course.id}`}
              className={buttonClass('outline', 'h-12 rounded-2xl px-5')}
            >
              <Pencil /> Edit{course.status === 'draft' && ' draft'}
            </Link>
          )}
        </div>
        {finished > 0 && (
          <div className="mt-7">
            <Bars done={lessons.map((l) => l.completed)} className="h-2 text-accent" />
            <p className="mt-2.5 text-[13px] text-muted">
              {finished} of {count(lessons.length, 'lesson')} finished
            </p>
          </div>
        )}
      </div>
      <div className="min-w-0">
        {course.description.trim() && (
          <div className="mb-8 px-3">
            <Markdown text={course.description} />
          </div>
        )}
        <Curriculum course={course} />
      </div>
    </main>
  );
}
