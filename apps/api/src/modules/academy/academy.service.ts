import { ObjectId } from 'mongodb';
import {
  can,
  type AcademyCourseCardDto,
  type AcademyCourseDto,
  type AcademyCourseInput,
  type AcademyCourseStatus,
  type AcademyFileDto,
  type AcademyNoteDto,
  type AcademyProgressInput,
  type AcademyTeamDto,
  type AcademyUploadInput,
} from '@muvance/shared';
import { env } from '@/config/env';
import { collections } from '@/db/client';
import type {
  AcademyCourseDoc,
  AcademyFileDoc,
  AcademyNoteDoc,
  AcademyProgressDoc,
  UserDoc,
} from '@/db/types';
import { avatarUrlOf, mailboxOf } from '@/modules/auth/account';
import { HttpError } from '@/utils/http-error';
import { academyFiles } from './files';

/**
 * Muvance Academy: courses of videos, audio, PDFs, files, links and articles. Everyone on the
 * team (every Muvance account) can take published courses; managers make them and see how far
 * everyone is.
 */

/** An upload no course uses is deleted after this long (removed lessons, abandoned uploads). */
const UNUSED_AFTER_MS = 24 * 60 * 60_000;

const isManager = (user: UserDoc) => can(user.role, 'team:manage');

function idOf(value: string, what: string) {
  if (!/^[a-f\d]{24}$/i.test(value)) throw HttpError.notFound(`${what} not found`);
  return new ObjectId(value);
}

const lessonsOf = (course: Pick<AcademyCourseInput, 'sections'>) =>
  course.sections.flatMap((s) => s.lessons);

/** Every file a course uses: cover, lessons, stills and attachments. */
function fileIdsOf(course: AcademyCourseInput) {
  const ids = new Set<string>();
  const add = (id: string | null) => id && ids.add(id.toLowerCase());
  add(course.coverId);
  for (const lesson of lessonsOf(course)) {
    add(lesson.fileId);
    add(lesson.thumbId);
    lesson.attachmentIds.forEach(add);
  }
  return [...ids].map((id) => new ObjectId(id));
}

export const fileDto = (f: AcademyFileDoc): AcademyFileDto => ({
  id: f._id.toHexString(),
  name: f.name,
  size: f.size,
  contentType: f.contentType,
  durationSec: f.durationSec,
  peaks: f.peaks,
  received: f.received,
});

const noteDto = (n: AcademyNoteDoc): AcademyNoteDto => ({
  id: n._id.toHexString(),
  lessonId: n.lessonId,
  text: n.text,
  at: n.at,
  createdAt: n.createdAt.toISOString(),
});

async function courseDto(course: AcademyCourseDoc, user: UserDoc): Promise<AcademyCourseDto> {
  const [files, progress] = await Promise.all([
    collections
      .academyFiles()
      .find({ _id: { $in: course.fileIds } })
      .toArray(),
    collections.academyProgress().find({ userId: user._id, courseId: course._id }).toArray(),
  ]);
  return {
    id: course._id.toHexString(),
    rev: course.rev,
    title: course.title,
    summary: course.summary,
    description: course.description,
    category: course.category,
    color: course.color,
    coverId: course.coverId,
    sections: course.sections,
    status: course.status,
    publishedAt: course.publishedAt?.toISOString() ?? null,
    updatedAt: course.updatedAt.toISOString(),
    files: Object.fromEntries(files.map((f) => [f._id.toHexString(), fileDto(f)])),
    progress: Object.fromEntries(
      progress.map((p) => [
        p.lessonId,
        {
          position: p.position,
          completed: p.completedAt !== null,
          updatedAt: p.updatedAt.toISOString(),
        },
      ]),
    ),
  };
}

