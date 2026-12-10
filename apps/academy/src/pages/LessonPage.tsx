import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Download, ExternalLink, ListVideo } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { AcademyCourseDto, AcademyFileDto, AcademyLesson } from '@muvance/shared';
import { AudioPlayer } from '@/components/AudioPlayer';
import { Bars } from '@/components/Bars';
import { Curriculum } from '@/components/Curriculum';
import { Notes } from '@/components/Notes';
import { NotFound } from '@/components/Shell';
import type { PlayerHandle } from '@/components/useMedia';
import { VideoPlayer } from '@/components/VideoPlayer';
import { cn } from '@/lib/cn';
import { lessonsOf, startAt } from '@/lib/course';
import { embedUrl, hostOf } from '@/lib/embed';
import { bytes, count } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { downloadUrl, fileUrl, useCourse, useNotes, useSaveProgress } from '@/lib/queries';
import { Button, buttonClass, Dialog, Sheet, Spinner } from '@/ui';

// PDF.js is big: only fetched when someone opens a PDF.
const PdfReader = lazy(() =>
  import('@/components/PdfReader').then((m) => ({ default: m.PdfReader })),
);

export function LessonPage() {
  const { id = '', lessonId = '' } = useParams();
  const query = useCourse(id);
  const course = query.data;
  const lesson = course && lessonsOf(course).find((l) => l.id === lessonId);
  if (!course && !query.isError)
    return (
      <main className="flex flex-1 items-center justify-center">
        <Spinner className="size-6 text-muted" />
      </main>
    );
  if (!course || !lesson) return <NotFound what="lesson" />;
  return <Lesson key={lesson.id} course={course} lesson={lesson} />;
}

function FileCard({ file, big }: { file: AcademyFileDto; big?: boolean }) {
  return (
    <a
      href={downloadUrl(file.id)}
      className={cn(
        'group flex items-center gap-4 rounded-2xl bg-surface p-4 ring-1 ring-line transition hover:ring-ink/30',
        big && 'sm:p-6',
      )}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
        <Download className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{file.name}</span>
        <span className="block text-[13px] text-muted">Download, {bytes(file.size)}</span>
      </span>
    </a>
  );
}

function Missing() {
  return (
    <div className="flex aspect-video max-h-[50vh] w-full items-center justify-center bg-sunken p-6 text-center text-sm text-muted sm:rounded-2xl">
      This lesson’s file hasn’t been added yet.
    </div>
  );
}

type Tab = 'about' | 'notes' | 'files';

