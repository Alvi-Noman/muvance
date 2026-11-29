import type { ScriptRow } from '@/db/schema';
import { productInfoBlock, briefInputsOf } from '@/lib/brief';
import { generate, MODEL_FAST, type Usage } from '@/lib/ai/client';
import { completeArrayItems } from '@/lib/ai/stream';
import { angleHistory, insertAngles, type AngleInput } from '@/lib/data/angles';
import { ownBase, ownProduct, ownVideoTest, ownWinningScript } from '@/lib/data/core';
import {
  createBase,
  listBases,
  saveVariation,
  scriptText,
  setIntro,
  testItems,
  updateBaseRows,
} from '@/lib/data/production';
import { generationInputsOf, getFormat, INPUT_LABELS, missingBriefInputs } from '@/lib/formats';
import * as anglesPrompt from '@/lib/prompts/angles';
import * as basePrompt from '@/lib/prompts/base';
import * as baseRowPrompt from '@/lib/prompts/base-row';
import * as dedupePrompt from '@/lib/prompts/dedupe';
import * as introsPrompt from '@/lib/prompts/intros';
import * as variationPrompt from '@/lib/prompts/variation';
import { takeGenerationSlot } from '@/lib/ratelimit';
import type { Ctx } from '@/lib/session';

export type Totals = { inputTokens: number; outputTokens: number; costUsd: number; calls: number };
const emptyTotals = (): Totals => ({ inputTokens: 0, outputTokens: 0, costUsd: 0, calls: 0 });
function add(t: Totals, u: Usage) {
  t.inputTokens += u.inputTokens;
  t.outputTokens += u.outputTokens;
  t.costUsd += u.costUsd;
  t.calls += 1;
}

// ---------- A + E: daily angles with the duplicate check ----------

export async function generateAngles(
  ctx: Ctx,
  productId: string,
  count: number,
  onPartial: (items: anglesPrompt.SelectedAngle[]) => void,
  onStatus: (message: string) => void,
) {
  const { product, client } = await ownProduct(ctx, productId);
  const productInfo = productInfoBlock(product, client);
  const history = await angleHistory(ctx, productId);
  const totals = emptyTotals();
  const accepted: anglesPrompt.SelectedAngle[] = [];
  const rejected: string[] = [];
  let considered: { name: string; oneLiner: string; hookBn: string }[] = [];
  let firstRunId: string | null = null;

  // One generation plus up to 2 replacement rounds, so the user gets the full count of unique angles.
  for (let round = 0; round < 3 && accepted.length < count; round++) {
    const need = count - accepted.length;
    if (round > 0)
      onStatus(`Replacing ${need} angle${need > 1 ? 's' : ''} that repeated an earlier one…`);
    const { value, runId, usage } = await generate({
      ctx,
      productId,
      prompt: anglesPrompt,
      system: anglesPrompt.system,
      user: anglesPrompt.buildUser({
        productInfo,
        history: [...history, ...accepted.map((a) => `${a.name} — ${a.oneLiner}`)],
        competitionLevel: product.competitionLevel,
        count: need,
        avoidThisRun: rejected,
      }),
      input: { productId, count: need, round, historyCount: history.length },
      onText: (text) =>
        onPartial([
          ...accepted,
          ...completeArrayItems<anglesPrompt.SelectedAngle>(text, 'selected'),
        ]),
    });
    add(totals, usage);
    firstRunId ??= runId;
    if (round === 0) considered = value.considered;
    const fresh = value.selected.slice(0, need);

    onStatus('Checking they are all new…');
    let dupIds = new Set<string>();
    try {
      const existing = [...history, ...accepted.map((a) => `${a.name} — ${a.oneLiner}`)];
      const judged = await generate({
        ctx,
        productId,
        prompt: dedupePrompt,
        system: dedupePrompt.system,
        model: MODEL_FAST(),
        effort: 'low',
        maxTokens: 8000,
        user: dedupePrompt.buildUser({
          existing,
          fresh: fresh.map((a, i) => ({
            id: `n${i + 1}`,
            text: `${a.name} — ${a.oneLiner} (hook: ${a.hookBn})`,
          })),
        }),
        input: { productId, round, fresh: fresh.length, existing: existing.length },
      });
      add(totals, judged.usage);
      dupIds = new Set(judged.value.duplicates.map((d) => d.newId));
    } catch (err) {
      // The prompt already lists every earlier angle; a failed check shouldn't lose the work.
      onStatus(`Duplicate check skipped: ${err instanceof Error ? err.message : 'error'}`);
    }
    fresh.forEach((a, i) => {
      if (dupIds.has(`n${i + 1}`)) rejected.push(`${a.name} — ${a.oneLiner}`);
      else accepted.push(a);
    });
    onPartial(accepted);
  }

  const saved = await insertAngles(
    ctx,
    productId,
    'generated',
    accepted.map((a): AngleInput => ({
      name: a.name,
      oneLiner: a.oneLiner,
      stage: a.stage,
      hookBn: a.hookBn,
      subHeadlineBn: a.subHeadlineBn,
      visualIdea: a.visualIdea,
      proofElement: a.proofElement,
      ctaBadge: a.ctaBadge,
      whyItCouldWin: a.whyItCouldWin,
    })),
    firstRunId,
  );
  return { angles: saved, considered, rejectedCount: rejected.length, totals, runId: firstRunId };
}

