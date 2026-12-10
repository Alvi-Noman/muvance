import { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Link2,
  MoreHorizontal,
  Newspaper,
  Paperclip,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AcademyFileDto, AcademyLesson, AcademySection } from '@muvance/shared';
import { academyLessonKindLabels } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { hostOf } from '@/lib/embed';
import { bytes, duration } from '@/lib/format';
import { pickFiles } from '@/lib/pick-files';
import { fileUrl } from '@/lib/queries';
import type { Uploads } from '@/lib/useUploads';
import { IconButton, Menu, MenuItem } from '@/ui';
import { KindIcon } from '../KindIcon';
import { UploadLine } from './UploadLine';

function detail(lesson: AcademyLesson, file: AcademyFileDto | undefined) {
  if (lesson.kind === 'link') return lesson.url ? hostOf(lesson.url) : 'No link yet';
  if (lesson.kind === 'text') {
    const words = lesson.body.trim().split(/\s+/).filter(Boolean).length;
    return words ? `Article, ${words} words` : 'Empty article';
  }
  if (!file) return 'No file yet';
  return [
    academyLessonKindLabels[lesson.kind],
    lesson.durationSec ? duration(lesson.durationSec) : null,
    bytes(file.size),
  ]
    .filter(Boolean)
    .join(', ');
}

export function LessonRow({
  lesson,
  file,
  uploads,
  onOpen,
  onDelete,
}: {
  lesson: AcademyLesson;
  file: AcademyFileDto | undefined;
  uploads: Uploads;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: lesson.id,
  });
  const upload = uploads.uploads[lesson.id];
  return (
    <li
      ref={setNodeRef}
      data-testid="studio-lesson"
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'group flex items-center gap-1 rounded-xl bg-surface pr-1 hover:bg-sunken/60 sm:pr-2',
        isDragging && 'relative z-10 bg-surface shadow-xl ring-1 ring-line',
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Move ${lesson.title || 'lesson'}`}
        className="flex h-14 w-8 shrink-0 touch-none items-center justify-center rounded-lg text-muted/60 hover:text-ink"
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      >
        <GripVertical className="size-4" />
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-3 py-2">
        <button type="button" onClick={onOpen} tabIndex={-1} aria-hidden className="shrink-0">
          {lesson.thumbId ? (
            <img
              src={fileUrl(lesson.thumbId)}
              alt=""
              className="h-10 w-[70px] rounded-lg bg-sunken object-cover"
            />
          ) : (
            <span className="flex h-10 w-[70px] items-center justify-center rounded-lg bg-sunken text-muted">
              <KindIcon kind={lesson.kind} className="size-[18px]" />
            </span>
          )}
        </button>
        <span className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpen}
            className="block max-w-full truncate rounded text-left text-sm font-medium hover:underline hover:underline-offset-4"
          >
            {lesson.title || 'Untitled lesson'}
          </button>
          {upload ? (
            <UploadLine uploadKey={lesson.id} upload={upload} uploads={uploads} />
          ) : (
            <span className="flex items-center gap-2 text-xs leading-5 text-muted">
              <span className="truncate">{detail(lesson, file)}</span>
              {lesson.attachmentIds.length > 0 && (
                <span className="inline-flex items-center gap-0.5">
                  <Paperclip className="size-3" /> {lesson.attachmentIds.length}
                </span>
              )}
            </span>
          )}
        </span>
      </div>
      <IconButton
        label="Delete lesson"
        onClick={onDelete}
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 [&>svg]:size-4"
      >
        <Trash2 />
      </IconButton>
    </li>
  );
}

export function SectionCard({
  section,
  files,
  uploads,
  first,
  last,
  only,
  onRename,
  onMove,
  onDelete,
  onFiles,
  onAdd,
  onOpenLesson,
  onDeleteLesson,
}: {
  section: AcademySection;
  files: Record<string, AcademyFileDto>;
  uploads: Uploads;
  first: boolean;
  last: boolean;
  only: boolean;
  onRename: (title: string) => void;
  onMove: (step: -1 | 1) => void;
  onDelete: () => void;
  onFiles: (files: File[]) => void;
  onAdd: (kind: 'link' | 'text') => void;
  onOpenLesson: (id: string) => void;
  onDeleteLesson: (id: string) => void;
}) {
  const { setNodeRef } = useDroppable({ id: section.id });
  const [over, setOver] = useState(false);
  const choose = () => void pickFiles({ multiple: true }).then(onFiles);
  const add =
    'inline-flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-muted transition hover:bg-sunken hover:text-ink [&>svg]:size-4';

  return (
    <section
      data-testid="studio-section"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        onFiles([...e.dataTransfer.files]);
      }}
      className={cn(
        'rounded-2xl bg-surface p-2 ring-1 ring-line transition sm:p-3',
        over && 'ring-2 ring-accent',
      )}
    >
      <div className="flex items-center gap-1 pl-2">
        <input
          value={section.title}
          onChange={(e) => onRename(e.target.value)}
          maxLength={200}
          aria-label="Section title"
          placeholder="Section title"
          className="h-10 min-w-0 flex-1 rounded-lg bg-transparent font-display text-[15px] font-semibold tracking-tight outline-none placeholder:text-muted/60"
        />
        <Menu
          button={(_o, toggle) => (
            <IconButton label="Section options" onClick={toggle}>
              <MoreHorizontal />
            </IconButton>
          )}
        >
          {(close) => {
            const then = (run: () => void) => () => {
              close();
              run();
            };
            return (
              <>
                <MenuItem icon={<ArrowUp />} disabled={first} onClick={then(() => onMove(-1))}>
                  Move up
                </MenuItem>
                <MenuItem icon={<ArrowDown />} disabled={last} onClick={then(() => onMove(1))}>
                  Move down
                </MenuItem>
                <MenuItem icon={<Trash2 />} danger disabled={only} onClick={then(onDelete)}>
                  Delete section
                </MenuItem>
              </>
            );
          }}
        </Menu>
      </div>
      <SortableContext
        items={section.lessons.map((l) => l.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul ref={setNodeRef} className="min-h-2">
          {section.lessons.map((lesson) => (
            <LessonRow
              key={lesson.id}
              lesson={lesson}
              file={lesson.fileId ? files[lesson.fileId] : undefined}
              uploads={uploads}
              onOpen={() => onOpenLesson(lesson.id)}
              onDelete={() => onDeleteLesson(lesson.id)}
            />
          ))}
        </ul>
      </SortableContext>
      {!section.lessons.length && (
        <button
          type="button"
          onClick={choose}
          className={cn(
            'my-1 flex w-full flex-col items-center rounded-xl border border-dashed border-ink/25 px-6 py-10 text-center transition hover:border-accent hover:bg-accent-soft/50',
            over && 'border-accent bg-accent-soft/50',
          )}
        >
          <Upload className="size-6 text-muted" />
          <span className="mt-3 text-sm font-medium">Drop files here, or click to choose</span>
          <span className="mt-1 max-w-sm text-[13px] leading-5 text-muted">
            Videos, audio, PDFs or any file up to 5 GB. Each one becomes a lesson.
          </span>
        </button>
      )}
      <div className="mt-1 flex flex-wrap gap-1">
        <button type="button" className={add} onClick={choose}>
          <Upload /> Upload files
        </button>
        <button type="button" className={add} onClick={() => onAdd('link')}>
          <Link2 /> Add a link
        </button>
        <button type="button" className={add} onClick={() => onAdd('text')}>
          <Newspaper /> Write an article
        </button>
      </div>
    </section>
  );
}
