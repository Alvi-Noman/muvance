import type { AcademyLessonKind } from '@muvance/shared';

/** What an uploaded file becomes, by its type or (when the browser doesn't know) its ending. */
export function kindOf(file: Pick<File, 'name' | 'type'>): AcademyLessonKind {
  const ending = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (
    file.type.startsWith('video/') ||
    ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi'].includes(ending)
  )
    return 'video';
  if (
    file.type.startsWith('audio/') ||
    ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'opus', 'flac'].includes(ending)
  )
    return 'audio';
  if (file.type === 'application/pdf' || ending === 'pdf') return 'pdf';
  return 'file';
}

/** The type the player should be told. Browsers leave it out, or use one others don't know. */
export function contentTypeOf(file: Pick<File, 'name' | 'type'>) {
  const ending = file.name.split('.').pop()?.toLowerCase() ?? '';
  const known: Record<string, string> = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: kindOf(file) === 'audio' ? 'audio/webm' : 'video/webm',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    aac: 'audio/aac',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    pdf: 'application/pdf',
  };
  return known[ending] ?? (file.type || 'application/octet-stream');
}

/** "01 - Welcome_to the team.mp4" → "Welcome to the team". */
export function titleFrom(name: string) {
  const bare = name
    .replace(/\.[a-z\d]{1,5}$/i, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const title = bare.replace(/^\d{1,3}\s*[-.)]+\s*(?=\S)/, '');
  return (title || bare || name).slice(0, 200);
}

/** 01, 02, … 10 in the order people mean, not 1, 10, 2. */
export const byName = (a: File, b: File) =>
  a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

export interface Probe {
  durationSec: number | null;
  /** A still from a video, as a JPEG. */
  still: Blob | null;
  peaks: number[] | null;
  /** This browser can't play it, so others on the team probably can't either. */
  unplayable: boolean;
}

const nothing: Probe = { durationSec: null, still: null, peaks: null, unplayable: false };

const once = (el: HTMLMediaElement, event: string, ms: number) =>
  new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      el.removeEventListener(event, yes);
      el.removeEventListener('error', no);
      resolve(ok);
    };
    const yes = () => finish(true);
    const no = () => finish(false);
    const timer = setTimeout(no, ms);
    el.addEventListener(event, yes);
    el.addEventListener('error', no);
  });

/** Reads a video's or audio's length, a still and its waveform, before it's uploaded. */
export async function probe(file: File): Promise<Probe> {
  const kind = kindOf(file);
  if (kind !== 'video' && kind !== 'audio') return nothing;
  const url = URL.createObjectURL(file);
  const el = document.createElement(kind);
  el.preload = 'auto';
  el.muted = true;
  try {
    const loaded = once(el, 'loadeddata', 20_000);
    el.src = url;
    const ok = await loaded;
    // Screen recordings made in a browser don't say how long they are until read to the end.
    if (ok && el.duration === Infinity) {
      const known = once(el, 'durationchange', 8000);
      el.currentTime = 1e7;
      await known;
    }
    const durationSec = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null;
    if (el.error) return { ...nothing, unplayable: true };
    if (!ok) return { ...nothing, durationSec };
    if (el instanceof HTMLVideoElement) {
      // Sound without a picture: the video inside is in a format this browser can't show.
      if (!el.videoWidth) return { ...nothing, durationSec, unplayable: true };
      return { durationSec, still: await stillOf(el), peaks: null, unplayable: false };
    }
    return { durationSec, still: null, peaks: await peaksOf(file), unplayable: false };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}

async function stillOf(video: HTMLVideoElement): Promise<Blob | null> {
  try {
    // A little way in: the first frame is often black.
    const at = Math.min(8, (video.duration || 0) * 0.15);
    if (at > 0.1) {
      const seeked = once(video, 'seeked', 10_000);
      video.currentTime = at;
      await seeked;
    }
    const width = Math.min(960, video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round((width * video.videoHeight) / video.videoWidth);
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  } catch {
    return null;
  }
}

const PEAKS = 96;
/** Decoding needs the whole sound in memory, so very long recordings get a plain waveform. */
const PEAKS_MAX_BYTES = 80 * 1024 * 1024;

async function peaksOf(file: File): Promise<number[] | null> {
  if (file.size > PEAKS_MAX_BYTES) return null;
  // A low sample rate keeps an hour-long recording small.
  const context = new OfflineAudioContext(1, 1, 8000);
  try {
    const sound = await context.decodeAudioData(await file.arrayBuffer());
    const data = sound.getChannelData(0);
    const size = Math.max(1, Math.floor(data.length / PEAKS));
    const loudness = Array.from({ length: PEAKS }, (_, i) => {
      let sum = 0;
      const end = Math.min(data.length, (i + 1) * size);
      for (let j = i * size; j < end; j++) sum += data[j]! ** 2;
      return Math.sqrt(sum / size);
    });
    const loudest = Math.max(...loudness) || 1;
    return loudness.map((l) => Math.round((l / loudest) * 100));
  } catch {
    return null;
  }
}

/** A cover picture, made small enough to load quickly. */
export async function shrinkImage(file: File, maxWidth = 1600): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('That picture could not be read. Use a JPG, PNG or WebP.');
  });
  const scale = Math.min(1, maxWidth / image.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('That picture could not be read.'))),
      'image/jpeg',
      0.86,
    ),
  );
}
