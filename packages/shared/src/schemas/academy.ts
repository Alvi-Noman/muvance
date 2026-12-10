import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Muvance Academy (academy.muvance.com): the team's courses           */
/* ------------------------------------------------------------------ */

export const academyLessonKinds = ['video', 'audio', 'pdf', 'file', 'link', 'text'] as const;
export type AcademyLessonKind = (typeof academyLessonKinds)[number];

export const academyLessonKindLabels: Record<AcademyLessonKind, string> = {
  video: 'Video',
  audio: 'Audio',
  pdf: 'PDF',
  file: 'File',
  link: 'Link',
  text: 'Article',
};

/** A course without its own picture gets cover art in this colour. */
export const academyColors = ['blue', 'violet', 'rose', 'orange', 'green', 'teal', 'ink'] as const;
export type AcademyColor = (typeof academyColors)[number];

export const academyCourseStatuses = ['draft', 'published'] as const;
export type AcademyCourseStatus = (typeof academyCourseStatuses)[number];

/** Files are sent in pieces of this size, so a dropped connection only repeats the last piece. */
export const ACADEMY_CHUNK_BYTES = 8 * 1024 * 1024;
export const ACADEMY_FILE_MAX_BYTES = 5 * 1024 ** 3;

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
/** Sections and lessons get their ids in the editor. */
const clientId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Invalid id');
const title = z.string().trim().min(1, 'Give it a title').max(200);
const webUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => !v || /^https?:\/\/[^\s]+$/i.test(v), 'Enter a full link (https://…)');

export const academyLessonSchema = z.object({
  id: clientId,
  kind: z.enum(academyLessonKinds),
  title,
  /** Notes under the lesson, or the article itself for a text lesson. Light Markdown. */
  body: z.string().max(40_000).default(''),
  /** The uploaded video, audio, PDF or file. */
  fileId: objectId.nullable().default(null),
  /** For a link: YouTube, Vimeo, Loom and Google Drive play here; others open in a new tab. */
  url: webUrl.default(''),
  /** A still from the video. */
  thumbId: objectId.nullable().default(null),
  durationSec: z.number().min(0).max(360_000).nullable().default(null),
  /** Extra downloads that go with the lesson. */
  attachmentIds: z.array(objectId).max(30).default([]),
});
export type AcademyLesson = z.infer<typeof academyLessonSchema>;

export const academySectionSchema = z.object({
  id: clientId,
  title,
  lessons: z.array(academyLessonSchema).max(200),
});
export type AcademySection = z.infer<typeof academySectionSchema>;

const unique = (ids: string[]) => new Set(ids).size === ids.length;

export const academyCourseSchema = z
  .object({
    title,
    /** One or two lines, shown on the card. */
    summary: z.string().trim().max(400).default(''),
    description: z.string().max(20_000).default(''),
    category: z.string().trim().max(60).default(''),
    color: z.enum(academyColors),
    coverId: objectId.nullable().default(null),
    sections: z.array(academySectionSchema).max(100),
  })
  .refine((c) => unique(c.sections.map((s) => s.id)), 'Section ids must be unique')
  .refine(
    (c) => unique(c.sections.flatMap((s) => s.lessons.map((l) => l.id))),
    'Lesson ids must be unique',
  );
export type AcademyCourseInput = z.infer<typeof academyCourseSchema>;

export const academySaveSchema = z.object({
  /** The revision being edited: a save over someone else's newer one is refused. */
  rev: z.number().int().nonnegative(),
  course: academyCourseSchema,
});
export type AcademySaveInput = z.infer<typeof academySaveSchema>;

export const academyStatusSchema = z.object({ status: z.enum(academyCourseStatuses) });

export const academyUploadSchema = z.object({
  courseId: objectId,
  name: z.string().trim().min(1).max(255),
  size: z
    .number()
    .int()
    .positive('That file is empty')
    .max(ACADEMY_FILE_MAX_BYTES, 'Files can be up to 5 GB'),
  contentType: z.string().trim().max(150).default('application/octet-stream'),
  durationSec: z.number().min(0).max(360_000).nullable().default(null),
  /** An audio file's loudness over time, 0 to 100, for its waveform. */
  peaks: z.array(z.number().int().min(0).max(100)).max(200).nullable().default(null),
});
export type AcademyUploadInput = z.input<typeof academyUploadSchema>;

export const academyProgressSchema = z.object({
  courseId: objectId,
  lessonId: clientId,
  /** Seconds into the video or audio, or the page of a PDF. */
  position: z.number().min(0).max(360_000).optional(),
  /** Left out: stays as it is. */
  completed: z.boolean().optional(),
});
export type AcademyProgressInput = z.infer<typeof academyProgressSchema>;

export const academyNoteSchema = z.object({
  text: z.string().trim().min(1, 'Write something first').max(5000),
  /** The moment in the video or audio (seconds), or the PDF page. */
  at: z.number().min(0).max(360_000).nullable().default(null),
});
export type AcademyNoteInput = z.input<typeof academyNoteSchema>;

export interface AcademyFileDto {
  id: string;
  name: string;
  size: number;
  contentType: string;
  durationSec: number | null;
  peaks: number[] | null;
  /** Bytes stored so far; equal to size once it's all here. */
  received: number;
}

export interface AcademyLessonProgressDto {
  position: number;
  completed: boolean;
  updatedAt: string;
}

/** A course as the library lists it. */
export interface AcademyCourseCardDto {
  id: string;
  title: string;
  summary: string;
  category: string;
  color: AcademyColor;
  coverId: string | null;
  status: AcademyCourseStatus;
  publishedAt: string | null;
  updatedAt: string;
  lessons: {
    id: string;
    title: string;
    kind: AcademyLessonKind;
    durationSec: number | null;
    thumbId: string | null;
    position: number;
    completed: boolean;
  }[];
  /** The lesson you were last on, and when. */
  lastLessonId: string | null;
  lastAt: string | null;
}

export interface AcademyCourseDto extends AcademyCourseInput {
  id: string;
  rev: number;
  status: AcademyCourseStatus;
  publishedAt: string | null;
  updatedAt: string;
  /** Every file the course uses, by id. */
  files: Record<string, AcademyFileDto>;
  /** Your progress, by lesson id. */
  progress: Record<string, AcademyLessonProgressDto>;
}

export interface AcademyNoteDto {
  id: string;
  lessonId: string;
  text: string;
  at: number | null;
  createdAt: string;
}

/** Managers: how far everyone is. */
export interface AcademyTeamDto {
  courses: { id: string; title: string; color: AcademyColor; lessonCount: number }[];
  people: {
    id: string;
    name: string;
    avatarUrl: string | null;
    lastAt: string | null;
    /** Lessons finished, by course id (only courses they started). */
    done: Record<string, number>;
  }[];
}
