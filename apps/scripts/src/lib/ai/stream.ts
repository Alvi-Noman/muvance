/**
 * Returns the complete objects that have arrived so far in the JSON array under `key`,
 * from a JSON document that is still streaming in.
 */
export function completeArrayItems<T = unknown>(json: string, key: string): T[] {
  const at = json.indexOf(`"${key}"`);
  if (at < 0) return [];
  const open = json.indexOf('[', at);
  if (open < 0) return [];
  const items: T[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;
  for (let i = open + 1; i < json.length; i++) {
    const ch = json[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          items.push(JSON.parse(json.slice(start, i + 1)) as T);
        } catch {
          /* not complete yet */
        }
        start = -1;
      }
    } else if (ch === ']' && depth === 0) break;
  }
  return items;
}

export type StreamEvent =
  | { type: 'partial'; items: unknown[]; label?: string }
  | { type: 'status'; message: string }
  | { type: 'done'; data: unknown }
  | { type: 'error'; message: string };

/** A newline-delimited JSON response the browser reads as it arrives. */
export function ndjson(run: (send: (e: StreamEvent) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
        } catch {
          /* client went away */
        }
      };
      try {
        await run(send);
      } catch (err) {
        send({
          type: 'error',
          message: err instanceof Error ? err.message : 'Something went wrong',
        });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    },
  });
}
