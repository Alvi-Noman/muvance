import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { clock } from '@/lib/format';

/** The strip people drag to move through a video or audio. What it looks like is up to `children`. */
export function Scrubber({
  time,
  duration,
  onSeek,
  className,
  children,
}: {
  time: number;
  duration: number;
  onSeek: (seconds: number) => void;
  className?: string;
  children: (played: number) => ReactNode;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const share = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -5, ArrowRight: 5, PageDown: -60, PageUp: 60 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    onSeek(time + step);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${clock(time)} of ${clock(duration)}`}
      className={className}
      style={{ touchAction: 'none' }}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(share(e));
      }}
      onPointerMove={(e) => {
        setHover(share(e));
        if (drag !== null) setDrag(share(e));
      }}
      onPointerUp={(e) => {
        if (drag !== null) onSeek(share(e) * duration);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
    >
      {children(drag ?? (duration ? time / duration : 0))}
      {hover !== null && duration > 0 && (
        <span
          className="pointer-events-none absolute bottom-full mb-1.5 -translate-x-1/2 rounded-md bg-black/85 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums"
          style={{ left: `${Math.min(97, Math.max(3, hover * 100))}%` }}
        >
          {clock(hover * duration)}
        </span>
      )}
    </div>
  );
}