function cardDto(course: AcademyCourseDoc, progress: AcademyProgressDoc[]): AcademyCourseCardDto {
  const byLesson = new Map(progress.map((p) => [p.lessonId, p]));
  const lessons = lessonsOf(course);
  const last = progress
    .filter((p) => lessons.some((l) => l.id === p.lessonId))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  return {
    id: course._id.toHexString(),
    title: course.title,
    summary: course.summary,
    category: course.category,
    color: course.color,
    coverId: course.coverId,
    status: course.status,
    publishedAt: course.publishedAt?.toISOString() ?? null,
    updatedAt: course.updatedAt.toISOString(),
    lessons: lessons.map((l) => ({
      id: l.id,
      title: l.title,
      kind: l.kind,
      durationSec: l.durationSec,
      thumbId: l.thumbId,
      position: byLesson.get(l.id)?.position ?? 0,
      completed: Boolean(byLesson.get(l.id)?.completedAt),
    })),
    lastLessonId: last?.lessonId ?? null,
    lastAt: last?.updatedAt.toISOString() ?? null,
  };
}

/** A course this person may open: a published one, or any for managers. */
async function readable(id: string, user: UserDoc) {
  const course = await collections.academyCourses().findOne({ _id: idOf(id, 'Course') });
  if (!course || (course.status !== 'published' && !isManager(user))) {
    throw HttpError.notFound('Course not found');
  }
  return course;
}

async function requireLesson(courseId: string, lessonId: string, user: UserDoc) {
  const course = await readable(courseId, user);
  if (!lessonsOf(course).some((l) => l.id === lessonId)) {
    throw HttpError.notFound('Lesson not found');
  }
  return course;
}

/** Browsers name a few types in ways other browsers don't know. */
function normalType(type: string) {
  const t = type.split(';')[0]!.trim().toLowerCase();
  const known: Record<string, string> = {
    'video/x-m4v': 'video/mp4',
    'audio/mp3': 'audio/mpeg',
    'audio/x-wav': 'audio/wav',
    'audio/wave': 'audio/wav',
    'audio/m4a': 'audio/mp4',
    'audio/x-m4a': 'audio/mp4',
  };
  return known[t] ?? (/^[\w.+-]+\/[\w.+-]+$/.test(t) ? t : 'application/octet-stream');
}

