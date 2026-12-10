import express, { Router } from 'express';
import {
  ACADEMY_CHUNK_BYTES,
  academyCourseSchema,
  academyNoteSchema,
  academyProgressSchema,
  academySaveSchema,
  academyStatusSchema,
  academyUploadSchema,
} from '@muvance/shared';
import { currentUser, requirePermission } from '@/middlewares/auth';
import { validateBody } from '@/middlewares/validate';
import { INLINE_TYPES } from '@/modules/chat/files';
import { HttpError } from '@/utils/http-error';
import { academyFiles } from './files';
import { academyService, fileDto } from './academy.service';

/**
 * Muvance Academy (academy.muvance.com). Mounted behind `requireAuth`: every Muvance account can
 * take courses; only managers (owner, admin) make them and upload files.
 */
export const academyRouter = Router();

const manager = requirePermission('team:manage');

academyRouter.get('/courses', async (req, res) => {
  res.json(await academyService.list(currentUser(req)));
});

academyRouter.post('/courses', manager, validateBody(academyCourseSchema), async (req, res) => {
  res.status(201).json(await academyService.create(req.body, currentUser(req)));
});

academyRouter.get('/courses/:id', async (req, res) => {
  res.json(await academyService.get(String(req.params.id), currentUser(req)));
});

academyRouter.put('/courses/:id', manager, validateBody(academySaveSchema), async (req, res) => {
  const { rev, course } = req.body;
  res.json(await academyService.save(String(req.params.id), rev, course, currentUser(req)));
});

academyRouter.post(
  '/courses/:id/status',
  manager,
  validateBody(academyStatusSchema),
  async (req, res) => {
    const { status } = req.body;
    res.json(await academyService.setStatus(String(req.params.id), status, currentUser(req)));
  },
);

academyRouter.delete('/courses/:id', manager, async (req, res) => {
  await academyService.remove(String(req.params.id));
  res.status(204).end();
});

// --- Your progress and notes ---------------------------------------------------------------

academyRouter.put('/progress', validateBody(academyProgressSchema), async (req, res) => {
  await academyService.setProgress(req.body, currentUser(req));
  res.status(204).end();
});

academyRouter.get('/courses/:id/notes', async (req, res) => {
  res.json(await academyService.notes(String(req.params.id), currentUser(req)));
});

academyRouter.post(
  '/courses/:id/lessons/:lessonId/notes',
  validateBody(academyNoteSchema),
  async (req, res) => {
    const note = await academyService.addNote(
      String(req.params.id),
      String(req.params.lessonId),
      req.body,
      currentUser(req),
    );
    res.status(201).json(note);
  },
);

academyRouter.delete('/notes/:id', async (req, res) => {
  await academyService.removeNote(String(req.params.id), currentUser(req));
  res.status(204).end();
});

academyRouter.get('/team', manager, async (_req, res) => {
  res.json(await academyService.team());
});

// --- Files ---------------------------------------------------------------------------------

academyRouter.post('/files', manager, validateBody(academyUploadSchema), async (req, res) => {
  res.status(201).json(await academyService.startUpload(req.body, currentUser(req)));
});

/** How much of an upload is here, to carry on after a dropped connection. */
academyRouter.get('/files/:id/info', manager, async (req, res) => {
  res.json(fileDto(await academyService.file(String(req.params.id))));
});

academyRouter.put(
  '/files/:id',
  manager,
  express.raw({ type: () => true, limit: ACADEMY_CHUNK_BYTES }),
  async (req, res) => {
    const data = req.body as Buffer;
    const offset = Number(req.query.offset);
    if (!Buffer.isBuffer(data) || !data.length || !Number.isSafeInteger(offset) || offset < 0) {
      throw HttpError.badRequest('Nothing to store');
    }
    res.json(await academyService.addChunk(String(req.params.id), offset, data));
  },
);

// Plays and shows files. sendFile answers range requests, so people can skip through a video.
academyRouter.get('/files/:id', async (req, res) => {
  const file = await academyService.openFile(String(req.params.id), currentUser(req));
  const inline = INLINE_TYPES.has(file.contentType) && req.query.download === undefined;
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  );
  res.type(inline ? file.contentType : 'application/octet-stream');
  res.sendFile(academyFiles.pathOf(file._id), { dotfiles: 'allow' }, (error) => {
    if (error && !res.headersSent) res.status(404).json({ error: { message: 'File not found' } });
  });
});
