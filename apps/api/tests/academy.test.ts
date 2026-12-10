import { existsSync } from 'node:fs';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type {
  AcademyCourseCardDto,
  AcademyCourseDto,
  AcademyFileDto,
  AcademyTeamDto,
} from '@muvance/shared';
import { collections } from '@/db/client';
import { academyFiles } from '@/modules/academy/files';
import { academyService } from '@/modules/academy/academy.service';
import { app, signedIn } from './helpers';

type Agent = Awaited<ReturnType<typeof signedIn>>['agent'];

const lesson = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  kind: 'text',
  title: `Lesson ${id}`,
  body: 'Read this',
  ...over,
});

const courseBody = (lessons: unknown[] = []) => ({
  title: 'Meta ads from zero',
  summary: 'The basics',
  color: 'blue',
  sections: [{ id: 'section-1', title: 'Start here', lessons }],
});

async function makeCourse(agent: Agent, lessons: unknown[] = []) {
  const res = await agent.post('/api/academy/courses').send(courseBody(lessons));
  expect(res.status).toBe(201);
  return res.body as AcademyCourseDto;
}

async function upload(agent: Agent, courseId: string, data: Buffer, contentType = 'video/mp4') {
  const started = await agent
    .post('/api/academy/files')
    .send({ courseId, name: 'intro.mp4', size: data.length, contentType });
  expect(started.status).toBe(201);
  const file = started.body as AcademyFileDto;
  const half = Math.ceil(data.length / 2);
  for (const offset of [0, half]) {
    await agent
      .put(`/api/academy/files/${file.id}?offset=${offset}`)
      .set('Content-Type', 'application/octet-stream')
      .send(data.subarray(offset, offset + half));
  }
  return file.id;
}