export const academyService = {
  async list(user: UserDoc): Promise<AcademyCourseCardDto[]> {
    const [courses, progress] = await Promise.all([
      collections
        .academyCourses()
        .find(isManager(user) ? {} : { status: 'published' })
        .sort({ publishedAt: -1, createdAt: -1 })
        .toArray(),
      collections.academyProgress().find({ userId: user._id }).toArray(),
    ]);
    return courses.map((c) =>
      cardDto(
        c,
        progress.filter((p) => p.courseId.equals(c._id)),
      ),
    );
  },

  async get(id: string, user: UserDoc) {
    return courseDto(await readable(id, user), user);
  },

  async create(course: AcademyCourseInput, user: UserDoc) {
    const now = new Date();
    const doc: AcademyCourseDoc = {
      _id: new ObjectId(),
      ...course,
      fileIds: fileIdsOf(course),
      rev: 1,
      status: 'draft',
      publishedAt: null,
      createdBy: user._id,
      createdAt: now,
      updatedAt: now,
    };
    await collections.academyCourses().insertOne(doc);
    return courseDto(doc, user);
  },

  async save(id: string, rev: number, course: AcademyCourseInput, user: UserDoc) {
    const _id = idOf(id, 'Course');
    const updated = await collections.academyCourses().findOneAndUpdate(
      { _id, rev },
      {
        $set: { ...course, fileIds: fileIdsOf(course), updatedAt: new Date() },
        $inc: { rev: 1 },
      },
      { returnDocument: 'after' },
    );
    if (updated) return courseDto(updated, user);
    if (await collections.academyCourses().findOne({ _id }, { projection: { _id: 1 } })) {
      throw HttpError.conflict(
        'This course was changed somewhere else. Reload to get the latest version.',
      );
    }
    throw HttpError.notFound('Course not found');
  },

  async setStatus(id: string, status: AcademyCourseStatus, user: UserDoc) {
    const _id = idOf(id, 'Course');
    const course = await collections.academyCourses().findOne({ _id });
    if (!course) throw HttpError.notFound('Course not found');
    if (status === 'published' && !lessonsOf(course).length) {
      throw HttpError.badRequest('Add at least one lesson before publishing');
    }
    // Hiding a course and publishing it again doesn't make it new.
    const publishedAt = course.publishedAt ?? (status === 'published' ? new Date() : null);
    const updated = await collections
      .academyCourses()
      .findOneAndUpdate({ _id }, { $set: { status, publishedAt } }, { returnDocument: 'after' });
    if (!updated) throw HttpError.notFound('Course not found');
    return courseDto(updated, user);
  },

  /** Deletes the course with everyone's progress and notes; its files go in a later clean-up. */
  async remove(id: string) {
    const _id = idOf(id, 'Course');
    const { deletedCount } = await collections.academyCourses().deleteOne({ _id });
    if (!deletedCount) throw HttpError.notFound('Course not found');
    await Promise.all([
      collections.academyProgress().deleteMany({ courseId: _id }),
      collections.academyNotes().deleteMany({ courseId: _id }),
    ]);
  },

  /* Progress and notes ------------------------------------------------------------------- */

  async setProgress(input: AcademyProgressInput, user: UserDoc) {
    const course = await requireLesson(input.courseId, input.lessonId, user);
    const now = new Date();
    const key = { userId: user._id, courseId: course._id, lessonId: input.lessonId };
    await collections.academyProgress().updateOne(
      key,
      {
        $set: {
          updatedAt: now,
          ...(input.position !== undefined && { position: input.position }),
          ...(input.completed === false && { completedAt: null }),
        },
        $setOnInsert: {
          ...(input.position === undefined && { position: 0 }),
          ...(input.completed !== false && { completedAt: null }),
        },
      },
      { upsert: true },
    );
    // Finishing it again keeps the first time.
    if (input.completed) {
      await collections
        .academyProgress()
        .updateOne({ ...key, completedAt: null }, { $set: { completedAt: now } });
    }
  },

  async notes(courseId: string, user: UserDoc): Promise<AcademyNoteDto[]> {
    const course = await readable(courseId, user);
    const notes = await collections
      .academyNotes()
      .find({ userId: user._id, courseId: course._id })
      .sort({ createdAt: 1 })
      .toArray();
    return notes.map(noteDto);
  },

  async addNote(
    courseId: string,
    lessonId: string,
    note: { text: string; at: number | null },
    user: UserDoc,
  ) {
    const course = await requireLesson(courseId, lessonId, user);
    const doc: AcademyNoteDoc = {
      _id: new ObjectId(),
      userId: user._id,
      courseId: course._id,
      lessonId,
      text: note.text,
      at: note.at,
      createdAt: new Date(),
    };
    await collections.academyNotes().insertOne(doc);
    return noteDto(doc);
  },

  async removeNote(id: string, user: UserDoc) {
    await collections.academyNotes().deleteOne({ _id: idOf(id, 'Note'), userId: user._id });
  },

  async team(): Promise<AcademyTeamDto> {
    const [users, courses, progress] = await Promise.all([
      collections.users().find({ status: 'active' }).sort({ name: 1 }).toArray(),
      collections
        .academyCourses()
        .find({ status: 'published' })
        .sort({ publishedAt: -1 })
        .toArray(),
      collections.academyProgress().find({}).toArray(),
    ]);
    const lessonIds = new Map(
      courses.map((c) => [c._id.toHexString(), new Set(lessonsOf(c).map((l) => l.id))]),
    );
    return {
      courses: courses.map((c) => ({
        id: c._id.toHexString(),
        title: c.title,
        color: c.color,
        lessonCount: lessonsOf(c).length,
      })),
      people: await Promise.all(
        users.map(async (u) => {
          const done: Record<string, number> = {};
          let lastAt: Date | null = null;
          for (const p of progress) {
            const course = p.courseId.toHexString();
            // Hidden courses, and lessons removed since, don't count.
            if (!p.userId.equals(u._id) || !lessonIds.get(course)?.has(p.lessonId)) continue;
            done[course] = (done[course] ?? 0) + (p.completedAt ? 1 : 0);
            if (!lastAt || p.updatedAt > lastAt) lastAt = p.updatedAt;
          }
          return {
            id: u._id.toHexString(),
            name: u.name,
            avatarUrl: avatarUrlOf(u, await mailboxOf(u).catch(() => null)),
            lastAt: lastAt?.toISOString() ?? null,
            done,
          };
        }),
      ),
    };
  },

  /* Files -------------------------------------------------------------------------------- */

  async startUpload(input: AcademyUploadInput, user: UserDoc) {
    const courseId = idOf(input.courseId, 'Course');
    if (!(await collections.academyCourses().findOne({ _id: courseId }))) {
      throw HttpError.notFound('Course not found');
    }
    // The disk is shared with the mail server and everything else: never fill it up.
    const keepFree = env.ACADEMY_MIN_FREE_GB * 1024 ** 3;
    if ((await academyFiles.freeBytes()) - input.size < keepFree) {
      throw new HttpError(507, "The server doesn't have enough space left for this file.");
    }
    const doc: AcademyFileDoc = {
      _id: new ObjectId(),
      courseId,
      uploaderId: user._id,
      name: input.name.replace(/[\\/\0\r\n"]/g, '_'),
      size: input.size,
      contentType: normalType(input.contentType ?? ''),
      durationSec: input.durationSec ?? null,
      peaks: input.peaks ?? null,
      received: 0,
      createdAt: new Date(),
    };
    await collections.academyFiles().insertOne(doc);
    return fileDto(doc);
  },

  async file(id: string) {
    const file = await collections.academyFiles().findOne({ _id: idOf(id, 'File') });
    if (!file) throw HttpError.notFound('File not found');
    return file;
  },

  /** Stores the next piece. Answers how much is here, which is where the next one starts. */
  async addChunk(id: string, offset: number, data: Buffer) {
    const file = await this.file(id);
    // Already here (the answer to the last try was lost), or out of order: carry on from
    // what's stored.
    if (offset !== file.received) return fileDto(file);
    if (offset + data.length > file.size) {
      throw HttpError.badRequest('That is more than the size of the file.');
    }
    await academyFiles.writeAt(file._id, offset, data);
    const updated = await collections
      .academyFiles()
      .findOneAndUpdate(
        { _id: file._id, received: offset },
        { $inc: { received: data.length } },
        { returnDocument: 'after' },
      );
    return fileDto(updated ?? (await this.file(id)));
  },

  /** A finished file this person may open: one in a published course, or any for managers. */
  async openFile(id: string, user: UserDoc) {
    const file = await this.file(id);
    if (file.received !== file.size) throw HttpError.notFound('File not found');
    if (!isManager(user)) {
      const course = await collections
        .academyCourses()
        .findOne({ fileIds: file._id, status: 'published' }, { projection: { _id: 1 } });
      if (!course) throw HttpError.notFound('File not found');
    }
    return file;
  },

  /** Deletes uploads no course uses. */
  async cleanUpFiles(now = new Date()) {
    const old = await collections
      .academyFiles()
      .find(
        { createdAt: { $lt: new Date(now.getTime() - UNUSED_AFTER_MS) } },
        { projection: { _id: 1 } },
      )
      .toArray();
    const courses = await collections
      .academyCourses()
      .find({}, { projection: { fileIds: 1 } })
      .toArray();
    const used = new Set(courses.flatMap((c) => c.fileIds.map((id) => id.toHexString())));
    const unused = old.map((f) => f._id).filter((id) => !used.has(id.toHexString()));
    if (!unused.length) return 0;
    await collections.academyFiles().deleteMany({ _id: { $in: unused } });
    await academyFiles.remove(unused);
    return unused.length;
  },
};
