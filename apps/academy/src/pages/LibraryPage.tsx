import { useState } from 'react';
import { Check, Play } from 'lucide-react';
import { Link } from 'react-router';
import type { AcademyCourseCardDto } from '@muvance/shared';
import { Bars } from '@/components/Bars';
import { Cover, deepOf } from '@/components/Cover';
import { cn } from '@/lib/cn';
import { resumeLesson, stateOf, totalSeconds, type CourseState } from '@/lib/course';
import { count, duration } from '@/lib/format';
import { fileUrl, useCourses, useIsManager, useMe } from '@/lib/queries';
import { Button, Empty, buttonClass } from '@/ui';

/** The course to go on with, or the newest one to start: one click and it plays. */
function Hero({ course }: { course: AcademyCourseCardDto }) {
  const lesson = resumeLesson(course.lessons, course.lastLessonId);
  if (!lesson) return null;
  const started = stateOf(course) === 'started';
  const left = lesson.durationSec ? lesson.durationSec - lesson.position : 0;
  const finished = course.lessons.filter((l) => l.completed).length;
  return (
    <section
      className="relative isolate overflow-hidden rounded-3xl text-white"
      style={{ backgroundColor: deepOf(course.color) }}
    >
      {/* The picture is cut at the angle of the logo. */}
      <div className="relative aspect-video w-full md:absolute md:inset-y-0 md:right-0 md:aspect-auto md:w-[58%] md:[clip-path:polygon(22%_0,100%_0,100%_100%,0_100%)]">
        {lesson.thumbId && !course.coverId ? (
          <img src={fileUrl(lesson.thumbId)} alt="" className="size-full object-cover" />
        ) : (
          <Cover
            id={course.id}
            color={course.color}
            coverId={course.coverId}
            className="size-full"
          />
        )}
      </div>
      <div className="relative flex flex-col justify-center p-6 sm:p-8 md:min-h-[380px] md:w-[47%] md:p-10">
        <h1 className="font-display text-3xl leading-[1.12] font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
          {course.title}
        </h1>
        <p className="mt-3 line-clamp-3 max-w-md text-[15px] leading-6 text-white/80">
          {started
            ? `Up next: ${lesson.title}${left > 30 ? `, ${duration(left)} left` : ''}`
            : course.summary ||
              `${count(course.lessons.length, 'lesson')}. Start with “${lesson.title}”.`}
        </p>
        <Link
          to={`/c/${course.id}/l/${lesson.id}`}
          state={{ play: true }}
          className="mt-7 inline-flex h-12 items-center gap-2.5 self-start rounded-2xl bg-white px-6 text-[15px] font-semibold text-[#121212] transition hover:bg-white/85 focus-visible:outline-white"
        >
          <Play className="size-[18px] fill-current" />
          {started ? 'Continue' : 'Start course'}
        </Link>
        {started && (
          <div className="mt-8 max-w-xs">
            <Bars done={course.lessons.map((l) => l.completed)} className="h-2" />
            <p className="mt-2.5 text-[13px] text-white/80">
              {finished} of {count(course.lessons.length, 'lesson')} finished
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function CourseCard({ course }: { course: AcademyCourseCardDto }) {
  const state = stateOf(course);
  const seconds = totalSeconds(course.lessons);
  return (
    <Link to={`/c/${course.id}`} className="group flex flex-col rounded-2xl outline-offset-4">
      <div className="relative overflow-hidden rounded-2xl ring-1 ring-ink/5">
        <Cover
          id={course.id}
          color={course.color}
          coverId={course.coverId}
          className="aspect-video w-full transition duration-500 ease-out group-hover:scale-[1.035]"
        />
        {state === 'finished' && (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-xs font-semibold text-[#16794c]">
            <Check className="size-3.5" strokeWidth={3} /> Finished
          </span>
        )}
      </div>
      <h3 className="mt-3.5 font-display text-[17px] leading-6 font-semibold tracking-[-0.02em]">
        {course.title}
      </h3>
      {course.summary && (
        <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted">{course.summary}</p>
      )}
      <div className="mt-auto pt-3">
        {state === 'started' && (
          <Bars done={course.lessons.map((l) => l.completed)} className="mb-2.5 text-accent" />
        )}
        <p className="text-[13px] text-muted">
          {count(course.lessons.length, 'lesson')}
          {seconds ? `, ${duration(seconds)}` : ''}
        </p>
      </div>
    </Link>
  );
}

const states: { id: CourseState | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'started', label: 'In progress' },
  { id: 'new', label: 'Not started' },
  { id: 'finished', label: 'Finished' },
];

const chip = (on: boolean) =>
  cn(
    'h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition',
    on ? 'bg-ink text-canvas' : 'text-muted ring-1 ring-line ring-inset hover:text-ink',
  );

export function LibraryPage() {
  const me = useMe().data!;
  const manager = useIsManager();
  const query = useCourses();
  const [state, setState] = useState<CourseState | 'all'>('all');
  const [category, setCategory] = useState('');

  if (query.isPending)
    return (
      <main className="mx-auto w-full max-w-[1480px] flex-1 animate-pulse px-4 py-6 sm:px-6">
        <div className="h-[380px] rounded-3xl bg-sunken" />
        <div className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-video rounded-2xl bg-sunken" />
          ))}
        </div>
      </main>
    );

  // Drafts are in the Studio.
  const courses = (query.data ?? []).filter((c) => c.status === 'published');
  const recent = courses
    .filter((c) => stateOf(c) === 'started')
    .sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''));
  const hero = recent[0] ?? courses.find((c) => stateOf(c) === 'new');
  const categories = [...new Set(courses.map((c) => c.category).filter(Boolean))].sort();
  const shown = courses.filter(
    (c) => (state === 'all' || stateOf(c) === state) && (!category || c.category === category),
  );

  if (query.isError && !query.data)
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16">
        <Empty
          title="The library didn’t load"
          text="Check your internet connection, then try again."
        >
          <Button onClick={() => void query.refetch()}>Try again</Button>
        </Empty>
      </main>
    );

  if (!courses.length)
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16">
        {manager ? (
          <Empty
            title="Publish your first course"
            text="Make a course in the Studio: drop in your videos, PDFs and audio, then publish it. Your team sees it here."
          >
            <Link to="/studio" className={buttonClass()}>
              Open the Studio
            </Link>
          </Empty>
        ) : (
          <Empty
            title={`Nothing here yet, ${me.name.split(' ')[0]}`}
            text="Courses show up here as soon as they’re published."
          />
        )}
      </main>
    );

  return (
    <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-5 pb-20 sm:px-6 sm:py-6">
      {hero && <Hero course={hero} />}

      <div className={cn('flex flex-wrap items-center gap-x-6 gap-y-4', hero && 'mt-12')}>
        <h2 className="font-display text-2xl font-semibold tracking-[-0.03em]">Courses</h2>
        {courses.length > 1 && (
          <div className="scrollbar-thin -mx-4 flex max-w-[100vw] items-center gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
            {states.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={state === s.id}
                onClick={() => setState(s.id)}
                className={chip(state === s.id)}
              >
                {s.label}
              </button>
            ))}
            {categories.length > 0 && (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Category"
                className="h-9 shrink-0 rounded-full bg-surface px-3 text-sm font-medium ring-1 ring-line ring-inset"
              >
                <option value="">Every category</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {shown.length ? (
        <div className="mt-6 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {shown.map((c) => (
            <CourseCard key={c.id} course={c} />
          ))}
        </div>
      ) : (
        <div className="py-16 text-center">
          <p className="text-sm text-muted">No courses match these filters.</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => {
              setState('all');
              setCategory('');
            }}
          >
            Show all courses
          </Button>
        </div>
      )}
    </main>
  );
}
