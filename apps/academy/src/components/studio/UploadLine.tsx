import { bytes } from '@/lib/format';
import type { Uploads, UploadState } from '@/lib/useUploads';

/** An upload's progress, and what to do when it stops. */
export function UploadLine({
  uploadKey,
  upload,
  uploads,
}: {
  uploadKey: string;
  upload: UploadState;
  uploads: Uploads;
}) {
  const percent = upload.size ? Math.floor((upload.sent / upload.size) * 100) : 0;
  const text = {
    queued: 'Waiting to upload',
    reading: 'Reading the file',
    sending: `Uploading ${percent}% of ${bytes(upload.size)}`,
    offline: `Connection lost at ${percent}%. It carries on by itself.`,
    unplayable: 'Browsers can’t play this format. Export it as an MP4 (H.264) and replace it.',
    failed: upload.error ?? 'The upload failed',
  }[upload.phase];
  const stopped = upload.phase === 'failed' || upload.phase === 'unplayable';
  const link = 'font-medium underline underline-offset-2 hover:opacity-70';
  return (
    <span className="block text-xs leading-5" onClick={(e) => e.stopPropagation()}>
      <span className={stopped ? 'text-danger' : 'text-muted'}>{text}</span>{' '}
      <span className="inline-flex gap-3">
        {stopped && (
          <button type="button" className={link} onClick={() => uploads.retry(uploadKey)}>
            {upload.phase === 'unplayable' ? 'Upload anyway' : 'Try again'}
          </button>
        )}
        <button
          type="button"
          className={`${link} text-muted`}
          onClick={() => uploads.cancel(uploadKey)}
        >
          Cancel
        </button>
      </span>
      {!stopped && (
        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-ink/10">
          <span
            className="block h-full rounded-full bg-accent transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
    </span>
  );
}
