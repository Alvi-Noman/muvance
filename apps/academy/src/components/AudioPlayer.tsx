import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import type { AcademyColor } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { clock } from '@/lib/format';
import { Spinner } from '@/ui';
import { Cover } from './Cover';
import { Scrubber } from './Scrubber';
import { isTyping, speeds, useMedia, useMediaSession, type PlayerHandle } from './useMedia';

/** Recordings too long to read before uploading get an even waveform. */
const plain = Array.from({ length: 96 }, (_, i) => 38 + Math.round(22 * Math.sin(i / 3)));

const round =
  'inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-sunken hover:text-ink [&>svg]:size-5';

export function AudioPlayer({
  src,
  title,
  course,
  peaks,
  start,
  length,
  autoPlay,
  marks,
  onSave,
  onWatched,
  onEnd,
  handle,
}: {
  src: string;
  title: string;
  course: { id: string; title: string; color: AcademyColor; coverId: string | null };
  peaks: number[] | null;
  start: number;
  length: number | null;
  autoPlay: boolean;
  marks: number[];
  onSave: (position: number) => void;
  onWatched: () => void;
  onEnd: () => void;
  handle: Ref<PlayerHandle>;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const { state, events, toggle, seek, skip, setRate } = useMedia({
    ref: audio,
    start,
    length,
    onSave,
    onWatched,
    onEnd,
  });
  useMediaSession(title, course.title, skip);
  useImperativeHandle(handle, () => ({ time: () => audio.current?.currentTime ?? 0, seek }), [
    seek,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      if (e.key === ' ' && (e.target as HTMLElement).closest('button, a, [role="tab"]')) return;
      const keys: Record<string, () => void> = {
        ' ': toggle,
        k: toggle,
        j: () => skip(-10),
        l: () => skip(10),
        ArrowLeft: () => skip(-5),
        ArrowRight: () => skip(5),
      };
      const run = keys[e.key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [skip, toggle]);

  const bars = peaks?.length ? peaks : plain;
  const nextSpeed = speeds[(speeds.indexOf(state.rate) + 1) % speeds.length]!;

  return (
    <div
      data-testid="audio-player"
      className="flex flex-col gap-6 bg-surface p-5 ring-1 ring-line sm:flex-row sm:items-center sm:gap-8 sm:rounded-2xl sm:p-8"
    >
      <audio ref={audio} src={src} autoPlay={autoPlay} preload="metadata" {...events} />
      <Cover
        id={course.id}
        color={course.color}
        coverId={course.coverId}
        className="aspect-square w-28 shrink-0 rounded-2xl object-cover sm:w-48"
      />
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 font-display text-xl font-semibold tracking-tight sm:text-2xl">
          {title}
        </h1>
        {state.failed ? (
          <p className="mt-6 text-sm leading-6 text-danger">
            This audio won’t play here. Check your connection and reload; if it still won’t, ask for
            it to be uploaded again as an MP3.
          </p>
        ) : (
          <>
            <Scrubber
              time={state.time}
              duration={state.duration}
              onSeek={seek}
              className="relative mt-6 flex h-16 cursor-pointer items-center gap-[2px] sm:gap-[3px]"
            >
              {(played) => (
                <>
                  {bars.map((p, i) => (
                    <span
                      key={i}
                      className={cn(
                        'min-w-0 flex-1 rounded-full',
                        i / bars.length < played ? 'bg-accent' : 'bg-ink/15',
                      )}
                      style={{ height: `${Math.max(5, p)}%` }}
                    />
                  ))}
                  {state.duration > 0 &&
                    marks.map((m, i) => (
                      <span
                        key={`mark${i}`}
                        className="absolute -bottom-1.5 size-1.5 -translate-x-1/2 rounded-full bg-amber-500"
                        style={{ left: `${(m / state.duration) * 100}%` }}
                      />
                    ))}
                </>
              )}
            </Scrubber>
            <div className="mt-2 flex justify-between text-xs text-muted tabular-nums">
              <span>{clock(state.time)}</span>
              <span>{clock(state.duration)}</span>
            </div>
            <div className="mt-3 flex items-center justify-center gap-2 sm:justify-start">
              <button
                type="button"
                onClick={() => skip(-10)}
                aria-label="Back 10 seconds"
                className={round}
              >
                <RotateCcw />
              </button>
              <button
                type="button"
                onClick={toggle}
                aria-label={state.playing ? 'Pause' : 'Play'}
                className="inline-flex size-14 items-center justify-center rounded-full bg-ink text-canvas transition hover:scale-105"
              >
                {state.waiting && state.playing ? (
                  <Spinner className="size-6" />
                ) : state.playing ? (
                  <Pause className="size-6 fill-current" />
                ) : (
                  <Play className="ml-0.5 size-6 fill-current" />
                )}
              </button>
              <button
                type="button"
                onClick={() => skip(10)}
                aria-label="Forward 10 seconds"
                className={round}
              >
                <RotateCw />
              </button>
              <button
                type="button"
                onClick={() => setRate(nextSpeed)}
                aria-label={`Speed ${state.rate}. Change to ${nextSpeed}`}
                className="ml-1 h-9 min-w-14 rounded-full bg-sunken px-3 text-[13px] font-semibold tabular-nums hover:bg-line"
              >
                {state.rate}×
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
