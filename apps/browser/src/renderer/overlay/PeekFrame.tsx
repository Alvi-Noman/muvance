import { ExternalLink, X } from 'lucide-react';
import { useState } from 'react';
import type { PeekState } from '../../shared/types';
import { hostOf } from '../../shared/url';
import { ui, useUiEvent } from '../common/api';

/**
 * Backdrop and controls around a Peek preview (Shift+click on a link).
 * The previewed page itself is a separate view placed 56px below the top.
 */
export function PeekFrame() {
  const [peek, setPeek] = useState<PeekState>({ url: '', title: '', loading: true });
  useUiEvent<[PeekState]>('overlay:peek', setPeek);

  return (
    <div
      className="fixed inset-0 rounded-[10px] bg-black/45"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) ui.send('peek:close');
      }}
    >
      <div className="pointer-events-none absolute inset-x-0 top-[10px] flex justify-center">
        <div className="pointer-events-auto glow flex h-9 max-w-[min(720px,90%)] items-center gap-2 rounded-full border border-line bg-[var(--chrome-solid)] py-1 pr-1 pl-4 shadow-pop">
          <span className="font-display text-[10.5px] font-semibold tracking-[0.18em] text-[var(--space)] uppercase">
            Peek
          </span>
          <span className="min-w-0 truncate text-[12.5px]">
            {peek.loading ? 'Loading…' : peek.title || hostOf(peek.url)}
          </span>
          <span className="hidden shrink-0 text-[12px] text-faint sm:inline">
            {hostOf(peek.url)}
          </span>
          <button
            type="button"
            className="ml-1 flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[var(--space)] to-[var(--space-2)] px-3 text-[12px] font-semibold text-white hover:brightness-110"
            onClick={() => ui.send('peek:open-tab')}
          >
            <ExternalLink className="size-3.5" /> Open as tab
          </button>
          <button
            type="button"
            aria-label="Close peek (Esc)"
            title="Close (Esc)"
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-hover hover:text-fg"
            onClick={() => ui.send('peek:close')}
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
