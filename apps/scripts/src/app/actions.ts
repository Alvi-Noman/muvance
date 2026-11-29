'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ScriptRow, VariationRow, Intro } from '@/db/schema';
import {
  ANGLE_STATUSES,
  insertAngles,
  setAngleResults,
  setAngleStatus,
  updateAngle,
} from '@/lib/data/angles';
import {
  archiveClient,
  archiveProduct,
  createClient,
  createProduct,
  updateBrief,
  updateClient,
  type BriefPatch,
} from '@/lib/data/catalog';
import { ownBase, ownProduct } from '@/lib/data/core';
import {
  createPastedScript,
  createVideoTest,
  deleteVariation,
  editVariation,
  markWinningHook,
  setActiveBase,
  setIntro,
  setItemResults,
  setVideoTestStatus,
  updateBaseRows,
} from '@/lib/data/production';
import {
  acceptInvite,
  createInvite,
  createWorkspace,
  removeMember,
  revokeInvite,
  setMemberRole,
  updateWorkspace,
} from '@/lib/data/workspace';
import { emailConfigured, escapeHtml, sendEmail } from '@/lib/email';
import { baseStartsCorrectly } from '@/lib/prompts/base';
import { seedDemo } from '@/db/seed';
import { ctxOrThrow, getUser, WORKSPACE_COOKIE, assertOwner } from '@/lib/session';

export type Result<T = unknown> =
  { ok: true; data?: T; warning?: string } | { ok: false; error: string };

async function run<T>(fn: () => Promise<T | Result<T>>, paths: string[] = []): Promise<Result<T>> {
  try {
    const out = await fn();
    for (const p of paths) revalidatePath(p, 'page');
    if (out && typeof out === 'object' && 'ok' in out) return out as Result<T>;
    return { ok: true, data: out as T };
  } catch (err) {
    if (err instanceof z.ZodError)
      return { ok: false, error: err.issues[0]?.message ?? 'Invalid input' };
    return { ok: false, error: err instanceof Error ? err.message : 'Something went wrong' };
  }
}

const str = (max = 20000) => z.string().max(max);
const num = z.number().finite().nullable();

// ---------- Workspace ----------

