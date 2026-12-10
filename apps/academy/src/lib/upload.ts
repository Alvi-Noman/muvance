import {
  ACADEMY_CHUNK_BYTES,
  type AcademyFileDto,
  type AcademyUploadInput,
  type ApiError,
} from '@muvance/shared';
import { api, ApiClientError } from './api-client';
import { contentTypeOf } from './media';

/**
 * Sends a file in pieces. A dropped connection waits and carries on from what the server has;
 * choosing the same file again after closing the page carries on too.
 */

export interface UploadOptions {
  courseId: string;
  durationSec?: number | null;
  peaks?: number[] | null;
  signal?: AbortSignal;
  onProgress?: (sent: number, total: number) => void;
  /** The connection dropped (true) or is back (false). */
  onWaiting?: (waiting: boolean) => void;
}

const MAX_TRIES = 12;

const resumeKey = (courseId: string, file: File) =>
  `academy-upload:${courseId}:${file.name}:${file.size}:${file.lastModified}`;

export async function uploadFile(file: File, options: UploadOptions): Promise<AcademyFileDto> {
  const { courseId, signal, onProgress, onWaiting } = options;
  const key = resumeKey(courseId, file);
  let stored = await unfinished(key);
  if (!stored) {
    stored = await api.post<AcademyFileDto>('/academy/files', {
      courseId,
      name: file.name,
      size: file.size,
      contentType: contentTypeOf(file),
      durationSec: options.durationSec ?? null,
      peaks: options.peaks ?? null,
    } satisfies AcademyUploadInput);
    localStorage.setItem(key, stored.id);
  }

  let tries = 0;
  onProgress?.(stored.received, file.size);
  while (stored.received < file.size) {
    signal?.throwIfAborted();
    const offset: number = stored.received;
    try {
      stored = await sendPiece(
        stored.id,
        offset,
        file.slice(offset, offset + ACADEMY_CHUNK_BYTES),
        (sent) => onProgress?.(offset + sent, file.size),
        signal,
      );
      if (tries) onWaiting?.(false);
      tries = 0;
    } catch (error) {
      signal?.throwIfAborted();
      const refused =
        error instanceof ApiClientError &&
        error.status >= 400 &&
        error.status < 500 &&
        ![408, 429].includes(error.status);
      if (refused || ++tries > MAX_TRIES) throw error;
      onWaiting?.(true);
      await pause(Math.min(30_000, 1000 * 2 ** (tries - 1)), signal);
      // The piece may have arrived even though its answer didn't.
      stored = await api
        .get<AcademyFileDto>(`/academy/files/${stored.id}/info`)
        .catch(() => stored!);
    }
  }
  localStorage.removeItem(key);
  return stored;
}

async function unfinished(key: string) {
  const id = localStorage.getItem(key);
  if (!id) return null;
  try {
    return await api.get<AcademyFileDto>(`/academy/files/${id}/info`);
  } catch (error) {
    // Cleaned up since: start again. Anything else will be tried again by the upload.
    if (error instanceof ApiClientError && error.status === 404) localStorage.removeItem(key);
    return null;
  }
}

/** One piece, with progress while it's on its way (fetch can't report that). */
function sendPiece(
  id: string,
  offset: number,
  data: Blob,
  onSent: (bytes: number) => void,
  signal?: AbortSignal,
) {
  return new Promise<AcademyFileDto>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const done = () => signal?.removeEventListener('abort', abort);
    xhr.open('PUT', api.url(`/academy/files/${id}?offset=${offset}`));
    xhr.withCredentials = true;
    xhr.responseType = 'json';
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => onSent(e.loaded);
    xhr.onload = () => {
      done();
      if (xhr.status >= 200 && xhr.status < 300) return resolve(xhr.response as AcademyFileDto);
      const body = xhr.response as ApiError | null;
      reject(new ApiClientError(xhr.status, body?.error?.message ?? 'The upload failed'));
    };
    xhr.onerror = () => {
      done();
      reject(new Error('The connection dropped'));
    };
    xhr.onabort = () => {
      done();
      reject(new DOMException('Stopped', 'AbortError'));
    };
    signal?.addEventListener('abort', abort);
    xhr.send(data);
  });
}

/** Waits, but not once the connection is back. */
function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      window.removeEventListener('online', finish);
      signal?.removeEventListener('abort', stop);
      resolve();
    };
    const stop = () => {
      reject(new DOMException('Stopped', 'AbortError'));
      finish();
    };
    const timer = setTimeout(finish, ms);
    window.addEventListener('online', finish);
    signal?.addEventListener('abort', stop);
  });
}
