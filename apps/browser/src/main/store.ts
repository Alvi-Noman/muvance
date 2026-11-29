import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * A small JSON file in the profile folder. Writes are debounced and atomic
 * (write to a temp file, then rename) so a crash never leaves half a file.
 */
export class JsonStore<T> {
  private data: T;
  private timer: NodeJS.Timeout | null = null;
  readonly file: string;

  constructor(name: string, defaults: T) {
    this.file = path.join(app.getPath('userData'), `${name}.json`);
    this.data = defaults;
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw) as T;
      this.data =
        defaults && typeof defaults === 'object' && !Array.isArray(defaults)
          ? { ...defaults, ...parsed }
          : parsed;
    } catch {
      // Missing or unreadable: start from the defaults.
    }
  }

  get(): T {
    return this.data;
  }

  set(next: T): void {
    this.data = next;
    this.scheduleSave();
  }

  update(fn: (current: T) => T): T {
    this.set(fn(this.data));
    return this.data;
  }

  private scheduleSave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error(`Could not save ${this.file}`, err);
    }
  }
}

const stores: JsonStore<unknown>[] = [];

export function createStore<T>(name: string, defaults: T): JsonStore<T> {
  const store = new JsonStore(name, defaults);
  stores.push(store as JsonStore<unknown>);
  return store;
}

export function flushAllStores(): void {
  for (const store of stores) store.flush();
}
