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

/** The space on screen tints the window's glow (--space-tint); the accent stays HUD cyan. */
export function applySpaceColor(color: SpaceColor | null): void {
  const root = document.documentElement;
  if (!color) root.style.removeProperty('--space-tint');
  else root.style.setProperty('--space-tint', SPACE_HUES[color][0]);
}

export function spaceGradient(color: SpaceColor): string {
  const [a, b] = SPACE_HUES[color];
  return `linear-gradient(135deg, ${a}, ${b})`;
}
