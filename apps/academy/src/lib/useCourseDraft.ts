import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type {
  AcademyCourseDto,
  AcademyCourseInput,
  AcademyFileDto,
  AcademyLesson,
} from '@muvance/shared';
import { api, ApiClientError, errorMessage } from './api-client';

/**
 * The course being edited in the Studio. Changes show at once and are saved a moment later, one
 * save at a time. If someone else saved in between, nothing of theirs is overwritten.
 */

export type SaveState = 'saved' | 'saving' | 'error' | 'conflict';

const SAVE_AFTER_MS = 800;
export const newId = () => crypto.randomUUID();
export const isLink = (url: string) => /^https?:\/\/[^\s]+$/i.test(url.trim());

export const blankLesson = (over: Partial<AcademyLesson>): AcademyLesson => ({
  id: newId(),
  kind: 'text',
  title: '',
  body: '',
  fileId: null,
  url: '',
  thumbId: null,
  durationSec: null,
  attachmentIds: [],
  ...over,
});

export const inputOf = (c: AcademyCourseDto): AcademyCourseInput => ({
  title: c.title,
  summary: c.summary,
  description: c.description,
  category: c.category,
  color: c.color,
  coverId: c.coverId,
  sections: c.sections,
});

/** What's half typed (an empty title, a partial link) stays on screen but is saved as valid. */
function valid(course: AcademyCourseInput): AcademyCourseInput {
  return {
    ...course,
    title: course.title.trim() || 'Untitled course',
    sections: course.sections.map((s) => ({
      ...s,
      title: s.title.trim() || 'Untitled section',
      lessons: s.lessons.map((l) => ({
        ...l,
        title: l.title.trim() || 'Untitled lesson',
        url: isLink(l.url) ? l.url.trim() : '',
      })),
    })),
  };
}

export function useCourseDraft(initial: AcademyCourseDto) {
  const client = useQueryClient();
  const id = initial.id;
  const [draft, setDraft] = useState(() => inputOf(initial));
  const [files, setFiles] = useState(initial.files);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const latest = useRef(draft);
  const rev = useRef(initial.rev);
  const dirty = useRef(false);
  const stopped = useRef(false);
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const keep = useCallback(
    (saved: AcademyCourseDto) => {
      client.setQueryData(['course', id], saved);
      void client.invalidateQueries({ queryKey: ['courses'] });
    },
    [client, id],
  );

  /** Saves what's waiting. Answers whether everything is stored. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current) return running.current;
    const save = async () => {
      while (dirty.current && !stopped.current) {
        dirty.current = false;
        setSaveState('saving');
        try {
          const saved = await api.put<AcademyCourseDto>(`/academy/courses/${id}`, {
            rev: rev.current,
            course: valid(latest.current),
          });
          rev.current = saved.rev;
          keep(saved);
          setSaveState('saved');
        } catch (error) {
          dirty.current = true;
          if (error instanceof ApiClientError && error.status === 409) {
            stopped.current = true;
            setSaveState('conflict');
          } else {
            setSaveState('error');
            setSaveError(errorMessage(error));
          }
          return false;
        }
      }
      return !dirty.current;
    };
    running.current = save().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [id, keep]);

  const update = useCallback(
    (change: (course: AcademyCourseInput) => AcademyCourseInput) => {
      latest.current = change(latest.current);
      setDraft(latest.current);
      dirty.current = true;
      if (stopped.current) return;
      setSaveState('saving');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
    [flush],
  );

  const updateLesson = useCallback(
    (lessonId: string, change: (lesson: AcademyLesson) => Partial<AcademyLesson>) =>
      update((c) => ({
        ...c,
        sections: c.sections.map((s) => ({
          ...s,
          lessons: s.lessons.map((l) => (l.id === lessonId ? { ...l, ...change(l) } : l)),
        })),
      })),
    [update],
  );

  const addFile = useCallback(
    (file: AcademyFileDto) => setFiles((all) => ({ ...all, [file.id]: file })),
    [],
  );

  // Back online: save what couldn't be. Leaving the Studio: don't wait for the timer.
  useEffect(() => {
    const onOnline = () => void flush();
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!stopped.current && (dirty.current || running.current)) e.preventDefault();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onLeave);
      void flush();
    };
  }, [flush]);

  return { draft, files, update, updateLesson, addFile, flush, keep, saveState, saveError };
}

export type CourseDraft = ReturnType<typeof useCourseDraft>;
