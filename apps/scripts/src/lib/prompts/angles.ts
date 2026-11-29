import { z } from 'zod';
import { COMMON_RULES } from './shared';

export const PROMPT_VERSION = 'angles-v1';
export const kind = 'angles' as const;

export const system = `You are a performance-marketing strategist for Bangladeshi e-commerce brands selling through Facebook/Instagram ads with cash on delivery. You find new advertising angles and scroll-stopping hooks. An angle = who it's for + problem or desire + promise. Different angles must be genuinely different concepts (different problem, desire, person, situation, objection or proof), not rewordings. Write hook copy in natural spoken Bangladeshi Bangla. Only use claims supported by PRODUCT INFO.

${COMMON_RULES}`;

const selectedAngle = z.object({
  name: z.string().describe('English, 3–5 words'),
  oneLiner: z.string().describe('English, one line: who + problem/desire + promise'),
  stage: z.enum(['TOF', 'MOF', 'BOF']),
  hookBn: z.string().describe('Bangla, max 8 words, stops the scroll'),
  subHeadlineBn: z.string().describe('Bangla, max 12 words'),
  visualIdea: z.string().describe('English, what the designer should show'),
  proofElement: z.string().nullable().describe('Proof from PRODUCT INFO, or null'),
  ctaBadge: z.string().describe('Bangla CTA badge text'),
  whyItCouldWin: z.string().describe('English, one line'),
});
export type SelectedAngle = z.infer<typeof selectedAngle>;

export const schema = z.object({
  selected: z.array(selectedAngle),
  considered: z.array(z.object({ name: z.string(), oneLiner: z.string(), hookBn: z.string() })),
});

export function buildUser(input: {
  productInfo: string;
  history: string[];
  competitionLevel: 'has_competition' | 'no_competition';
  count: number;
  avoidThisRun?: string[];
}) {
  const guidance =
    input.competitionLevel === 'has_competition'
      ? 'The market already knows this kind of product. ~90% MOF (social proof), ~10% TOF.'
      : "The market doesn't know this product yet. ~70% TOF (awareness), ~30% MOF.";
  const history = input.history.length
    ? input.history.map((h) => `- ${h}`).join('\n')
    : '(none yet)';
  const avoid = input.avoidThisRun?.length
    ? `\n\nALSO REJECTED IN THIS RUN AS TOO SIMILAR TO EXISTING ANGLES (do not return these either):\n${input.avoidThisRun.map((h) => `- ${h}`).join('\n')}`
    : '';
  return `${input.productInfo}

ANGLES ALREADY USED (never repeat or reword):
${history}${avoid}

Funnel guidance: ${guidance}

Consider 8 possible new angles, then select the best ${input.count} to test today as static graphics.
For each selected: name (English, 3–5 words), oneLiner, stage, hookBn (max 8 words, stops the scroll), subHeadlineBn (max 12 words), visualIdea, proofElement (or null), ctaBadge (Bangla), whyItCouldWin (one line).
Also return the non-selected considered angles: name, oneLiner, hookBn.
Return exactly ${input.count} selected angles.`;
}
