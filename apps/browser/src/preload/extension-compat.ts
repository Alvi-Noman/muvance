// Runs in extension pages and extension service workers, after the
// electron-chrome-extensions preload has added its APIs to `chrome`.
//
// Chromium now also exposes a native `browser` namespace. It is a separate object
// that lacks the APIs added to `chrome` (commands, action, tabs, ...), so
// extensions written as `self.browser || self.chrome` (uBlock Origin Lite, many
// cross-browser extensions) crash at startup. Point `browser` at `chrome`.
import { contextBridge } from 'electron';

const isExtensionContext =
  process.type === 'service-worker' ||
  (typeof location !== 'undefined' && location.href.startsWith('chrome-extension://'));

if (isExtensionContext && 'executeInMainWorld' in contextBridge) {
  contextBridge.executeInMainWorld({
    func: () => {
      const g = globalThis as unknown as { chrome?: object; browser?: Record<string, unknown> };
      if (!g.chrome || g.browser === g.chrome) return;
      try {
        Object.defineProperty(globalThis, 'browser', {
          value: g.chrome,
          configurable: true,
          writable: true,
          enumerable: false,
        });
      } catch {
        // Not redefinable: fill in what `browser` is missing instead.
        const target = g.browser;
        if (!target || Object.isFrozen(target)) return;
        for (const [key, value] of Object.entries(g.chrome)) {
          if (!(key in target)) {
            try {
              target[key] = value;
            } catch {
              // Read-only key; skip.
            }
          }
        }
      }
    },
  });
}
