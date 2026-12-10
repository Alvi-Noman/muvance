import type { AcademyColor } from '@muvance/shared';
import { cn } from '@/lib/cn';
import { fileUrl } from '@/lib/queries';

/** Background, then the three bars of the logo from back to front. */
const palette: Record<AcademyColor, [string, string, string, string]> = {
  blue: ['#1d3fd6', '#2f5bff', '#5f82ff', '#a9bcff'],
  violet: ['#4c24b8', '#6d3fe0', '#9069f2', '#c9b5ff'],
  rose: ['#b01e4b', '#dc3766', '#f26a90', '#ffc0d0'],
  orange: ['#b8480c', '#e0651d', '#f58f4e', '#ffd0ae'],
  green: ['#0d5f3f', '#178257', '#3fae80', '#a9e2c8'],
  teal: ['#0b5563', '#127a8c', '#3ba5b7', '#aadfe8'],
  ink: ['#161618', '#2a2a2e', '#46464d', '#85858f'],
};

export const colorOf = (color: AcademyColor) => palette[color][1];
/** Dark enough for white text. */
export const deepOf = (color: AcademyColor) => palette[color][0];

/** The same course always gets the same picture. */
function hash(text: string) {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** A course's picture: the one uploaded, or the logo's bars, huge, in the course's colour. */
export function Cover({
  id,
  color,
  coverId,
  className,
}: {
  id: string;
  color: AcademyColor;
  coverId: string | null;
  className?: string;
}) {
  if (coverId)
    return (
      <img
        src={fileUrl(coverId)}
        alt=""
        className={cn('bg-sunken object-cover', className)}
        draggable={false}
      />
    );
  const [back, ...bars] = palette[color];
  const h = hash(id);
  const heights = [46 + (h % 34), 60 + ((h >> 5) % 46), 96 + ((h >> 10) % 60)];
  const left = 40 + ((h >> 15) % 70);
  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      className={cn('block', className)}
      aria-hidden
    >
      <rect width="320" height="180" fill={back} />
      {bars.map((fill, i) => {
        // Every bar leans like the logo's: 0.41 across for each 1 up.
        const top = 180 - heights[i]!;
        const x = left + i * 76;
        const lean = heights[i]! * 0.41;
        return <path key={fill} d={`M${x + lean} ${top}h62L${x + 62} 180H${x}Z`} fill={fill} />;
      })}
    </svg>
  );
}
