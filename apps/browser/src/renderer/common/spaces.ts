import type { SpaceColor } from '../../shared/types';

/** Two-stop neon gradient for each space colour. */
export const SPACE_HUES: Record<SpaceColor, [string, string]> = {
  violet: ['#8b7bff', '#3ad6ff'],
  cyan: ['#2fd0ff', '#34e3a0'],
  emerald: ['#2fe39b', '#2fd0ff'],
  amber: ['#ffb02e', '#ff5f8f'],
  rose: ['#ff5f8f', '#a77bff'],
  blue: ['#4d8dff', '#8b7bff'],
};

/** Applies a space's colours to the page (drives --space / --space-2 in the CSS). */
export function applySpaceColor(color: SpaceColor | null): void {
  const root = document.documentElement;
  if (!color) {
    root.style.removeProperty('--space');
    root.style.removeProperty('--space-2');
    return;
  }
  const [a, b] = SPACE_HUES[color];
  root.style.setProperty('--space', a);
  root.style.setProperty('--space-2', b);
}

export function spaceGradient(color: SpaceColor): string {
  const [a, b] = SPACE_HUES[color];
  return `linear-gradient(135deg, ${a}, ${b})`;
}
