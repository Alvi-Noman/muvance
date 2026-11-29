import { describe, expect, it } from 'vitest';
import { completeArrayItems } from '@/lib/ai/stream';
import { adNameFor } from '@/lib/data/production';
import { dayIndexInWeek, ddmm, weekStartOf } from '@/lib/dates';
import { BRIEF_INPUTS, FORMATS, getFormat, missingBriefInputs } from '@/lib/formats';
import { baseStartsCorrectly } from '@/lib/prompts/base';
import { recommendFormats } from '@/lib/recommend';

const emptyBrief = Object.fromEntries(BRIEF_INPUTS.map((k) => [k, ''])) as Record<
  (typeof BRIEF_INPUTS)[number],
  string
>;

describe('format library', () => {
  it('has the 60 formats plus "What people think we sell vs what we actually sell"', () => {
    expect(FORMATS).toHaveLength(61);
    expect(new Set(FORMATS.map((f) => f.id)).size).toBe(61);
    expect(getFormat(61).name).toBe('What people think we sell vs what we actually sell');
  });

  it('formats with missing brief inputs are locked and say what they need', () => {
    expect(missingBriefInputs(getFormat(2), emptyBrief)).toEqual(['realReviews']);
    expect(missingBriefInputs(getFormat(2), { ...emptyBrief, realReviews: 'real' })).toEqual([]);
    expect(missingBriefInputs(getFormat(1), emptyBrief)).toEqual([]);
  });
});

describe('recommended 5', () => {
  it('has_competition → 3 MOF + 1 BOF + 1 TOF, only available formats, one without talent', () => {
    const recs = recommendFormats({
      competitionLevel: 'has_competition',
      brief: emptyBrief,
      alreadyGenerated: [],
    });
    expect(recs).toHaveLength(5);
    for (const r of recs) expect(missingBriefInputs(r.format, emptyBrief)).toEqual([]);
    expect(recs.some((r) => r.format.talent === 'none')).toBe(true);
    expect(recs.filter((r) => r.format.stage.includes('MOF')).length).toBeGreaterThanOrEqual(2);
    expect(recs.every((r) => r.reason.length > 0)).toBe(true);
  });

  it('no_competition leans TOF and skips formats already generated', () => {
    const first = recommendFormats({
      competitionLevel: 'no_competition',
      brief: emptyBrief,
      alreadyGenerated: [],
    });
    expect(first.filter((r) => r.format.stage.includes('TOF')).length).toBeGreaterThanOrEqual(3);
    const again = recommendFormats({
      competitionLevel: 'no_competition',
      brief: emptyBrief,
      alreadyGenerated: first.map((r) => r.format.id),
    });
    expect(again.some((r) => first.some((f) => f.format.id === r.format.id))).toBe(false);
  });
});

describe('base opening', () => {
  it('must start with "এটা হচ্ছে {product}"', () => {
    const r = (s: string) => [{ part: '', spokenLineBn: s, onScreenText: '', broll: '' }];
    expect(baseStartsCorrectly(r('এটা হচ্ছে ClearDrain, একটা পাউডার'), 'ClearDrain')).toBe(true);
    expect(baseStartsCorrectly(r('  এটা হচ্ছে ClearDrain'), 'ClearDrain')).toBe(true);
    expect(baseStartsCorrectly(r('ClearDrain হচ্ছে'), 'ClearDrain')).toBe(false);
  });
});

describe('dates and ad names', () => {
  it('weeks start on Saturday and Thursday is day 6', () => {
    expect(weekStartOf('2026-11-29', 'SAT')).toBe('2026-11-28'); // Sunday → Saturday
    expect(dayIndexInWeek('2026-12-03', 'SAT')).toBe(5); // Thursday
    expect(ddmm('2026-12-03')).toBe('0312');
    expect(adNameFor('FreshHome BD', 'ClearDrain', 2, '2026-12-03')).toBe(
      'FRESHHOMEBD_CLEARDRAIN_H2_0312',
    );
  });
});

describe('streaming JSON', () => {
  it('returns only complete objects', () => {
    const partial = '{"selected":[{"name":"A","hookBn":"এক } {"},{"name":"B","hoo';
    expect(completeArrayItems(partial, 'selected')).toEqual([{ name: 'A', hookBn: 'এক } {' }]);
  });
});
