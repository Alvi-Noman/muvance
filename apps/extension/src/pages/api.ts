import { useCallback, useEffect, useState } from 'react';
import type { Api } from '../lib/types';

/** Calls the background, e.g. `api.signIn(name, password)`. */
export const api = new Proxy({} as Api, {
  get:
    (_target, method) =>
    async (...args: unknown[]) => {
      const answer = (await chrome.runtime.sendMessage({ method, args })) as
        { value?: unknown; error?: string } | undefined;
      if (!answer || answer.error) throw new Error(answer?.error ?? 'Muvance is starting.');
      return answer.value;
    },
});

/** A value from the background, loaded again whenever the extension's saved data changes. */
export function useLive<T>(load: () => Promise<T>): [T | null, () => void] {
  const [value, setValue] = useState<T | null>(null);
  const refresh = useCallback(() => {
    load().then(setValue, () => {});
  }, [load]);
  useEffect(() => {
    refresh();
    chrome.storage.onChanged.addListener(refresh);
    return () => chrome.storage.onChanged.removeListener(refresh);
  }, [refresh]);
  return [value, refresh];
}

export const loadStatus = () => api.status();
export const loadLauncher = () => api.launcher();
