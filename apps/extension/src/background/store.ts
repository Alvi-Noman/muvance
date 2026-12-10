/**
 * Values kept in chrome.storage.local. Chrome can stop the background at any time, so nothing that
 * matters lives only in memory.
 */
export interface Stored<T> {
  get(): Promise<T>;
  set(value: T): Promise<void>;
  update(change: (value: T) => T): Promise<T>;
}

/** Runs tasks one after another, so two events never overwrite each other's change. */
export function createQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  };
}

export function stored<T extends object>(key: string, initial: T): Stored<T> {
  const inOrder = createQueue();
  const read = async (): Promise<T> => ({
    ...initial,
    ...((await chrome.storage.local.get(key))[key] as Partial<T> | undefined),
  });
  const write = (value: T) => chrome.storage.local.set({ [key]: value });
  return {
    get: () => inOrder(read),
    set: (value) => inOrder(() => write(value)),
    update: (change) =>
      inOrder(async () => {
        const next = change(await read());
        await write(next);
        return next;
      }),
  };
}
