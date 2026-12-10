import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { AcademyLessonKind, AcademyNoteDto, AcademyNoteInput } from '@muvance/shared';
import { api, errorMessage } from '@/lib/api-client';
import { clock } from '@/lib/format';
import { useNotes } from '@/lib/queries';
import { Button, IconButton } from '@/ui';

/** Your own notes on a lesson, each kept with its moment in the video, audio or PDF. */
export function Notes({
  courseId,
  lessonId,
  kind,
  getTime,
  onSeek,
}: {
  courseId: string;
  lessonId: string;
  kind: AcademyLessonKind;
  getTime: () => number | null;
  onSeek: (at: number) => void;
}) {
  const client = useQueryClient();
  const key = ['notes', courseId];
  const notes = (useNotes(courseId).data ?? [])
    .filter((n) => n.lessonId === lessonId)
    .sort((a, b) => (a.at ?? -1) - (b.at ?? -1));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const note = await api.post<AcademyNoteDto>(
        `/academy/courses/${courseId}/lessons/${lessonId}/notes`,
        { text, at: getTime() } satisfies AcademyNoteInput,
      );
      client.setQueryData<AcademyNoteDto[]>(key, (all) => [...(all ?? []), note]);
      setText('');
    } catch (error) {
      toast.error(errorMessage(error));
    }
    setBusy(false);
  };

  const remove = async (note: AcademyNoteDto) => {
    try {
      await api.delete(`/academy/notes/${note.id}`);
      client.setQueryData<AcademyNoteDto[]>(key, (all) => all?.filter((n) => n.id !== note.id));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const where =
    kind === 'pdf'
      ? ' Saved with this page.'
      : kind === 'video' || kind === 'audio'
        ? ' Saved with this moment.'
        : '';

  return (
    <div className="max-w-2xl">
      <div className="rounded-2xl bg-surface p-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-accent">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void add();
          }}
          rows={2}
          maxLength={5000}
          aria-label="New note"
          placeholder="Write a note to yourself"
          className="block w-full resize-none bg-transparent px-1 text-sm leading-6 outline-none placeholder:text-muted/70"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="px-1 text-xs text-muted">Only you can see your notes.{where}</p>
          <Button
            className="h-8 px-3 text-[13px]"
            disabled={!text.trim() || busy}
            onClick={() => void add()}
          >
            Save note
          </Button>
        </div>
      </div>
      <ul className="mt-4 space-y-1">
        {notes.map((note) => (
          <li key={note.id} className="group flex gap-3 rounded-xl px-2 py-2 hover:bg-sunken/60">
            {note.at !== null && (
              <button
                type="button"
                onClick={() => onSeek(note.at!)}
                className="h-6 shrink-0 rounded-md bg-accent-soft px-2 text-xs font-semibold text-accent-ink tabular-nums hover:opacity-80"
              >
                {kind === 'pdf' ? `Page ${note.at}` : clock(note.at)}
              </button>
            )}
            <p className="min-w-0 flex-1 text-sm leading-6 break-words whitespace-pre-wrap">
              {note.text}
            </p>
            <IconButton
              label="Delete note"
              onClick={() => void remove(note)}
              className="size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 [&>svg]:size-4"
            >
              <Trash2 />
            </IconButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
