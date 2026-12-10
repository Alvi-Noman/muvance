import { useState } from 'react';
import { Eye, Paperclip, PenLine, Trash2, Upload, X } from 'lucide-react';
import { academyLessonKindLabels, type AcademyFileDto, type AcademyLesson } from '@muvance/shared';
import { embedUrl, hostOf } from '@/lib/embed';
import { bytes, duration } from '@/lib/format';
import { Markdown } from '@/lib/markdown';
import { pickFiles } from '@/lib/pick-files';
import { fileUrl } from '@/lib/queries';
import { isLink } from '@/lib/useCourseDraft';
import type { Uploads } from '@/lib/useUploads';
import { Button, Field, IconButton, Sheet } from '@/ui';
import { KindIcon } from '../KindIcon';
import { UploadLine } from './UploadLine';

/** A text box for articles and descriptions, with a look at how it will read. */
export function MarkdownField({
  label,
  value,
  onChange,
  rows,
  placeholder,
  max,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows: number;
  placeholder: string;
  max: number;
}) {
  const [preview, setPreview] = useState(false);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[13px] font-medium">{label}</span>
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink [&>svg]:size-3.5"
        >
          {preview ? <PenLine /> : <Eye />}
          {preview ? 'Write' : 'Preview'}
        </button>
      </div>
      {preview ? (
        <div className="min-h-24 rounded-xl p-4 ring-1 ring-line">
          {value.trim() ? (
            <Markdown text={value} />
          ) : (
            <p className="text-sm text-muted">Nothing written yet.</p>
          )}
        </div>
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={rows}
          maxLength={max}
          aria-label={label}
          placeholder={placeholder}
          className="field resize-y leading-6"
        />
      )}
      <p className="mt-1.5 text-xs leading-5 text-muted">
        # Heading, **bold**, *italic*, - list, &gt; quote, [text](https://link)
      </p>
    </div>
  );
}

export function LessonSheet({
  lesson,
  files,
  uploads,
  onChange,
  onReplace,
  onAttach,
  onDelete,
  onClose,
}: {
  lesson: AcademyLesson;
  files: Record<string, AcademyFileDto>;
  uploads: Uploads;
  onChange: (change: Partial<AcademyLesson>) => void;
  onReplace: (file: File) => void;
  onAttach: (files: File[]) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const file = lesson.fileId ? files[lesson.fileId] : undefined;
  const upload = uploads.uploads[lesson.id];
  const hasFile = ['video', 'audio', 'pdf', 'file'].includes(lesson.kind);
  const attaching = Object.entries(uploads.uploads).filter(([key]) =>
    key.startsWith(`${lesson.id}:`),
  );
  const badLink = lesson.url.trim() !== '' && !isLink(lesson.url);

  return (
    <Sheet
      title={
        <span className="flex items-center gap-2.5">
          <KindIcon kind={lesson.kind} className="size-[18px] text-muted" />
          {academyLessonKindLabels[lesson.kind]} lesson
        </span>
      }
      onClose={onClose}
      footer={
        <div className="flex justify-between">
          <Button variant="danger" onClick={onDelete}>
            <Trash2 /> Delete
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      }
    >
      <div className="space-y-6">
        <Field label="Title">
          <input
            autoFocus={!lesson.title}
            value={lesson.title}
            onChange={(e) => onChange({ title: e.target.value })}
            maxLength={200}
            placeholder="Untitled lesson"
            className="field"
          />
        </Field>

        {lesson.kind === 'link' && (
          <Field
            label="Link"
            hint={
              badLink ? (
                <span className="text-danger">Enter a full link, starting with https://</span>
              ) : lesson.url ? (
                embedUrl(lesson.url) ? (
                  `Plays inside Academy, from ${hostOf(lesson.url)}.`
                ) : (
                  `Opens ${hostOf(lesson.url)} in a new tab.`
                )
              ) : (
                'YouTube, Vimeo, Loom, Google Drive and Google Docs play inside Academy. Other links open in a new tab.'
              )
            }
          >
            <input
              type="url"
              inputMode="url"
              value={lesson.url}
              onChange={(e) => onChange({ url: e.target.value })}
              maxLength={2000}
              placeholder="https://"
              className="field"
            />
          </Field>
        )}

        {hasFile && (
          <div>
            <span className="mb-1.5 block text-[13px] font-medium">File</span>
            <div className="overflow-hidden rounded-xl ring-1 ring-line">
              {file && lesson.kind === 'video' && !upload && (
                <video
                  key={file.id}
                  src={fileUrl(file.id)}
                  poster={lesson.thumbId ? fileUrl(lesson.thumbId) : undefined}
                  controls
                  preload="none"
                  className="aspect-video w-full bg-black"
                />
              )}
              {file && lesson.kind === 'audio' && !upload && (
                <audio
                  key={file.id}
                  src={fileUrl(file.id)}
                  controls
                  preload="none"
                  className="w-full p-2"
                />
              )}
              <div className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {upload?.name ?? file?.name ?? 'No file yet'}
                  </p>
                  {upload ? (
                    <UploadLine uploadKey={lesson.id} upload={upload} uploads={uploads} />
                  ) : (
                    file && (
                      <p className="text-xs text-muted">
                        {bytes(file.size)}
                        {lesson.durationSec ? `, ${duration(lesson.durationSec)}` : ''}
                      </p>
                    )
                  )}
                </div>
                <Button
                  variant="soft"
                  className="h-9"
                  onClick={() => void pickFiles().then(([f]) => f && onReplace(f))}
                >
                  <Upload /> {file || upload ? 'Replace' : 'Choose'}
                </Button>
              </div>
            </div>
          </div>
        )}

        <MarkdownField
          key={lesson.id}
          label={lesson.kind === 'text' ? 'Article' : 'About this lesson'}
          value={lesson.body}
          onChange={(body) => onChange({ body })}
          rows={lesson.kind === 'text' ? 16 : 5}
          max={40_000}
          placeholder={
            lesson.kind === 'text'
              ? 'Write the lesson'
              : 'What to take away, links, or anything to do afterwards'
          }
        />

        <div>
          <span className="block text-[13px] font-medium">Downloads</span>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            Extra files for this lesson: worksheets, templates, slides.
          </p>
          <ul className="mt-2 space-y-1.5">
            {lesson.attachmentIds.map((id) => (
              <li
                key={id}
                className="flex items-center gap-2.5 rounded-xl py-1 pr-1 pl-3 ring-1 ring-line"
              >
                <Paperclip className="size-4 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 truncate text-sm">{files[id]?.name}</span>
                <span className="text-xs text-muted">{files[id] && bytes(files[id].size)}</span>
                <IconButton
                  label={`Remove ${files[id]?.name ?? 'file'}`}
                  className="size-8 [&>svg]:size-4"
                  onClick={() =>
                    onChange({ attachmentIds: lesson.attachmentIds.filter((a) => a !== id) })
                  }
                >
                  <X />
                </IconButton>
              </li>
            ))}
            {attaching.map(([key, u]) => (
              <li key={key} className="rounded-xl px-3 py-2 ring-1 ring-line">
                <span className="block truncate text-sm">{u.name}</span>
                <UploadLine uploadKey={key} upload={u} uploads={uploads} />
              </li>
            ))}
          </ul>
          {lesson.attachmentIds.length + attaching.length < 30 && (
            <Button
              variant="soft"
              className="mt-2 h-9"
              onClick={() => void pickFiles({ multiple: true }).then(onAttach)}
            >
              <Paperclip /> Add files
            </Button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
