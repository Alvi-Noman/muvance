import { useEffect, useRef } from 'react';

interface UiBridge {
  send(channel: string, ...args: unknown[]): void;
  invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T>;
  on(channel: string, callback: (...args: unknown[]) => void): () => void;
}

interface PageBridge {
  call<T = unknown>(method: string, ...args: unknown[]): Promise<T>;
  on(callback: (name: string, payload: unknown) => void): () => void;
}

declare global {
  interface Window {
    muvance?: UiBridge;
    muvancePage?: PageBridge;
  }
}

const missing = (): never => {
  throw new Error('Muvance bridge unavailable');
};

/** Bridge for the browser UI (tab strip, toolbar, overlay). */
export const ui: UiBridge = window.muvance ?? {
  send: () => {},
  invoke: missing,
  on: () => () => {},
};

/** Bridge for built-in pages (muvance://settings, …). */
export const page: PageBridge = window.muvancePage ?? {
  call: missing,
  on: () => () => {},
};

export function useUiEvent<T extends unknown[]>(
  channel: string,
  callback: (...args: T) => void,
): void {
  const ref = useRef(callback);
  useEffect(() => {
    ref.current = callback;
  });
  useEffect(() => ui.on(channel, (...args) => ref.current(...(args as T))), [channel]);
}

export function usePageEvent(name: string, callback: (payload: unknown) => void): void {
  const ref = useRef(callback);
  useEffect(() => {
    ref.current = callback;
  });
  useEffect(
    () =>
      page.on((event, payload) => {
        if (event === name) ref.current(payload);
      }),
    [name],
  );
}
