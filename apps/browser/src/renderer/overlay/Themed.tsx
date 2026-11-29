import { useState, type ReactNode } from 'react';
import type { SpaceColor } from '../../shared/types';
import { useUiEvent } from '../common/api';
import { applySpaceColor } from '../common/spaces';

/** Follows the colour of the space on screen. */
export function Themed({ children }: { children: ReactNode }) {
  const [, force] = useState(0);
  useUiEvent<[{ color: SpaceColor | null; isPrivate: boolean }]>('overlay:theme', (theme) => {
    document.documentElement.classList.toggle('private', theme.isPrivate);
    applySpaceColor(theme.color);
    force((n) => n + 1);
  });
  return children;
}
