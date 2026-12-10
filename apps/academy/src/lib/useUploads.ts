import { useCallback, useEffect, useRef, useState } from 'react';
import type { AcademyFileDto } from '@muvance/shared';
import { errorMessage } from './api-client';
import { probe, type Probe } from './media';
import { uploadFile } from './upload';

/** The Studio's uploads: one after another, each with its progress, kept by where it belongs. */

export interface UploadState {
  name: string;
  size: number;
  sent: number;
  phase: 'queued' | 'reading' | 'sending' | 'offline' | 'unplayable' | 'failed';
  error?: string;
}

interface Job {
  key: string;
  file: File;
  controller: AbortController;
  /** The browser said it can't play this, and it's wanted anyway. */
  anyway: boolean;
  /** The length and a still are known, before the (long) upload itself. */
  onRead?: (info: { durationSec: number | null; still: AcademyFileDto | null }) => void;
  onDone: (file: AcademyFileDto) => void;
}

export type NewUpload = Pick<Job, 'key' | 'file' | 'onRead' | 'onDone'>;

export function useUploads(courseId: string) {
  const [uploads, setUploads] = useState<Record<string, UploadState>>({});
  const queue = useRef<Job[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const running = useRef(false);

  const patch = useCallback(
    (key: string, change: Partial<UploadState>) =>
      setUploads((all) => (all[key] ? { ...all, [key]: { ...all[key], ...change } } : all)),
    [],
  );
  const forget = useCallback((key: string) => {
    jobs.current.delete(key);
    setUploads(({ [key]: _gone, ...rest }) => rest);
  }, []);

  const runJob = useCallback(
    async (job: Job) => {
      const { key, file, controller } = job;
      const { signal } = controller;
      try {
        let info: Probe | null = null;
        if (job.onRead) {
          patch(key, { phase: 'reading' });
          info = await probe(file);
          signal.throwIfAborted();
          if (info.unplayable && !job.anyway) {
            patch(key, { phase: 'unplayable' });
            return;
          }
          const still = info.still
            ? await uploadFile(
                new File([info.still], 'still.jpg', {
                  type: 'image/jpeg',
                  lastModified: Date.now(),
                }),
                { courseId, signal },
              ).catch(() => null)
            : null;
          signal.throwIfAborted();
          job.onRead({ durationSec: info.durationSec, still });
        }
        patch(key, { phase: 'sending' });
        const stored = await uploadFile(file, {
          courseId,
          signal,
          durationSec: info?.durationSec,
          peaks: info?.peaks,
          onProgress: (sent) => patch(key, { sent }),
          onWaiting: (waiting) => patch(key, { phase: waiting ? 'offline' : 'sending' }),
        });
        job.onDone(stored);
        if (jobs.current.get(key) === job) forget(key);
      } catch (error) {
        if (signal.aborted) return;
        patch(key, { phase: 'failed', error: errorMessage(error) });
      }
    },
    [courseId, forget, patch],
  );

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    for (let job = queue.current.shift(); job; job = queue.current.shift())
      if (!job.controller.signal.aborted) await runJob(job);
    running.current = false;
  }, [runJob]);

  const push = useCallback(
    (job: Job) => {
      jobs.current.get(job.key)?.controller.abort();
      jobs.current.set(job.key, job);
      setUploads((all) => ({
        ...all,
        [job.key]: { name: job.file.name, size: job.file.size, sent: 0, phase: 'queued' },
      }));
      queue.current.push(job);
      void run();
    },
    [run],
  );

  const add = useCallback(
    (upload: NewUpload) => push({ ...upload, controller: new AbortController(), anyway: false }),
    [push],
  );

  /** After a failure (carries on from what arrived), or to upload an unplayable file anyway. */
  const retry = useCallback(
    (key: string) => {
      const job = jobs.current.get(key);
      if (job) push({ ...job, controller: new AbortController(), anyway: true });
    },
    [push],
  );

  const cancel = useCallback(
    (key: string) => {
      jobs.current.get(key)?.controller.abort();
      forget(key);
    },
    [forget],
  );

  useEffect(() => {
    const all = jobs.current;
    return () => {
      for (const job of all.values()) job.controller.abort();
      // Emptied, so React's development double mount starts clean.
      queue.current = [];
    };
  }, []);

  const busy = Object.values(uploads).some((u) => !['failed', 'unplayable'].includes(u.phase));
  return { uploads, add, retry, cancel, busy };
}

export type Uploads = ReturnType<typeof useUploads>;
