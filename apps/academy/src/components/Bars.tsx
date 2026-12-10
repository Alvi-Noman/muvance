import { cn } from '@/lib/cn';

/**
 * Progress in the shape of the logo: one leaning bar per lesson, filled as lessons are finished.
 * Long courses get a single bar instead.
 */
export function Bars({
  done,
  className,
  label,
}: {
  /** One per lesson, in order. */
  done: boolean[];
  className?: string;
  label?: string;
}) {
  const finished = done.filter(Boolean).length;
  const props = {
    role: 'progressbar',
    'aria-valuemin': 0,
    'aria-valuemax': done.length,
    'aria-valuenow': finished,
    'aria-label': label ?? 'Lessons finished',
  };
  if (done.length > 30)
    return (
      <div
        {...props}
        className={cn('h-1.5 -skew-x-[22deg] overflow-hidden bg-current/15', className)}
      >
        <div
          className="h-full bg-current"
          style={{ width: `${(finished / done.length) * 100}%` }}
        />
      </div>
    );
  return (
    <div {...props} className={cn('flex h-1.5 gap-[3px] px-px', className)}>
      {done.map((on, i) => (
        <span
          key={i}
          className={cn(
            'h-full min-w-0 flex-1 -skew-x-[22deg] rounded-[1px] bg-current transition-opacity duration-500',
            !on && 'opacity-15',
          )}
        />
      ))}
    </div>
  );
}