export async function createWorkspaceAction(name: string) {
  return run(async () => {
    const user = await getUser();
    if (!user) throw new Error('Please sign in again.');
    const ws = await createWorkspace(user.id, str(80).min(1, 'Give it a name').parse(name));
    (await cookies()).set(WORKSPACE_COOKIE, ws.id, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
    return ws.id;
  });
}

export async function switchWorkspaceAction(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  revalidatePath('/', 'layout');
}

export async function acceptInviteAction(token: string) {
  return run(async () => {
    const user = await getUser();
    if (!user) throw new Error('Please sign in first.');
    const wsId = await acceptInvite(user, token);
    (await cookies()).set(WORKSPACE_COOKIE, wsId, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
    return wsId;
  });
}

export async function updateWorkspaceAction(input: { name?: string; weekStartDay?: string }) {
  return run(async () => {
    const ctx = await ctxOrThrow();
    const p = z
      .object({
        name: str(80).optional(),
        weekStartDay: z.enum(['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']).optional(),
      })
      .parse(input);
    await updateWorkspace(ctx, p);
  }, ['/settings']);
}

export async function inviteAction(email: string, role: 'owner' | 'strategist') {
  return run(async () => {
    const ctx = await ctxOrThrow();
    const e = z.email('Enter a valid email').parse(email.trim());
    const inv = await createInvite(ctx, e, z.enum(['owner', 'strategist']).parse(role));
    const link = `${process.env.APP_URL ?? 'http://localhost:3100'}/invite/${inv.token}`;
    let sent = false;
    let warning: string | undefined;
    if (emailConfigured()) {
      try {
        sent = await sendEmail(
          e,
          `${ctx.userName} invited you to ${ctx.workspaceName} on Muvance Script Studio`,
          `${ctx.userName} invited you to join ${ctx.workspaceName} on Muvance Script Studio.\n\nAccept: ${link}\n\nThe link works for 14 days.`,
          `<p>${escapeHtml(ctx.userName)} invited you to join <b>${escapeHtml(ctx.workspaceName)}</b> on Muvance Script Studio.</p><p><a href="${link}">Accept the invite</a></p><p style="color:#6b7280">The link works for 14 days.</p>`,
        );
      } catch (err) {
        warning = `The email couldn't be sent (${err instanceof Error ? err.message : 'error'}). Share the link instead.`;
      }
    } else {
      warning = 'Email isn’t set up on this server, so share the invite link yourself.';
    }
    return { ok: true as const, data: { link, sent }, warning };
  }, ['/settings']);
}

export async function revokeInviteAction(id: string) {
  return run(async () => revokeInvite(await ctxOrThrow(), id), ['/settings']);
}
export async function setMemberRoleAction(id: string, role: 'owner' | 'strategist') {
  return run(async () => setMemberRole(await ctxOrThrow(), id, role), ['/settings']);
}
export async function removeMemberAction(id: string) {
  return run(async () => removeMember(await ctxOrThrow(), id), ['/settings']);
}

export async function loadDemoAction() {
  return run(async () => {
    const ctx = await ctxOrThrow();
    assertOwner(ctx);
    return seedDemo(ctx.workspaceId, ctx.userId);
  }, ['/', '/clients']);
}

// ---------- Clients & products ----------

export async function createClientAction(name: string, notes: string) {
  return run(async () => {
    const c = await createClient(
      await ctxOrThrow(),
      str(120).min(1, 'Name the client').parse(name.trim()),
      str().parse(notes),
    );
    return c.id;
  }, ['/clients']);
}

export async function updateClientAction(id: string, patch: { name?: string; notes?: string }) {
  return run(
    async () =>
      updateClient(
        await ctxOrThrow(),
        id,
        z.object({ name: str(120).optional(), notes: str().optional() }).parse(patch),
      ),
    [`/clients/${id}`, '/clients'],
  );
}

export async function archiveClientAction(id: string) {
  return run(async () => archiveClient(await ctxOrThrow(), id), ['/clients']);
}

export async function createProductAction(
  clientId: string,
  input: { name: string; businessType: string; competitionLevel: string },
) {
  return run(async () => {
    const p = z
      .object({
        name: str(120).min(1, 'Name the product'),
        businessType: z.enum(['problem_solving', 'lifestyle']),
        competitionLevel: z.enum(['has_competition', 'no_competition']),
      })
      .parse({ ...input, name: input.name.trim() });
    const created = await createProduct(await ctxOrThrow(), clientId, p);
    return created.id;
  }, [`/clients/${clientId}`]);
}

const briefSchema = z
  .object({
    name: str(120).min(1),
    businessType: z.enum(['problem_solving', 'lifestyle']),
    competitionLevel: z.enum(['has_competition', 'no_competition']),
    priceOffer: str(),
    whatItDoes: str(),
    whoBuys: str(),
    problems: z.array(str(1000)).max(30),
    benefits: z.array(str(1000)).max(5, 'Up to 5 benefits'),
    deliveryPayment: str(),
    cpaCapTk: z.number().int().min(0).max(1_000_000).nullable(),
    provenResults: str(),
    realReviews: str(),
    realComments: str(),
    callNotes: str(),
    objections: z.array(str(1000)).max(30),
    expertInfo: str(),
    returnPolicy: str(),
    comboDetails: str(),
    offerDeadline: str(),
    restockInfo: str(),
    milestone: str(),
    links: str(),
  })
  .partial();

export async function saveBriefAction(productId: string, patch: BriefPatch) {
  return run(async () => {
    const p = briefSchema.parse(patch);
    await updateBrief(await ctxOrThrow(), productId, p);
  });
}

export async function archiveProductAction(productId: string) {
  return run(async () => archiveProduct(await ctxOrThrow(), productId), ['/clients']);
}

// ---------- Angles ----------

const angleInput = z.object({
  name: str(200).min(1, 'Give the angle a name'),
  oneLiner: str(1000),
  stage: z.enum(['TOF', 'MOF', 'BOF']),
  hookBn: str(500),
  subHeadlineBn: str(500),
  visualIdea: str(2000),
  proofElement: str(2000).nullable(),
  ctaBadge: str(200),
  whyItCouldWin: str(1000),
});

export async function addAngleAction(
  productId: string,
  input: z.infer<typeof angleInput>,
  source: 'manual' | 'considered' = 'manual',
) {
  return run(async () => {
    const ctx = await ctxOrThrow();
    await ownProduct(ctx, productId);
    const [a] = await insertAngles(ctx, productId, source, [angleInput.parse(input)], null);
    return a;
  }, [`/products/${productId}`]);
}

export async function updateAngleAction(
  angleId: string,
  patch: Partial<z.infer<typeof angleInput>>,
) {
  return run(async () =>
    updateAngle(await ctxOrThrow(), angleId, angleInput.partial().parse(patch)),
  );
}

export async function setAngleStatusAction(angleId: string, status: string) {
  return run(async () => {
    const s = z.enum(ANGLE_STATUSES.map((x) => x.value) as [string, ...string[]]).parse(status);
    await setAngleStatus(await ctxOrThrow(), angleId, s as never);
  });
}

export async function setAngleResultsAction(
  angleId: string,
  r: {
    spendTk: number | null;
    purchases: number | null;
    ctr: number | null;
    testDate?: string | null;
  },
) {
  return run(async () =>
    setAngleResults(
      await ctxOrThrow(),
      angleId,
      z
        .object({
          spendTk: num,
          purchases: z.number().int().min(0).nullable(),
          ctr: num,
          testDate: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .nullable()
            .optional(),
        })
        .parse(r),
    ),
  );
}

// ---------- Bases ----------

const rowSchema = z.object({
  part: str(200),
  spokenLineBn: str(4000),
  onScreenText: str(1000),
  broll: str(2000),
});

export async function saveBaseRowsAction(
  baseId: string,
  data: { baseRows: ScriptRow[]; outroRows: ScriptRow[]; estDurationSec?: number },
) {
  return run(async () => {
    const ctx = await ctxOrThrow();
    const b = await ownBase(ctx, baseId);
    const { product } = await ownProduct(ctx, b.productId);
    const p = z
      .object({
        baseRows: z.array(rowSchema).min(1),
        outroRows: z.array(rowSchema),
        estDurationSec: z.number().optional(),
      })
      .parse(data);
    await updateBaseRows(ctx, baseId, p);
    // Saved anyway; the strategist decides.
    if (!baseStartsCorrectly(p.baseRows, product.name)) {
      return {
        ok: true as const,
        warning: `The base should start with “এটা হচ্ছে ${product.name}” so every intro flows into it.`,
      };
    }
    return { ok: true as const };
  });
}

export async function setActiveBaseAction(baseId: string) {
  return run(async () => setActiveBase(await ctxOrThrow(), baseId));
}

// ---------- Video tests ----------

export async function createVideoTestAction(
  productId: string,
  input: { weekStart: string; baseId: string; angleIds: string[] },
) {
  return run(async () => {
    const t = await createVideoTest(
      await ctxOrThrow(),
      productId,
      z
        .object({
          weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          baseId: z.string(),
          angleIds: z.array(z.string()).min(1).max(8),
        })
        .parse(input),
    );
    return t.id;
  }, [`/products/${productId}`]);
}

export async function saveIntroAction(itemId: string, intro: Intro) {
  return run(async () =>
    setIntro(
      await ctxOrThrow(),
      itemId,
      z
        .object({
          spokenIntroBn: str(4000),
          onScreenText: str(1000),
          first3SecVisual: str(2000),
          deliveryNote: str(2000),
          estDurationSec: z.number(),
        })
        .parse(intro),
    ),
  );
}

export async function setVideoTestStatusAction(id: string, status: 'draft' | 'running') {
  return run(async () =>
    setVideoTestStatus(await ctxOrThrow(), id, z.enum(['draft', 'running']).parse(status)),
  );
}

export async function setItemResultsAction(
  itemId: string,
  r: { spendTk: number | null; hookRatePct: number | null; purchases: number | null },
) {
  return run(async () =>
    setItemResults(
      await ctxOrThrow(),
      itemId,
      z
        .object({ spendTk: num, hookRatePct: num, purchases: z.number().int().min(0).nullable() })
        .parse(r),
    ),
  );
}

export async function markWinningHookAction(itemId: string) {
  return run(async () => {
    const ws = await markWinningHook(await ctxOrThrow(), itemId);
    return ws.id;
  });
}

// ---------- Scripts ----------

export async function pasteScriptAction(productId: string, title: string, text: string) {
  return run(async () => {
    const t = str(30000).min(20, 'Paste the full talking head script').parse(text.trim());
    const ws = await createPastedScript(await ctxOrThrow(), productId, str(200).parse(title), t);
    return ws.id;
  });
}

const variationRow = z.object({
  time: str(50),
  speaker: str(200),
  spokenLineBn: str(4000),
  onScreenText: str(1000),
  shot: str(2000),
});

export async function editVariationAction(
  id: string,
  data: { castLocationProps: string; rows: VariationRow[] },
) {
  return run(async () =>
    editVariation(
      await ctxOrThrow(),
      id,
      z.object({ castLocationProps: str(2000), rows: z.array(variationRow).min(1) }).parse(data),
    ),
  );
}

export async function deleteVariationAction(id: string) {
  return run(async () => deleteVariation(await ctxOrThrow(), id));
}
