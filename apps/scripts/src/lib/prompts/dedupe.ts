import { z } from 'zod';

export const PROMPT_VERSION = 'dedupe-v1';
export const kind = 'dedupe' as const;

export const system =
  'Given EXISTING and NEW angles for the same product, return the NEW angles that are the same concept as an existing one (same core problem/desire + same audience + same promise), even if worded differently. Also flag a NEW angle that is the same concept as an earlier NEW angle in the list. Be strict.';

export const schema = z.object({
  duplicates: z.array(
    z.object({ newId: z.string(), matchesExistingName: z.string(), reason: z.string() }),
  ),
});

export function buildUser(input: { existing: string[]; fresh: { id: string; text: string }[] }) {
  return `EXISTING ANGLES:
${input.existing.length ? input.existing.map((e) => `- ${e}`).join('\n') : '(none)'}

NEW ANGLES:
${input.fresh.map((n) => `${n.id} | ${n.text}`).join('\n')}

Return the duplicates (an empty list if there are none).`;
}