function Lesson({ course, lesson }: { course: AcademyCourseDto; lesson: AcademyLesson }) {
  const navigate = useNavigate();
  const play = Boolean((useLocation().state as { play?: boolean } | null)?.play);
  const saveProgress = useSaveProgress(course.id);
  const player = useRef<PlayerHandle>(null);
  const [listOpen, setListOpen] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  /** This lesson was the last one left. */
  const courseDone = useRef(false);

  const lessons = lessonsOf(course);
  const at = lessons.findIndex((l) => l.id === lesson.id);
  const previous = lessons[at - 1];
  const next = lessons[at + 1];
  const progress = course.progress[lesson.id];
  const completed = progress?.completed ?? false;
  // Where it was when opened: saving the position while playing mustn't move the player.
  const [start] = useState(() => startAt(progress?.position ?? 0, lesson.durationSec));

  const file = lesson.fileId ? course.files[lesson.fileId.toLowerCase()] : undefined;
  const attachments = lesson.attachmentIds.flatMap((a) => course.files[a.toLowerCase()] ?? []);
  const embed = lesson.kind === 'link' ? embedUrl(lesson.url) : null;

  const notes = (useNotes(course.id).data ?? []).filter((n) => n.lessonId === lesson.id);
  const marks = notes.flatMap((n) => n.at ?? []);
  const about = lesson.kind !== 'text' && lesson.body.trim() !== '';
  const [tab, setTab] = useState<Tab>(about ? 'about' : attachments.length ? 'files' : 'notes');
  const tabs: { id: Tab; label: string }[] = [
    ...(about ? [{ id: 'about' as const, label: 'About' }] : []),
    { id: 'notes', label: notes.length ? `Notes (${notes.length})` : 'Notes' },
    ...(attachments.length
      ? [{ id: 'files' as const, label: `Downloads (${attachments.length})` }]
      : []),
  ];

  // Opening a lesson makes it the one to continue with.
  useEffect(() => {
    void saveProgress({ lessonId: lesson.id });
  }, [saveProgress, lesson.id]);

  const open = useCallback(
    (to: AcademyLesson) => void navigate(`/c/${course.id}/l/${to.id}`, { state: { play: true } }),
    [navigate, course.id],
  );

  const finish = (done: boolean) => {
    if (done === completed) return;
    const last = lessons.every((l) => l.id === lesson.id || course.progress[l.id]?.completed);
    void saveProgress({ lessonId: lesson.id, completed: done });
    courseDone.current = done && last;
  };

  const celebrateIfDone = () => {
    if (!courseDone.current) return;
    courseDone.current = false;
    if (document.fullscreenElement) void document.exitFullscreen();
    setCelebrate(true);
  };

  const savePosition = (position: number) =>
    void saveProgress({ lessonId: lesson.id, position: Math.floor(position) });

  const stage = () => {
    const shared = {
      title: lesson.title,
      start,
      length: lesson.durationSec,
      autoPlay: play,
      marks,
      onSave: savePosition,
      // Counts as finished a little before the end; the congratulations wait for the end.
      onWatched: () => finish(true),
      onEnd: celebrateIfDone,
      handle: player,
    };
    if (lesson.kind === 'video' && file)
      return (
        <VideoPlayer
          {...shared}
          src={fileUrl(file.id)}
          poster={lesson.thumbId && fileUrl(lesson.thumbId)}
          course={course.title}
          next={next && !celebrate ? { title: next.title, go: () => open(next) } : null}
        />
      );
    if (lesson.kind === 'audio' && file)
      return <AudioPlayer {...shared} src={fileUrl(file.id)} course={course} peaks={file.peaks} />;
    if (lesson.kind === 'pdf' && file)
      return (
        <Suspense
          fallback={
            <div className="flex h-[calc(100dvh-11rem)] items-center justify-center bg-sunken sm:rounded-2xl">
              <Spinner className="size-6 text-muted" />
            </div>
          }
        >
          <PdfReader
            src={fileUrl(file.id)}
            downloadHref={downloadUrl(file.id)}
            start={completed ? 1 : start || 1}
            onPage={savePosition}
            onFinished={() => {
              finish(true);
              celebrateIfDone();
            }}
            handle={player}
          />
        </Suspense>
      );
    if (lesson.kind === 'file' && file)
      return (
        <div className="px-4 sm:px-0">
          <FileCard file={file} big />
        </div>
      );
    if (embed)
      return (
        <iframe
          src={embed}
          title={lesson.title}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className={cn(
            'w-full border-0 bg-sunken sm:rounded-2xl',
            /docs\.google\.com|drive\.google\.com/.test(embed)
              ? 'h-[calc(100dvh-13rem)] min-h-[420px]'
              : 'aspect-video max-h-[calc(100dvh-13rem)]',
          )}
        />
      );
    if (lesson.kind === 'link' && lesson.url)
      return (
        <div className="flex flex-col items-start gap-5 bg-surface p-6 ring-1 ring-line sm:rounded-2xl sm:p-8">
          <p className="text-[15px] leading-7">
            This lesson is on <span className="font-semibold">{hostOf(lesson.url)}</span>. It opens
            in a new tab; come back here to mark it finished.
          </p>
          <a
            href={lesson.url}
            target="_blank"
            rel="noreferrer"
            className={buttonClass('accent', 'h-11')}
          >
            <ExternalLink /> Open the lesson
          </a>
        </div>
      );
    if (lesson.kind === 'text')
      return (
        <article className="bg-surface px-5 py-8 ring-1 ring-line sm:rounded-2xl sm:px-12 sm:py-12">
          <div className="mx-auto max-w-[68ch]">
            <h1 className="mb-6 font-display text-3xl leading-tight font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
              {lesson.title}
            </h1>
            <Markdown text={lesson.body} />
          </div>
        </article>
      );
    return <Missing />;
  };

  // Nothing plays to the end in these, so going on is what finishes them.
  const byHand = ['text', 'link', 'file'].includes(lesson.kind);
  const finished = lessons.filter((l) => course.progress[l.id]?.completed).length;

  return (
    <main className="mx-auto grid w-full max-w-[1680px] flex-1 items-start lg:grid-cols-[minmax(0,1fr)_360px]">
      <title>{`${lesson.title} · ${course.title}`}</title>
      <div className="min-w-0 pb-20 sm:p-5 lg:pr-2">
        {stage()}

        <div className="px-4 pt-5 sm:px-1">
          <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
            <div className="min-w-0 flex-1 basis-72">
              <Link
                to={`/c/${course.id}`}
                className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
              >
                {course.title}
              </Link>
              {/* Articles and audio show their title above. */}
              {lesson.kind !== 'text' && !(lesson.kind === 'audio' && file) && (
                <h1 className="mt-1 font-display text-2xl leading-8 font-semibold tracking-[-0.03em]">
                  {lesson.title}
                </h1>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="lg:hidden"
                onClick={() => setListOpen(true)}
                aria-label="All lessons"
              >
                <ListVideo /> {at + 1} of {lessons.length}
              </Button>
              {previous && (
                <Button
                  variant="outline"
                  className="w-10 px-0"
                  aria-label={`Previous lesson: ${previous.title}`}
                  title={previous.title}
                  onClick={() => open(previous)}
                >
                  <ArrowLeft />
                </Button>
              )}
              {(completed || !byHand || !next) && (
                <Button
                  variant={completed ? 'soft' : next ? 'outline' : 'primary'}
                  aria-pressed={completed}
                  onClick={() => {
                    finish(!completed);
                    celebrateIfDone();
                  }}
                  className={cn(completed && 'bg-good-soft text-good hover:bg-good-soft')}
                >
                  <Check /> {completed ? 'Finished' : 'Mark finished'}
                </Button>
              )}
              {next && (
                <Button
                  className="max-sm:grow"
                  title={next.title}
                  onClick={() => {
                    if (byHand) finish(true);
                    open(next);
                  }}
                >
                  {byHand && !completed ? 'Finish and go on' : 'Next lesson'} <ArrowRight />
                </Button>
              )}
            </div>
          </div>

          <div role="tablist" className="mt-6 flex gap-6 border-b border-line">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  '-mb-px border-b-2 border-transparent py-2.5 text-sm font-medium text-muted hover:text-ink',
                  tab === t.id && 'border-ink text-ink',
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="pt-5">
            {tab === 'about' && (
              <div className="max-w-[70ch]">
                <Markdown text={lesson.body} />
              </div>
            )}
            {tab === 'notes' && (
              <Notes
                courseId={course.id}
                lessonId={lesson.id}
                kind={lesson.kind}
                getTime={() => (player.current ? Math.floor(player.current.time()) : null)}
                onSeek={(to) => {
                  player.current?.seek(to);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}
            {tab === 'files' && (
              <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
                {attachments.map((a) => (
                  <FileCard key={a.id} file={a} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <aside
        data-follow
        className="scrollbar-thin sticky top-14 hidden max-h-[calc(100dvh-3.5rem)] overflow-y-auto px-3 py-5 lg:block"
      >
        <div className="mb-5 px-3">
          <Bars
            done={lessons.map((l) => course.progress[l.id]?.completed ?? false)}
            className="h-2 text-accent"
          />
          <p className="mt-2.5 text-[13px] text-muted">
            {finished} of {count(lessons.length, 'lesson')} finished
          </p>
        </div>
        <Curriculum course={course} currentId={lesson.id} />
      </aside>

      {listOpen && (
        <Sheet title={course.title} onClose={() => setListOpen(false)}>
          <div className="-mx-3" onClick={() => setListOpen(false)}>
            <Curriculum course={course} currentId={lesson.id} />
          </div>
        </Sheet>
      )}

      {celebrate && (
        <Dialog label="Course finished" onClose={() => setCelebrate(false)} className="p-8">
          <Bars done={lessons.map(() => true)} className="h-3 text-accent" />
          <h2 className="mt-7 font-display text-2xl font-semibold tracking-[-0.03em]">
            You finished the course
          </h2>
          <p className="mt-2 text-[15px] leading-7 text-muted">
            That’s every lesson of {course.title}. You can come back to it, and to your notes,
            whenever you like.
          </p>
          <div className="mt-7 flex flex-wrap gap-2">
            <Link to="/" className={buttonClass('primary')}>
              Choose another course
            </Link>
            <Button variant="ghost" onClick={() => setCelebrate(false)}>
              Stay here
            </Button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