describe('academy', () => {
  it('lets only managers make courses, and the team see published ones', async () => {
    const boss = await signedIn('admin');
    const member = await signedIn('member');
    expect((await request(app).get('/api/academy/courses')).status).toBe(401);
    expect((await member.agent.post('/api/academy/courses').send(courseBody())).status).toBe(403);

    const course = await makeCourse(boss.agent, [lesson('lesson-01')]);
    const url = `/api/academy/courses/${course.id}`;
    const list = async () =>
      (await member.agent.get('/api/academy/courses')).body as AcademyCourseCardDto[];
    expect((await list()).some((c) => c.id === course.id)).toBe(false);
    expect((await member.agent.get(url)).status).toBe(404);

    expect((await member.agent.post(`${url}/status`).send({ status: 'published' })).status).toBe(
      403,
    );
    expect((await boss.agent.post(`${url}/status`).send({ status: 'published' })).status).toBe(200);
    expect((await list()).find((c) => c.id === course.id)?.lessons).toHaveLength(1);
    expect((await member.agent.get(url)).status).toBe(200);
    expect((await member.agent.put(url).send({ rev: 1, course: courseBody() })).status).toBe(403);
    expect((await member.agent.delete(url)).status).toBe(403);
  });

  it('refuses to publish an empty course, and to overwrite a newer edit', async () => {
    const { agent } = await signedIn('owner');
    const course = await makeCourse(agent);
    const url = `/api/academy/courses/${course.id}`;
    expect((await agent.post(`${url}/status`).send({ status: 'published' })).status).toBe(400);

    const saved = await agent
      .put(url)
      .send({ rev: course.rev, course: { ...courseBody([lesson('lesson-01')]), title: 'New' } });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ title: 'New', rev: course.rev + 1 });
    expect((await agent.put(url).send({ rev: course.rev, course: courseBody() })).status).toBe(409);
  });

  it('takes a file in pieces, resumes, and plays parts of it to the team once published', async () => {
    const boss = await signedIn('owner');
    const member = await signedIn('member');
    const course = await makeCourse(boss.agent);
    const url = `/api/academy/courses/${course.id}`;
    const data = Buffer.from('0123456789abcdef');

    const started = (
      await boss.agent
        .post('/api/academy/files')
        .send({ courseId: course.id, name: 'a.mp4', size: 16, contentType: 'video/mp4' })
    ).body as AcademyFileDto;
    const file = `/api/academy/files/${started.id}`;
    const put = (offset: number, part: Buffer) =>
      boss.agent
        .put(`${file}?offset=${offset}`)
        .set('Content-Type', 'application/octet-stream')
        .send(part);
    expect((await put(0, data.subarray(0, 10))).body.received).toBe(10);
    // Not finished yet.
    expect((await boss.agent.get(file)).status).toBe(404);
    // The same piece again (its answer was lost) changes nothing.
    expect((await put(0, data.subarray(0, 10))).body.received).toBe(10);
    expect((await boss.agent.get(`${file}/info`)).body.received).toBe(10);
    expect((await put(10, Buffer.alloc(50))).status).toBe(400);
    expect((await put(10, data.subarray(10))).body.received).toBe(16);

    const lessons = [lesson('lesson-01', { kind: 'video', fileId: started.id })];
    await boss.agent.put(url).send({ rev: course.rev, course: courseBody(lessons) });
    expect((await member.agent.get(file)).status).toBe(404);
    await boss.agent.post(`${url}/status`).send({ status: 'published' });

    const part = await member.agent.get(file).set('Range', 'bytes=4-7').buffer(true);
    expect(part.status).toBe(206);
    expect(part.headers['content-type']).toBe('video/mp4');
    expect(part.body.toString()).toBe('4567');
    expect((await request(app).get(file)).status).toBe(401);
    expect((await member.agent.post('/api/academy/files').send({})).status).toBe(403);
  });

  it('never shows an uploaded web page as a page', async () => {
    const { agent } = await signedIn('owner');
    const course = await makeCourse(agent);
    const id = await upload(agent, course.id, Buffer.from('<script>1</script>'), 'text/html');
    const res = await agent.get(`/api/academy/files/${id}`);
    expect(res.headers['content-type']).toContain('application/octet-stream');
    expect(res.headers['content-disposition']).toMatch(/^attachment/);
  });

  it('keeps each person’s progress and notes, and shows managers how far the team is', async () => {
    const boss = await signedIn('owner');
    const member = await signedIn('member');
    const course = await makeCourse(boss.agent, [lesson('lesson-01'), lesson('lesson-02')]);
    const url = `/api/academy/courses/${course.id}`;
    await boss.agent.post(`${url}/status`).send({ status: 'published' });
    const progress = (over: Record<string, unknown>) =>
      member.agent
        .put('/api/academy/progress')
        .send({ courseId: course.id, lessonId: 'lesson-01', ...over });

    expect((await progress({ position: 42 })).status).toBe(204);
    expect((await progress({ completed: true })).status).toBe(204);
    expect((await progress({ lessonId: 'lesson-99' })).status).toBe(404);
    let mine = (await member.agent.get(url)).body as AcademyCourseDto;
    expect(mine.progress['lesson-01']).toMatchObject({ position: 42, completed: true });
    expect(((await boss.agent.get(url)).body as AcademyCourseDto).progress).toEqual({});

    const team = (await boss.agent.get('/api/academy/team')).body as AcademyTeamDto;
    const row = team.people.find((p) => p.id === member.user._id.toHexString());
    expect(row?.done[course.id]).toBe(1);
    expect((await member.agent.get('/api/academy/team')).status).toBe(403);

    // Unticking it.
    await progress({ completed: false });
    mine = (await member.agent.get(url)).body as AcademyCourseDto;
    expect(mine.progress['lesson-01']).toMatchObject({ position: 42, completed: false });

    const note = await member.agent
      .post(`${url}/lessons/lesson-01/notes`)
      .send({ text: 'Remember this', at: 12 });
    expect(note.status).toBe(201);
    expect((await member.agent.get(`${url}/notes`)).body).toHaveLength(1);
    expect((await boss.agent.get(`${url}/notes`)).body).toHaveLength(0);
    // Someone else can't delete it.
    await boss.agent.delete(`/api/academy/notes/${note.body.id}`);
    expect((await member.agent.get(`${url}/notes`)).body).toHaveLength(1);

    expect((await boss.agent.delete(url)).status).toBe(204);
    expect(
      await collections.academyProgress().countDocuments({ courseId: new ObjectId(course.id) }),
    ).toBe(0);
  });

  it('cleans up files no course uses, a day later', async () => {
    const { agent } = await signedIn('owner');
    const course = await makeCourse(agent);
    const used = await upload(agent, course.id, Buffer.from('used-file'));
    const unused = await upload(agent, course.id, Buffer.from('unused-file'));
    await agent.put(`/api/academy/courses/${course.id}`).send({
      rev: course.rev,
      course: courseBody([lesson('lesson-01', { kind: 'video', fileId: used })]),
    });
    const onDisk = (id: string) => existsSync(academyFiles.pathOf(new ObjectId(id)));

    await academyService.cleanUpFiles();
    expect(onDisk(unused)).toBe(true);
    await academyService.cleanUpFiles(new Date(Date.now() + 25 * 60 * 60_000));
    expect(onDisk(unused)).toBe(false);
    expect(onDisk(used)).toBe(true);
  });
});
