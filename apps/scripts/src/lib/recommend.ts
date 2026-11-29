import {
  FORMATS,
  INPUT_LABELS,
  missingBriefInputs,
  type BriefInput,
  type Format,
  type Stage,
} from './formats';

export type Recommendation = { format: Format; reason: string };

const EFFORT_RANK = { low: 0, medium: 1, high: 2 } as const;

/**
 * The "Recommended 5": formats whose inputs are present, in a stage mix that fits the
 * competition level, preferring low effort and a variety of talent (at least one with no talent).
 */
export function recommendFormats(opts: {
  competitionLevel: 'has_competition' | 'no_competition';
  brief: Partial<Record<BriefInput, string>>;
  alreadyGenerated: number[];
  count?: number;
}): Recommendation[] {
  const { competitionLevel, brief, alreadyGenerated } = opts;
  const mix: Stage[] =
    competitionLevel === 'has_competition'
      ? ['MOF', 'MOF', 'MOF', 'BOF', 'TOF']
      : ['TOF', 'TOF', 'TOF', 'MOF', 'BOF'];

  const available = FORMATS.filter(
    (f) => missingBriefInputs(f, brief).length === 0 && !alreadyGenerated.includes(f.id),
  )
    // Formats that need a typed-in input every time aren't preselected.
    .filter((f) => f.requires.every((k) => k in brief));

  const picked: Recommendation[] = [];
  const used = new Set<number>();
  const talentsUsed = new Set<string>();

  for (const stage of mix) {
    const candidates = available
      .filter((f) => f.stage.includes(stage) && !used.has(f.id))
      .sort((a, b) => {
        const e = EFFORT_RANK[a.effort] - EFFORT_RANK[b.effort];
        if (e !== 0) return e;
        // Prefer a talent type not used yet, then formats that use real proof.
        const ta = talentsUsed.has(a.talent) ? 1 : 0;
        const tb = talentsUsed.has(b.talent) ? 1 : 0;
        if (ta !== tb) return ta - tb;
        return b.requires.length - a.requires.length || a.id - b.id;
      });
    const f = candidates[0];
    if (!f) continue;
    used.add(f.id);
    talentsUsed.add(f.talent);
    picked.push({ format: f, reason: reasonFor(f, stage, competitionLevel) });
  }

  // At least one format without talent.
  if (!picked.some((r) => r.format.talent === 'none')) {
    const noTalent = available
      .filter((f) => f.talent === 'none' && !used.has(f.id))
      .sort((a, b) => EFFORT_RANK[a.effort] - EFFORT_RANK[b.effort])[0];
    if (noTalent) {
      // Replace the last pick of the most-represented stage.
      const counts = new Map<Stage, number>();
      for (const r of picked)
        counts.set(r.format.stage[0]!, (counts.get(r.format.stage[0]!) ?? 0) + 1);
      let idx = picked.length - 1;
      let best = 0;
      picked.forEach((r, i) => {
        const c = counts.get(r.format.stage[0]!) ?? 0;
        if (c >= best) {
          best = c;
          idx = i;
        }
      });
      const stage = noTalent.stage[0]!;
      const replacement = {
        format: noTalent,
        reason: `${reasonFor(noTalent, stage, competitionLevel)} · no talent needed`,
      };
      if (picked.length < (opts.count ?? 5)) picked.push(replacement);
      else picked[idx] = replacement;
    }
  }
  return picked.slice(0, opts.count ?? 5);
}

function reasonFor(f: Format, stage: Stage, competition: string): string {
  const why =
    stage === 'MOF'
      ? competition === 'has_competition'
        ? 'MOF: you have competition, so social proof wins'
        : 'MOF: builds trust once they know the product'
      : stage === 'TOF'
        ? competition === 'no_competition'
          ? 'TOF: the market doesn’t know this product yet'
          : 'TOF: reaches new people'
        : 'BOF: closes people who already know you';
  const extra = f.requires.length
    ? ` · uses your ${f.requires.map((k) => INPUT_LABELS[k]).join(', ')}`
    : '';
  return `${why}${f.effort === 'low' ? ' · low effort' : ''}${extra}`;
}