// ---------- B: base + outro ----------

export async function generateBase(
  ctx: Ctx,
  productId: string,
  alternative: boolean,
  onText?: (t: string) => void,
) {
  const { product, client } = await ownProduct(ctx, productId);
  let alternativeTo: { baseRows: ScriptRow[]; outroRows: ScriptRow[] } | undefined;
  if (alternative) {
    const bases = await listBases(ctx, productId);
    const active = bases.find((b) => b.isActive) ?? bases[0];
    if (active) alternativeTo = { baseRows: active.baseRows, outroRows: active.outroRows };
  }
  const { value, runId, usage } = await generate({
    ctx,
    productId,
    prompt: basePrompt,
    system: basePrompt.system,
    user: basePrompt.buildUser({
      productInfo: productInfoBlock(product, client),
      productName: product.name,
      alternativeTo,
    }),
    input: { productId, alternative },
    check: (v) =>
      basePrompt.baseStartsCorrectly(v.baseRows, product.name)
        ? null
        : `The first base row's spokenLineBn must start exactly with "${basePrompt.baseOpeningFor(product.name)}".`,
    onText,
  });
  const b = await createBase(ctx, productId, value, runId);
  return { base: b, usage };
}

export async function regenerateBaseRow(
  ctx: Ctx,
  baseId: string,
  section: 'base' | 'outro',
  index: number,
  note?: string,
) {
  const b = await ownBase(ctx, baseId);
  const { product, client } = await ownProduct(ctx, b.productId);
  const rows = section === 'base' ? b.baseRows : b.outroRows;
  if (!rows[index]) throw new Error('Row not found');
  const mustStartWith =
    section === 'base' && index === 0 ? basePrompt.baseOpeningFor(product.name) : undefined;
  const { value, usage } = await generate({
    ctx,
    productId: product.id,
    prompt: baseRowPrompt,
    system: baseRowPrompt.system,
    maxTokens: 8000,
    user: baseRowPrompt.buildUser({
      productInfo: productInfoBlock(product, client),
      section: section === 'base' ? 'BASE' : 'OUTRO',
      rows,
      index,
      mustStartWith,
      note,
    }),
    input: { baseId, section, index, note },
    check: (v) =>
      mustStartWith && !basePrompt.baseStartsCorrectly([v.row], product.name)
        ? `spokenLineBn must start exactly with "${mustStartWith}".`
        : null,
  });
  const next = rows.map((r, i) => (i === index ? value.row : r));
  await updateBaseRows(ctx, baseId, {
    baseRows: section === 'base' ? next : b.baseRows,
    outroRows: section === 'outro' ? next : b.outroRows,
  });
  return { row: value.row, usage };
}

// ---------- C: intros ----------

