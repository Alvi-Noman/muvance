import { z } from 'zod';
import type { ScriptRow } from '@/db/schema';
import { COMMON_RULES } from './shared';

export const PROMPT_VERSION = 'base-v1';
export const kind = 'base' as const;

export const system = `You write Bangladeshi Facebook talking-head video ads (one person to camera, conversational, like talking to a friend, short sentences). You write the reusable BASE and OUTRO. The hook/intro is written separately and changes every test, so the base must work after ANY hook and must not reference a specific hook.

${COMMON_RULES}`;

export const rowSchema = z.object({
  part: z
    .string()
    .describe(
      'English label, e.g. "What it is", "How it works", "Benefits", "Proof", "Objection", "Price & offer", "COD", "Action"',
    ),
  spokenLineBn: z.string(),
  onScreenText: z.string().describe('Short Bangla on-screen text'),
  broll: z.string().describe('English B-roll / shot note'),
});

export const schema = z.object({
  baseRows: z.array(rowSchema),
  outroRows: z.array(rowSchema),
  estDurationSec: z.number(),
});

export const BASE_OPENING = 'এটা হচ্ছে';

export function baseOpeningFor(productName: string) {
  return `${BASE_OPENING} ${productName}`;
}

/** The base's first spoken line must open with "এটা হচ্ছে {product name}". */
export function baseStartsCorrectly(rows: ScriptRow[], productName: string) {
  const first = rows[0]?.spokenLineBn.trim().normalize('NFC') ?? '';
  return first.startsWith(baseOpeningFor(productName).normalize('NFC'));
}

export function rowsText(rows: ScriptRow[]) {
  return rows
    .map((r) => `- [${r.part}] ${r.spokenLineBn} | on screen: ${r.onScreenText}`)
    .join('\n');
}

export function buildUser(input: {
  productInfo: string;
  productName: string;
  alternativeTo?: { baseRows: ScriptRow[]; outroRows: ScriptRow[] };
}) {
  const alt = input.alternativeTo
    ? `\nWrite a meaningfully different base from this one (different structure, benefits order, proof and objection handling), keeping the same facts:\nBASE:\n${rowsText(input.alternativeTo.baseRows)}\nOUTRO:\n${rowsText(input.alternativeTo.outroRows)}\n`
    : '';
  return `${input.productInfo}
${alt}
BASE (25–35 sec spoken). The first row's spokenLineBn MUST start exactly with "${baseOpeningFor(input.productName)}". In order:
1) what it is in one line, 2) how it solves the problem / works, 3) 2–3 key benefits,
4) proof (only from PRODUCT INFO; skip it if there is none), 5) handle the biggest objection.
OUTRO / CTA (8–12 sec): price/offer, cash on delivery + delivery-time reassurance,
clear action (order now / click the button / message us), light urgency only if the offer is real.
Return rows: part, spokenLineBn, onScreenText, broll. Plus estDurationSec for base + outro together.`;
}
