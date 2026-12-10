import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import {
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { clock } from '@/lib/format';
import { Spinner } from '@/ui';
import { Scrubber } from './Scrubber';
import { isTyping, speeds, useMedia, useMediaSession, type PlayerHandle } from './useMedia';

interface Props {
  src: string;
  poster: string | null;
  title: string;
  course: string;
  start: number;
  length: number | null;
  autoPlay: boolean;
  /** Moments with one of your notes, shown on the timeline. */
  marks: number[];
  next: { title: string; go: () => void } | null;
  onSave: (position: number) => void;
  onWatched: () => void;
  onEnd: () => void;
  handle: Ref<PlayerHandle>;
}

const control =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-white/90 transition hover:bg-white/15 hover:text-white focus-visible:outline-white [&>svg]:size-5';

const NEXT_AFTER = 6;

/** At the end: the next lesson starts by itself unless you stop it. */
function UpNext({ next, onStay }: { next: NonNullable<Props['next']>; onStay: () => void }) {
  const [left, setLeft] = useState(NEXT_AFTER);
  const go = useRef(next.go);
  useEffect(() => {
    go.current = next.go;
  });
  useEffect(() => {
    const timer = setTimeout(() => (left > 1 ? setLeft(left - 1) : go.current()), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return (
    <div className="animate-fade-in absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/80 p-6 text-center text-white">
      <p className="text-sm text-white/70">Next lesson in {left}</p>
      <p className="mt-1 line-clamp-2 max-w-md font-display text-xl font-semibold tracking-tight sm:text-2xl">
        {next.title}
      </p>
      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onStay}
          className="h-10 rounded-xl bg-white/15 px-4 text-sm font-medium hover:bg-white/25"
        >
          Stay here
        </button>
        <button
          type="button"
          onClick={next.go}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium text-black hover:bg-white/85"
        >
          <Play className="size-4 fill-current" /> Play now
        </button>
      </div>
    </div>
  );
}

export function VideoPlayer(props: Props) {
  const {
    src,
    poster,
    title,
    course,
    start,
    length,
    autoPlay,
    marks,
    next,
    onSave,
    onWatched,
    onEnd,
    handle,
  } = props;
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { state, events, toggle, seek, skip, setRate, setVolume, toggleMute } = useMedia({
    ref: video,
    start,
    length,
    onSave,
    onWatched,
    onEnd,
  });
  const [fullscreen, setFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [stay, setStay] = useState(false);
  const [bump, setBump] = useState({ n: 0, play: true });
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useMediaSession(title, course, skip);

  useImperativeHandle(handle, () => ({ time: () => video.current?.currentTime ?? 0, seek }), [
    seek,
  ]);

  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), 2600);
  }, []);
  useEffect(() => () => clearTimeout(idleTimer.current), []);

  const toggleShown = useCallback(() => {
    const play = video.current?.paused ?? true;
    setBump((b) => ({ n: b.n + 1, play }));
    toggle();
  }, [toggle]);

  const toggleFullscreen = useCallback(() => {
    const el = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (box.current?.requestFullscreen) void box.current.requestFullscreen().catch(() => {});
    else el?.webkitEnterFullscreen?.(); // iPhone
  }, []);

  const togglePip = useCallback(() => {
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
    else void video.current?.requestPictureInPicture?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === box.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const el = video.current;
      if (!el) return;
      // A focused button keeps its own space bar.
      if (e.key === ' ' && (e.target as HTMLElement).closest('button, a, [role="tab"]')) return;
      // Up and down scroll the page, unless the video fills the screen.
      if (/^Arrow(Up|Down)$/.test(e.key) && !document.fullscreenElement) return;
      const speed = (step: number) => {
        const i = speeds.findIndex((s) => s >= el.playbackRate);
        setRate(speeds[Math.min(speeds.length - 1, Math.max(0, i + step))]!);
      };
      const keys: Record<string, () => void> = {
        ' ': toggleShown,
        k: toggleShown,
        j: () => skip(-10),
        l: () => skip(10),
        arrowleft: () => skip(-5),
        arrowright: () => skip(5),
        arrowup: () => setVolume(el.volume + 0.1),
        arrowdown: () => setVolume(el.volume - 0.1),
        m: toggleMute,
        f: toggleFullscreen,
        p: togglePip,
        '>': () => speed(1),
        '<': () => speed(-1),
      };
      const run = /^\d$/.test(e.key)
        ? () => seek(((el.duration || 0) * Number(e.key)) / 10)
        : keys[e.key.toLowerCase()];
      if (!run) return;
      e.preventDefault();
      run();
      wake();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [seek, setRate, setVolume, skip, toggleFullscreen, toggleMute, togglePip, toggleShown, wake]);

  const hidden = idle && state.playing && !speedOpen;
  const VolumeIcon =
    state.muted || !state.volume ? VolumeX : state.volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={box}
      data-testid="video-player"
      onPointerMove={(e) => e.pointerType !== 'touch' && wake()}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setIdle(true)}
      className={cn(
        'relative aspect-video max-h-[calc(100dvh-13rem)] w-full overflow-hidden bg-black select-none sm:rounded-2xl',
        fullscreen && 'max-h-none sm:rounded-none',
        hidden && 'cursor-none',
      )}
    >
      <video
        ref={video}
        src={src}
        poster={poster ?? undefined}
        autoPlay={autoPlay}
        playsInline
        preload="metadata"
        onClick={(e) => {
          // A tap on a phone shows or hides the controls; a click on a computer plays or pauses.
          if ((e.nativeEvent as globalThis.PointerEvent).pointerType !== 'touch') toggleShown();
          else if (hidden) wake();
          else setIdle(true);
        }}
        onDoubleClick={toggleFullscreen}
        {...events}
        className="size-full"
      />

      {bump.n > 0 && (
        <span
          key={bump.n}
          className="animate-bump pointer-events-none absolute top-1/2 left-1/2 -mt-9 -ml-9 flex size-[72px] items-center justify-center rounded-full bg-black/55 text-white"
        >
          {bump.play ? (
            <Play className="size-8 fill-current" />
          ) : (
            <Pause className="size-8 fill-current" />
          )}
        </span>
      )}

      {state.waiting && state.playing && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-white">
          <Spinner className="size-11 border-[3px]" />
        </span>
      )}

      {state.failed ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black p-6 text-center text-white">
          <p className="font-medium">This video won’t play here</p>
          <p className="mt-1 max-w-sm text-sm leading-6 text-white/70">
            Check your connection and reload. If it still won’t play, your browser may not support
            its format: try Chrome, or ask for it to be uploaded again as an MP4.
          </p>
        </div>
      ) : state.ended && next && !stay ? (
        <UpNext next={next} onStay={() => setStay(true)} />
      ) : (
        !state.playing && (
          <button
            type="button"
            onClick={toggle}
            aria-label={state.ended ? 'Play again' : 'Play video'}
            className="absolute top-1/2 left-1/2 z-30 -mt-9 -ml-9 flex size-[72px] items-center justify-center rounded-full bg-white text-black max-sm:size-14 max-sm:-mt-9 max-sm:-ml-7 shadow-2xl transition hover:scale-105"
          >
            {state.ended ? (
              <RotateCcw className="size-7" />
            ) : (
              <Play className="ml-1 size-8 fill-current" />
            )}
          </button>
        )
      )}

      {!state.failed && (
        <div
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-black/80 to-transparent px-3 pt-14 pb-2 text-white transition-opacity duration-300 sm:px-4 [&>*]:pointer-events-auto',
            hidden && 'opacity-0 [&>*]:pointer-events-none',
          )}
          onFocus={wake}
        >
          <Scrubber
            time={state.time}
            duration={state.duration}
            onSeek={seek}
            className="group/bar relative flex h-5 cursor-pointer items-center focus-visible:outline-white"
          >
            {(played) => (
              <>
                <span className="relative h-1 w-full rounded-full bg-white/25 transition-[height] group-hover/bar:h-1.5">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-white/35"
                    style={{
                      width: `${state.duration ? (state.buffered / state.duration) * 100 : 0}%`,
                    }}
                  />
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-[#5b7dff]"
                    style={{ width: `${played * 100}%` }}
                  />
                  {state.duration > 0 &&
                    marks.map((m, i) => (
                      <span
                        key={i}
                        className="absolute -inset-y-0.5 w-[3px] rounded-full bg-amber-300"
                        style={{ left: `${(m / state.duration) * 100}%` }}
                      />
                    ))}
                </span>
                <span
                  className="absolute size-3.5 -translate-x-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100"
                  style={{ left: `${played * 100}%` }}
                />
              </>
            )}
          </Scrubber>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className={control}
              onClick={toggle}
              aria-label={state.playing ? 'Pause' : 'Play'}
            >
              {state.playing ? (
                <Pause className="fill-current" />
              ) : (
                <Play className="fill-current" />
              )}
            </button>
            <button
              type="button"
              className={control}
              onClick={() => skip(-10)}
              aria-label="Back 10 seconds"
            >
              <RotateCcw />
            </button>
            <button
              type="button"
              className={control}
              onClick={() => skip(10)}
              aria-label="Forward 10 seconds"
            >
              <RotateCw />
            </button>
            <div className="group/volume hidden items-center sm:flex">
              <button
                type="button"
                className={control}
                onClick={toggleMute}
                aria-label={state.muted ? 'Unmute' : 'Mute'}
              >
                <VolumeIcon />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.muted ? 0 : state.volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
                className="h-1 w-0 cursor-pointer opacity-0 accent-white transition-all group-hover/volume:mr-2 group-hover/volume:w-20 group-hover/volume:opacity-100 focus-visible:mr-2 focus-visible:w-20 focus-visible:opacity-100"
              />
            </div>
            <span className="ml-1.5 text-xs font-medium text-white/90 tabular-nums">
              {clock(state.time)}
              <span className="text-white/60"> / {clock(state.duration)}</span>
            </span>
            <span className="flex-1" />
            <div className="relative">
              {speedOpen && (
                <div className="animate-pop absolute right-0 bottom-full mb-2 min-w-24 rounded-xl bg-black/90 p-1 ring-1 ring-white/15">
                  {speeds.toReversed().map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setRate(s);
                        setSpeedOpen(false);
                      }}
                      className={cn(
                        'block w-full rounded-lg px-3 py-1.5 text-left text-sm tabular-nums hover:bg-white/15',
                        s === state.rate && 'bg-white/15 font-semibold',
                      )}
                    >
                      {s === 1 ? 'Normal' : `${s}×`}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className={cn(
                  control,
                  'w-auto min-w-9 px-2 text-[13px] font-semibold tabular-nums',
                )}
                onClick={() => setSpeedOpen((o) => !o)}
                aria-label="Speed"
                aria-expanded={speedOpen}
              >
                {state.rate}×
              </button>
            </div>
            {next && (
              <button
                type="button"
                className={control}
                onClick={next.go}
                aria-label={`Next lesson: ${next.title}`}
              >
                <SkipForward className="fill-current" />
              </button>
            )}
            {document.pictureInPictureEnabled && (
              <button
                type="button"
                className={cn(control, 'hidden sm:inline-flex')}
                onClick={togglePip}
                aria-label="Small window"
              >
                <PictureInPicture2 />
              </button>
            )}
            <button
              type="button"
              className={control}
              onClick={toggleFullscreen}
              aria-label={fullscreen ? 'Leave full screen' : 'Full screen'}
            >
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
