import { z } from 'zod';
import type { Format } from '@/lib/formats';
import { COMMON_RULES } from './shared';

export const PROMPT_VERSION = 'variation-v1';
export const kind = 'variation' as const;

export const system = `You are a creative strategist for Bangladeshi Facebook/Instagram video ads. You adapt a proven winning talking-head script into another video format. Keep the SAME angle, core message, claims (never invent new ones) and the same offer + cash on delivery + CTA. Keep the winning hook's idea in the first 3 seconds, adapted to the format. Natural spoken Bangladeshi Bangla. Make it practical to shoot for a small Bangladeshi team.

${COMMON_RULES}`;

export const schema = z.object({
  castLocationProps: z.string().describe('English, one line: who to cast · location · props'),
  rows: z.array(
    z.object({
      time: z.string().describe('e.g. 0–3s'),
      speaker: z.string().describe('Who speaks (English), or "VO" / "None"'),
      spokenLineBn: z.string().describe('Bangla, or empty if nobody speaks'),
      onScreenText: z.string().describe('Bangla'),
      shot: z.string().describe('English shot / visual'),
    }),
  ),
  estDurationSec: z.number(),
});

export function buildUser(input: {
  productInfo: string;
  script: string;
  format: Format;
  extraInputs: Record<string, string>;
  constraints: string;
}) {
  const extras = Object.entries(input.extraInputs).filter(([, v]) => v.trim());
  return `${input.productInfo}

WINNING TALKING HEAD SCRIPT:
${input.script}

FORMAT: ${input.format.name} (${input.format.stage.join('/')}, ${input.format.length})
FORMAT DESCRIPTION: ${input.format.description}
FORMAT RULES: ${input.format.rules ?? 'none'}
EXTRA INPUTS: ${extras.length ? extras.map(([k, v]) => `\n${k}: ${v}`).join('') : 'none'}
CONSTRAINTS: ${input.constraints.trim() || 'none'}

Return: castLocationProps (one line: who to cast · location · props), rows [{time, speaker, spokenLineBn, onScreenText, shot}], estDurationSec.`;
}
