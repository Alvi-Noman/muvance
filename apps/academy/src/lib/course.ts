import type { AcademyCourseCardDto, AcademyCourseDto, AcademyLesson } from '@muvance/shared';

export const lessonsOf = (course: Pick<AcademyCourseDto, 'sections'>): AcademyLesson[] =>
  course.sections.flatMap((s) => s.lessons);

interface Step {
  id: string;
  completed: boolean;
}

/** The lesson to open next: the one you were on, unless it's finished; then the next unfinished. */
export function resumeLesson<T extends Step>(lessons: T[], lastId: string | null): T | null {
  const at = lessons.findIndex((l) => l.id === lastId);
  if (at >= 0 && !lessons[at]!.completed) return lessons[at]!;
  return (
    lessons.slice(at + 1).find((l) => !l.completed) ??
    lessons.find((l) => !l.completed) ??
    lessons[0] ??
    null
  );
}

export const totalSeconds = (lessons: { durationSec: number | null }[]) =>
  lessons.reduce((sum, l) => sum + (l.durationSec ?? 0), 0);

export type CourseState = 'new' | 'started' | 'finished';

export function stateOf(card: AcademyCourseCardDto): CourseState {
  if (card.lessons.length && card.lessons.every((l) => l.completed)) return 'finished';
  return card.lastLessonId ? 'started' : 'new';
}

/** The lesson someone was on most recently in this course. */
export function lastLessonId(course: AcademyCourseDto) {
  const ids = new Set(lessonsOf(course).map((l) => l.id));
  return (
    Object.entries(course.progress)
      .filter(([id]) => ids.has(id))
      .sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt))[0]?.[0] ?? null
  );
}

/** Where to start playing: where you left off, or the beginning if that was (nearly) the end. */
export function startAt(position: number, durationSec: number | null) {
  return durationSec && position > durationSec * 0.95 ? 0 : position;
}
