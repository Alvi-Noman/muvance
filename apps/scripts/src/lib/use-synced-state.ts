'use client';

import { useState } from 'react';

/** Local state that resets whenever `source` changes (e.g. after router.refresh()). */
export function useSyncedState<S, T = S>(source: S, derive?: (s: S) => T) {
  const make = () => (derive ? derive(source) : (source as unknown as T));
  const [state, setState] = useState<T>(make);
  const [prev, setPrev] = useState(source);
  if (prev !== source) {
    setPrev(source);
    setState(make());
  }
  return [state, setState] as const;
}
