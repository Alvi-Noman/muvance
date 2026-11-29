import { z } from 'zod';
import type { ScriptRow } from '@/db/schema';
import { rowSchema, rowsText } from './base';
import { COMMON_RULES } from './shared';

export const PROMPT_VERSION = 'base-row-v1';
export const kind = 'base_row' as const;

export const system = `You edit one row of a Bangladeshi talking-head video ad script (one person to camera, conversational, short sentences). Rewrite only the requested row so it does the same job better and still flows from the row before into the row after.

${COMMON_RULES}`;

export const schema = z.object({ row: rowSchema });

export function buildUser(input: {
  productInfo: string;
  section: 'BASE' | 'OUTRO';
  rows: ScriptRow[];
  index: number;
  mustStartWith?: string;
  note?: string;
}) {
  const row = input.rows[input.index]!;
  return `${input.productInfo}

FULL ${input.section}:
${rowsText(input.rows)}

Rewrite row ${input.index + 1} ("${row.part}": ${row.spokenLineBn}).${input.mustStartWith ? `\nIts spokenLineBn MUST start exactly with "${input.mustStartWith}".` : ''}${input.note ? `\nStrategist's note: ${input.note}` : ''}
Return the new row (part, spokenLineBn, onScreenText, broll).`;
}
