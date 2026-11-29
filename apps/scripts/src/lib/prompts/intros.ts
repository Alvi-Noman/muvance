import { z } from 'zod';
import type { ScriptRow } from '@/db/schema';
import { rowsText } from './base';
import { COMMON_RULES } from './shared';

export const PROMPT_VERSION = 'intros-v1';
export const kind = 'intros' as const;

export function systemFor(productName: string) {
  return `You write 5–8 second intros for Bangladeshi talking-head video ads. The first 3 seconds decide whether Meta keeps showing the ad, so the hook must land immediately, spoken AND on-screen. Each intro must end so it flows naturally into the fixed base line "এটা হচ্ছে ${productName}...". Natural spoken Bangladeshi Bangla.

${COMMON_RULES}`;
}

export const introSchema = z.object({
  angleId: z.string(),
  spokenIntroBn: z.string(),
  onScreenText: z.string().describe('Bangla, shown in the first 3 seconds'),
  first3SecVisual: z.string().describe('English'),
  deliveryNote: z.string().describe('English, how to say it'),
  estDurationSec: z.number(),
});

export const schema = z.object({ intros: z.array(introSchema) });

export function buildUser(input: {
  productInfo: string;
  baseRows: ScriptRow[];
  outroRows: ScriptRow[];
  hooks: { angleId: string; name: string; oneLiner: string; hookBn: string }[];
}) {
  return `${input.productInfo}

FIXED BASE (context only, do not change):
${rowsText(input.baseRows)}
OUTRO:
${rowsText(input.outroRows)}

WINNING HOOKS:
${input.hooks.map((h) => `${h.angleId} | ${h.name} | ${h.oneLiner} | hook: ${h.hookBn}`).join('\n')}

For EACH hook return: angleId (exactly as given), spokenIntroBn (the hook in the first 3 sec, then 1–2 lines building the problem/curiosity, ending so it flows into "এটা হচ্ছে..."; do not include the base line itself), onScreenText, first3SecVisual, deliveryNote, estDurationSec.`;
}