export async function generateIntros(
  ctx: Ctx,
  videoTestId: string,
  onlyItemId: string | undefined,
  onPartial: (items: unknown[]) => void,
) {
  const test = await ownVideoTest(ctx, videoTestId);
  const { product, client } = await ownProduct(ctx, test.productId);
  const b = await ownBase(ctx, test.baseId);
  const items = (await testItems(ctx, videoTestId)).filter(
    (i) => !onlyItemId || i.item.id === onlyItemId,
  );
  if (!items.length) throw new Error('No hooks in this test');
  const { value, usage } = await generate({
    ctx,
    productId: product.id,
    prompt: introsPrompt,
    system: introsPrompt.systemFor(product.name),
    user: introsPrompt.buildUser({
      productInfo: productInfoBlock(product, client),
      baseRows: b.baseRows,
      outroRows: b.outroRows,
      hooks: items.map((i) => ({
        angleId: i.angle.id,
        name: i.angle.name,
        oneLiner: i.angle.oneLiner,
        hookBn: i.angle.hookBn,
      })),
    }),
    input: { videoTestId, onlyItemId, hooks: items.length },
    check: (v) => {
      const missing = items.filter((i) => !v.intros.some((x) => x.angleId === i.angle.id));
      return missing.length
        ? `Missing intros for angleId ${missing.map((m) => m.angle.id).join(', ')}`
        : null;
    },
    onText: (t) => onPartial(completeArrayItems(t, 'intros')),
  });
  for (const i of items) {
    const intro = value.intros.find((x) => x.angleId === i.angle.id)!;
    const { angleId: _a, ...rest } = intro;
    await setIntro(ctx, i.item.id, rest);
  }
  return { usage };
}

// ---------- D: format variations (one call per format, in parallel) ----------

export type VariationRequest = { formatId: number; extraInputs: Record<string, string> };

export async function generateVariations(
  ctx: Ctx,
  winningScriptId: string,
  requests: VariationRequest[],
  constraints: string,
  onDone: (formatId: number, variation: unknown, usage: Usage) => void,
  onError: (formatId: number, message: string) => void,
) {
  const ws = await ownWinningScript(ctx, winningScriptId);
  const { product, client } = await ownProduct(ctx, ws.productId);
  const brief = briefInputsOf(product);
  if (!requests.length) throw new Error('Pick at least one format');
  if (requests.length > 12) throw new Error('Generate up to 12 formats at a time');

  // Check every format before spending anything.
  for (const r of requests) {
    const f = getFormat(r.formatId);
    const missing = [
      ...missingBriefInputs(f, brief),
      ...generationInputsOf(f).filter((k) => !r.extraInputs[k]?.trim()),
    ];
    if (missing.length) {
      throw new Error(`${f.name} needs: ${missing.map((k) => INPUT_LABELS[k]).join(', ')}`);
    }
  }
  takeGenerationSlot(ctx.userId, requests.length);
  const productInfo = productInfoBlock(product, client);
  const script = scriptText(ws.fullScript);
  const totals = emptyTotals();

  await Promise.all(
    requests.map(async (r) => {
      const f = getFormat(r.formatId);
      const extraInputs = Object.fromEntries(
        generationInputsOf(f).map((k) => [INPUT_LABELS[k], r.extraInputs[k] ?? '']),
      );
      try {
        const { value, runId, usage } = await generate({
          ctx,
          productId: product.id,
          prompt: variationPrompt,
          system: variationPrompt.system,
          skipRateLimit: true,
          user: variationPrompt.buildUser({
            productInfo,
            script,
            format: f,
            extraInputs,
            constraints,
          }),
          input: { winningScriptId, formatId: f.id, extraInputs, constraints },
        });
        add(totals, usage);
        const v = await saveVariation(ctx, {
          winningScriptId,
          formatId: f.id,
          extraInputs: r.extraInputs,
          constraints,
          castLocationProps: value.castLocationProps,
          rows: value.rows,
          estDurationSec: value.estDurationSec,
          generationRunId: runId,
        });
        onDone(f.id, v, usage);
      } catch (err) {
        onError(f.id, err instanceof Error ? err.message : 'Generation failed');
      }
    }),
  );
  return { totals };
}
