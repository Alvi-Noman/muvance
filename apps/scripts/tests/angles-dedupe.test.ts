import { beforeAll, describe, expect, it, vi } from 'vitest';

// The model is mocked: the first round repeats an existing angle, the judge catches it,
// and the replacement round returns a new one.
const calls: { kind: string; user: string }[] = [];
let round = 0;
vi.mock('@/lib/ai/client', () => ({
  MODEL: () => 'test-model',
  MODEL_FAST: () => 'test-fast',
  generate: vi.fn(async (opts: { prompt: { kind: string }; user: string }) => {
    calls.push({ kind: opts.prompt.kind, user: opts.user });
    const usage = { inputTokens: 10, outputTokens: 10, costUsd: 0.001, model: 'test' };
    const angle = (name: string) => ({
      name,
      oneLiner: `${name} one-liner`,
      stage: 'MOF',
      hookBn: 'নতুন হুক',
      subHeadlineBn: 'সাব',
      visualIdea: 'v',
      proofElement: null,
      ctaBadge: 'অর্ডার',
      whyItCouldWin: 'w',
    });
    if (opts.prompt.kind === 'angles') {
      round++;
      const value =
        round === 1
          ? {
              selected: [angle('Shower water again'), angle('Monsoon smell')],
              considered: [{ name: 'Idea', oneLiner: 'o', hookBn: 'h' }],
            }
          : { selected: [angle('Bachelor flat fix')], considered: [] };
      return { value, runId: null, usage };
    }
    // Dedupe judge: the reworded shower angle is a duplicate of the seeded one.
    const value = opts.user.includes('Shower water again')
      ? {
          duplicates: [
            { newId: 'n1', matchesExistingName: 'Shower water standing', reason: 'same' },
          ],
        }
      : { duplicates: [] };
    return { value, runId: null, usage };
  }),
}));

import { seedDemo } from '@/db/seed';
import { listAngles } from '@/lib/data/angles';
import { generateAngles } from '@/lib/generate';
import type { Ctx } from '@/lib/session';
import { makeUserWorkspace } from './helpers';

describe('daily angles never repeat', () => {
  let ctx: Ctx;
  let productId: string;
  beforeAll(async () => {
    ctx = await makeUserWorkspace('Dedupe');
    productId = (await seedDemo(ctx.workspaceId, ctx.userId)).productId;
  });

  it('passes every earlier angle to the prompt, drops duplicates and fills the count', async () => {
    const out = await generateAngles(
      ctx,
      productId,
      2,
      () => {},
      () => {},
    );
    expect(out.angles.map((a) => a.name).sort()).toEqual(['Bachelor flat fix', 'Monsoon smell']);
    expect(out.rejectedCount).toBe(1);
    expect(out.considered).toHaveLength(1);

    const firstPrompt = calls.find((c) => c.kind === 'angles')!.user;
    expect(firstPrompt).toContain('Plumber cost saver');
    expect(firstPrompt).toContain('Shower water standing');
    const secondPrompt = calls.filter((c) => c.kind === 'angles')[1]!.user;
    expect(secondPrompt).toContain('Shower water again');
    expect(secondPrompt).toContain('Monsoon smell');

    const names = (await listAngles(ctx, productId)).map((a) => a.name);
    expect(names).not.toContain('Shower water again');
    expect(new Set(names).size).toBe(names.length);
  });
});
