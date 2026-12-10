import { useEffect, useState } from 'react';
import {
  closestCenter,
  closestCorners,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Check, CloudOff, Eye, ImagePlus, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  ACADEMY_FILE_MAX_BYTES,
  academyColors,
  type AcademyCourseDto,
  type AcademyCourseStatus,
  type AcademyLesson,
  type AcademySection,
} from '@muvance/shared';
import { colorOf, Cover } from '@/components/Cover';
import { NotFound } from '@/components/Shell';
import { LessonSheet, MarkdownField } from '@/components/studio/LessonSheet';
import { SectionCard } from '@/components/studio/SectionCard';
import { api, errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/cn';
import { lessonsOf } from '@/lib/course';
import { byName, kindOf, shrinkImage, titleFrom } from '@/lib/media';
import { pickFiles } from '@/lib/pick-files';
import { useCourse, useCourses } from '@/lib/queries';
import { blankLesson, newId, useCourseDraft, type CourseDraft } from '@/lib/useCourseDraft';
import { useUploads } from '@/lib/useUploads';
import { Button, buttonClass, Confirm, Field, IconButton, Menu, MenuItem, Spinner } from '@/ui';
import { StatusBadge } from './StudioPage';

export function StudioCoursePage() {
  const { id = '' } = useParams();
  const query = useCourse(id);
  const client = useQueryClient();
  const [ready, setReady] = useState(false);
  // Always starts from the server's latest: editing an old copy would be refused on save.
  useEffect(() => {
    let left = false;
    void client
      .invalidateQueries({ queryKey: ['course', id] })
      .finally(() => !left && setReady(true));
    return () => {
      left = true;
    };
  }, [client, id]);
  if (query.isError && !query.data) return <NotFound what="course" />;
  if (!ready || !query.data)
    return (
      <main className="flex flex-1 items-center justify-center">
        <Spinner className="size-6 text-muted" />
      </main>
    );
  return <Editor key={id} course={query.data} />;
}

function SaveStatus({ draft }: { draft: CourseDraft }) {
  const { saveState, saveError, flush } = draft;
  if (saveState === 'error')
    return (
      <button
        type="button"
        onClick={() => void flush()}
        title={saveError}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-danger"
      >
        <CloudOff className="size-4" /> Not saved. Try again
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-muted" role="status">
      {saveState === 'saved' ? <Check className="size-4" /> : <Spinner className="size-3.5" />}
      {saveState === 'saved' ? 'Saved' : 'Saving'}
    </span>
  );
}

/** Over a section's own list while there's nothing closer (an empty section). */
const collision: CollisionDetection = (args) => {
  const hits = closestCorners(args);
  return hits.length ? hits : closestCenter(args);
};

function Editor({ course }: { course: AcademyCourseDto }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const fresh = Boolean((useLocation().state as { fresh?: boolean } | null)?.fresh);
  const draftState = useCourseDraft(course);
  const { draft, files, update, updateLesson, addFile, flush, keep, saveState } = draftState;
  const uploads = useUploads(course.id);
  const [status, setStatus] = useState(course.status);
  const [publishing, setPublishing] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'course' | AcademySection | null>(null);
  const categories = [
    ...new Set((useCourses().data ?? []).map((c) => c.category).filter(Boolean)),
  ].sort();

  const openLesson = lessonsOf(draft).find((l) => l.id === openId);
  const setSections = (change: (sections: AcademySection[]) => AcademySection[]) =>
    update((c) => ({ ...c, sections: change(c.sections) }));

  // Uploads stop when the Studio is closed, so ask first.
  const blocker = useBlocker(uploads.busy);
  useEffect(() => {
    if (!uploads.busy) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [uploads.busy]);

  /* Files ------------------------------------------------------------------------------ */

  const tooBig = (file: File) => {
    if (file.size > ACADEMY_FILE_MAX_BYTES) toast.error(`${file.name} is over 5 GB.`);
    else if (!file.size) toast.error(`${file.name} is empty, or a folder.`);
    else return false;
    return true;
  };

  const uploadLesson = (lessonId: string, file: File) =>
    uploads.add({
      key: lessonId,
      file,
      onRead: ({ durationSec, still }) => {
        if (still) addFile(still);
        updateLesson(lessonId, () => ({ durationSec, thumbId: still?.id ?? null }));
      },
      onDone: (stored) => {
        addFile(stored);
        updateLesson(lessonId, () => ({ fileId: stored.id }));
      },
    });

  const addFiles = (sectionId: string, chosen: File[]) => {
    const good = chosen.filter((f) => !tooBig(f)).sort(byName);
    if (!good.length) return;
    const made = good.map((file) => ({
      file,
      lesson: blankLesson({ kind: kindOf(file), title: titleFrom(file.name) }),
    }));
    setSections((all) =>
      all.map((s) =>
        s.id === sectionId ? { ...s, lessons: [...s.lessons, ...made.map((m) => m.lesson)] } : s,
      ),
    );
    for (const m of made) uploadLesson(m.lesson.id, m.file);
  };

  const attach = (lessonId: string, chosen: File[]) => {
    for (const file of chosen.filter((f) => !tooBig(f)))
      uploads.add({
        key: `${lessonId}:${newId()}`,
        file,
        onDone: (stored) => {
          addFile(stored);
          updateLesson(lessonId, (l) => ({
            attachmentIds: [...l.attachmentIds, stored.id].slice(0, 30),
          }));
        },
      });
  };

  const chooseCover = async () => {
    const [picture] = await pickFiles({ accept: 'image/*' });
    if (!picture) return;
    try {
      const small = new File([await shrinkImage(picture)], 'cover.jpg', { type: 'image/jpeg' });
      uploads.add({
        key: 'cover',
        file: small,
        onDone: (stored) => {
          addFile(stored);
          update((c) => ({ ...c, coverId: stored.id }));
        },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  /* Lessons and sections --------------------------------------------------------------- */

  const addLesson = (sectionId: string, kind: 'link' | 'text') => {
    const lesson = blankLesson({ kind });
    setSections((all) =>
      all.map((s) => (s.id === sectionId ? { ...s, lessons: [...s.lessons, lesson] } : s)),
    );
    setOpenId(lesson.id);
  };

  const deleteLesson = (lessonId: string) => {
    const section = draft.sections.find((s) => s.lessons.some((l) => l.id === lessonId));
    if (!section) return;
    const index = section.lessons.findIndex((l) => l.id === lessonId);
    const lesson = section.lessons[index]!;
    setOpenId(null);
    for (const key of Object.keys(uploads.uploads))
      if (key === lessonId || key.startsWith(`${lessonId}:`)) uploads.cancel(key);
    setSections((all) =>
      all.map((s) => ({ ...s, lessons: s.lessons.filter((l) => l.id !== lessonId) })),
    );
    toast(`Deleted “${lesson.title || 'Untitled lesson'}”`, {
      action: {
        label: 'Undo',
        onClick: () =>
          setSections((all) => {
            const home = all.some((s) => s.id === section.id) ? section.id : all[0]?.id;
            return all.map((s) =>
              s.id === home ? { ...s, lessons: s.lessons.toSpliced(index, 0, lesson) } : s,
            );
          }),
      },
    });
  };

  const deleteSection = (section: AcademySection) => {
    for (const l of section.lessons)
      for (const key of Object.keys(uploads.uploads))
        if (key === l.id || key.startsWith(`${l.id}:`)) uploads.cancel(key);
    setSections((all) => all.filter((s) => s.id !== section.id));
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const sectionOf = (sections: AcademySection[], id: string) =>
    sections.find((s) => s.id === id || s.lessons.some((l) => l.id === id));

  // Dragged over another section: it moves there at once, so the list makes room.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const [from, to] = [String(active.id), String(over.id)];
    const source = sectionOf(draft.sections, from);
    const target = sectionOf(draft.sections, to);
    if (!source || !target || source.id === target.id) return;
    const lesson = source.lessons.find((l) => l.id === from)!;
    const at = target.lessons.findIndex((l) => l.id === to);
    setSections((all) =>
      all.map((s) =>
        s.id === source.id
          ? { ...s, lessons: s.lessons.filter((l) => l.id !== from) }
          : s.id === target.id
            ? { ...s, lessons: s.lessons.toSpliced(at < 0 ? s.lessons.length : at, 0, lesson) }
            : s,
      ),
    );
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const section = sectionOf(draft.sections, String(active.id));
    if (!section) return;
    const from = section.lessons.findIndex((l) => l.id === active.id);
    const to = section.lessons.findIndex((l) => l.id === over.id);
    if (from < 0 || to < 0) return;
    setSections((all) =>
      all.map((s) => (s.id === section.id ? { ...s, lessons: arrayMove(s.lessons, from, to) } : s)),
    );
  };

  /* Publishing ------------------------------------------------------------------------- */

  const unfinished = (l: AcademyLesson) =>
    l.kind === 'text' ? !l.body.trim() : l.kind === 'link' ? !l.url.trim() : !l.fileId;

  const changeStatus = async (next: AcademyCourseStatus) => {
    if (next === 'published') {
      const lessons = lessonsOf(draft);
      if (!lessons.length) return void toast.error('Add at least one lesson before publishing.');
      if (uploads.busy) return void toast.error('Wait for the uploads to finish, then publish.');
      const empty = lessons.find(unfinished);
      if (empty) {
        toast.error(`“${empty.title || 'Untitled lesson'}” is still empty.`);
        setOpenId(empty.id);
        return;
      }
    }
    setPublishing(true);
    try {
      if (!(await flush())) throw new Error('Your last changes aren’t saved yet. Try again.');
      const saved = await api.post<AcademyCourseDto>(`/academy/courses/${course.id}/status`, {
        status: next,
      });
      keep(saved);
      setStatus(saved.status);
      toast.success(
        next === 'published'
          ? 'Published. Your team can see it now.'
          : 'Hidden. Only owners and admins can see it.',
      );
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setPublishing(false);
  };

  const deleteCourse = async () => {
    try {
      await api.delete(`/academy/courses/${course.id}`);
      for (const key of Object.keys(uploads.uploads)) uploads.cancel(key);
      client.removeQueries({ queryKey: ['course', course.id] });
      void client.invalidateQueries({ queryKey: ['courses'] });
      toast(`Deleted “${draft.title}”`);
      void navigate('/studio', { replace: true });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const published = status === 'published';
  const cover = uploads.uploads.cover;

  return (
    <main
      className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 pb-28 sm:px-6"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={(e) => {
        // Missed a section: the last one takes them (and the browser doesn't open the file).
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        addFiles(draft.sections.at(-1)!.id, [...e.dataTransfer.files]);
      }}
    >
      <title>{`${draft.title || 'Untitled course'} · Studio`}</title>
      <div className="sticky top-14 z-20 -mx-4 flex items-center gap-3 bg-canvas/90 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6">
        <Link to="/studio" className="text-sm text-muted hover:text-ink">
          Studio
        </Link>
        <span className="max-sm:hidden">
          <StatusBadge published={published} />
        </span>
        <SaveStatus draft={draftState} />
        <span className="flex-1" />
        <Link
          to={`/c/${course.id}`}
          className={buttonClass('ghost', 'max-sm:w-10 max-sm:px-0')}
          aria-label="Preview"
        >
          <Eye /> <span className="max-sm:hidden">Preview</span>
        </Link>
        {published ? (
          <Button
            variant="outline"
            disabled={publishing}
            onClick={() => void changeStatus('draft')}
          >
            Unpublish
          </Button>
        ) : (
          <Button
            variant="accent"
            disabled={publishing}
            onClick={() => void changeStatus('published')}
          >
            {publishing && <Spinner />} Publish
          </Button>
        )}
        <Menu
          button={(_o, toggle) => (
            <IconButton label="Course options" onClick={toggle}>
              <MoreHorizontal />
            </IconButton>
          )}
        >
          {(close) => (
            <MenuItem
              icon={<Trash2 />}
              danger
              onClick={() => {
                close();
                setConfirm('course');
              }}
            >
              Delete course
            </MenuItem>
          )}
        </Menu>
      </div>

      {saveState === 'conflict' && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">
          <span>
            Someone else changed this course, or it’s open in another tab. Reload to get the latest
            version; changes you just made here aren’t saved.
          </span>
          <Button className="h-9" onClick={() => void navigate(0)}>
            Reload
          </Button>
        </div>
      )}

      <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          <textarea
            value={draft.title === 'Untitled course' ? '' : draft.title}
            autoFocus={fresh}
            onChange={(e) =>
              update((c) => ({ ...c, title: e.target.value.replace(/\s*\n\s*/g, ' ') }))
            }
            rows={1}
            maxLength={200}
            aria-label="Course title"
            placeholder="Untitled course"
            className="field-sizing-content w-full resize-none bg-transparent font-display text-3xl leading-tight font-semibold tracking-[-0.03em] outline-none placeholder:text-muted/50 sm:text-4xl"
          />
          <textarea
            value={draft.summary}
            onChange={(e) => update((c) => ({ ...c, summary: e.target.value }))}
            rows={1}
            maxLength={400}
            aria-label="Short summary"
            placeholder="One or two lines on what people will learn"
            className="mt-2 field-sizing-content w-full resize-none bg-transparent text-[15px] leading-7 text-muted outline-none placeholder:text-muted/60 focus:text-ink"
          />

          <DndContext
            sensors={sensors}
            collisionDetection={collision}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
          >
            <div className="mt-6 space-y-4">
              {draft.sections.map((section, i) => (
                <SectionCard
                  key={section.id}
                  section={section}
                  files={files}
                  uploads={uploads}
                  first={i === 0}
                  last={i === draft.sections.length - 1}
                  only={draft.sections.length === 1}
                  onRename={(title) =>
                    setSections((all) =>
                      all.map((s) => (s.id === section.id ? { ...s, title } : s)),
                    )
                  }
                  onMove={(step) => setSections((all) => arrayMove(all, i, i + step))}
                  onDelete={() =>
                    section.lessons.length ? setConfirm(section) : deleteSection(section)
                  }
                  onFiles={(chosen) => addFiles(section.id, chosen)}
                  onAdd={(kind) => addLesson(section.id, kind)}
                  onOpenLesson={setOpenId}
                  onDeleteLesson={deleteLesson}
                />
              ))}
            </div>
          </DndContext>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() =>
              setSections((all) => [
                ...all,
                { id: newId(), title: `Section ${all.length + 1}`, lessons: [] },
              ])
            }
          >
            <Plus /> Add a section
          </Button>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-32">
          <div>
            <span className="mb-1.5 block text-[13px] font-medium">Cover</span>
            <Cover
              id={course.id}
              color={draft.color}
              coverId={draft.coverId}
              className="aspect-video w-full rounded-2xl"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="soft"
                className="h-9"
                disabled={Boolean(cover)}
                onClick={() => void chooseCover()}
              >
                {cover ? <Spinner /> : <ImagePlus />}
                {draft.coverId ? 'Change picture' : 'Use a picture'}
              </Button>
              {draft.coverId && (
                <Button
                  variant="ghost"
                  className="h-9"
                  onClick={() => update((c) => ({ ...c, coverId: null }))}
                >
                  Remove
                </Button>
              )}
            </div>
            <div className="mt-4 flex gap-2.5" role="radiogroup" aria-label="Colour">
              {academyColors.map((color) => (
                <button
                  key={color}
                  type="button"
                  role="radio"
                  aria-checked={draft.color === color}
                  aria-label={color}
                  title={color}
                  onClick={() => update((c) => ({ ...c, color }))}
                  className={cn(
                    'size-7 rounded-full ring-offset-2 ring-offset-canvas transition',
                    draft.color === color && 'ring-2 ring-ink',
                  )}
                  style={{ backgroundColor: colorOf(color) }}
                />
              ))}
            </div>
          </div>
          <Field label="Category" hint="Groups courses in the library, like Sales or Design.">
            <input
              value={draft.category}
              onChange={(e) => update((c) => ({ ...c, category: e.target.value }))}
              list="academy-categories"
              maxLength={60}
              placeholder="None"
              className="field bg-surface"
            />
            <datalist id="academy-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <MarkdownField
            label="Description"
            value={draft.description}
            onChange={(description) => update((c) => ({ ...c, description }))}
            rows={6}
            max={20_000}
            placeholder="Who it’s for, and what they’ll be able to do afterwards"
          />
        </aside>
      </div>

      {openLesson && (
        <LessonSheet
          lesson={openLesson}
          files={files}
          uploads={uploads}
          onChange={(change) => updateLesson(openLesson.id, () => change)}
          onReplace={(file) => {
            if (tooBig(file)) return;
            updateLesson(openLesson.id, () => ({ kind: kindOf(file), fileId: null }));
            uploadLesson(openLesson.id, file);
          }}
          onAttach={(chosen) => attach(openLesson.id, chosen)}
          onDelete={() => deleteLesson(openLesson.id)}
          onClose={() => setOpenId(null)}
        />
      )}

      {confirm === 'course' && (
        <Confirm
          title="Delete this course?"
          text="Its lessons and files, and everyone’s progress and notes in it, are deleted for good. To only hide it from the team, unpublish it instead."
          action="Delete course"
          onConfirm={() => void deleteCourse()}
          onClose={() => setConfirm(null)}
        />
      )}
      {confirm && confirm !== 'course' && (
        <Confirm
          title={`Delete “${confirm.title || 'Untitled section'}”?`}
          text={`The ${confirm.lessons.length === 1 ? 'lesson' : `${confirm.lessons.length} lessons`} in it will be deleted too.`}
          action="Delete section"
          onConfirm={() => deleteSection(confirm)}
          onClose={() => setConfirm(null)}
        />
      )}
      {blocker.state === 'blocked' && (
        <Confirm
          title="Files are still uploading"
          text="Leaving this page stops them. Choose the same file again later and it carries on from where it stopped."
          action="Leave and stop uploads"
          onConfirm={() => blocker.proceed()}
          onClose={() => blocker.reset()}
        />
      )}
    </main>
  );
}
