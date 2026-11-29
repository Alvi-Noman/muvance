// 30 generations per user per minute (one app process, so memory is enough).
const LIMIT = 30;
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

export class RateLimitError extends Error {
  constructor() {
    super('Too many generations in a minute. Wait a few seconds and try again.');
  }
}

export function takeGenerationSlot(userId: string, count = 1) {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length + count > LIMIT) throw new RateLimitError();
  for (let i = 0; i < count; i++) recent.push(now);
  hits.set(userId, recent);
}
