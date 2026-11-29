import { beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '@/db/seed';
import { insertAngles, listAngles, setAngleStatus, updateAngle } from '@/lib/data/angles';
import { getClientWithProducts, listClients, updateBrief } from '@/lib/data/catalog';
import { NotFoundError, ownProduct } from '@/lib/data/core';
import {
  createBase,
  createPastedScript,
  createVideoTest,
  listBases,
  listVariations,
  listVideoTests,
  listWinningScripts,
} from '@/lib/data/production';
import { todayChecklist } from '@/lib/data/today';
import { usageSummary } from '@/lib/data/usage';
import { createInvite, listMembers } from '@/lib/data/workspace';
import type { Ctx } from '@/lib/session';
import { makeUserWorkspace } from './helpers';

const row = {
  part: 'What it is',
  spokenLineBn: 'এটা হচ্ছে ClearDrain',
  onScreenText: '',
  broll: '',
};

describe('workspace isolation', () => {
  let a: Ctx;
  let b: Ctx;
  let bProductId: string;
  let bClientId: string;
  let bAngleId: string;
  let bBaseId: string;
  let bScriptId: string;

  beforeAll(async () => {
    a = await makeUserWorkspace('Alice');
    b = await makeUserWorkspace('Bob');
    const seeded = await seedDemo(b.workspaceId, b.userId);
    bProductId = seeded.productId;
    bClientId = seeded.clientId;
    const [angle] = await insertAngles(
      b,
      bProductId,
      'manual',
      [
        {
          name: 'Secret angle',
          oneLiner: 'x',
          stage: 'MOF',
          hookBn: 'হুক',
          subHeadlineBn: '',
          visualIdea: '',
          proofElement: null,
          ctaBadge: '',
          whyItCouldWin: '',
        },
      ],
      null,
    );
    bAngleId = angle!.id;
    bBaseId = (
      await createBase(
        b,
        bProductId,
        { baseRows: [row], outroRows: [row], estDurationSec: 30 },
        null,
      )
    ).id;
    bScriptId = (
      await createPastedScript(
        b,
        bProductId,
        'B script',
        'এটা হচ্ছে ClearDrain… a full script here',
      )
    ).id;
  });

  it('B sees its own data', async () => {
    expect((await listClients(b)).map((c) => c.id)).toContain(bClientId);
    expect((await ownProduct(b, bProductId)).product.id).toBe(bProductId);
    expect((await listAngles(b, bProductId)).length).toBeGreaterThan(0);
  });

  it('A cannot list or read B’s clients and products', async () => {
    expect(await listClients(a)).toEqual([]);
    await expect(getClientWithProducts(a, bClientId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(ownProduct(a, bProductId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listAngles(a, bProductId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listBases(a, bProductId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listVideoTests(a, bProductId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listWinningScripts(a, bProductId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listVariations(a, bScriptId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('A cannot change B’s data', async () => {
    await expect(updateBrief(a, bProductId, { name: 'hacked' })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(updateAngle(a, bAngleId, { name: 'hacked' })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(setAngleStatus(a, bAngleId, 'archived')).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createBase(a, bProductId, { baseRows: [row], outroRows: [row], estDurationSec: 1 }, null),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createVideoTest(a, bProductId, {
        weekStart: '2026-11-28',
        baseId: bBaseId,
        angleIds: [bAngleId],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createPastedScript(a, bProductId, 'x', 'a long enough pasted script'),
    ).rejects.toBeInstanceOf(NotFoundError);
    const still = await ownProduct(b, bProductId);
    expect(still.product.name).toBe('ClearDrain');
  });

  it('A’s workspace-wide views contain nothing of B', async () => {
    expect((await todayChecklist(a)).products).toEqual([]);
    expect((await usageSummary(a)).byKind).toEqual([]);
    expect((await listMembers(a)).map((m) => m.userId)).toEqual([a.userId]);
  });

  it('strategists cannot manage the workspace', async () => {
    await expect(
      createInvite({ ...a, role: 'strategist' }, 'x@example.com', 'owner'),
    ).rejects.toThrow(/owner/);
  });
});
