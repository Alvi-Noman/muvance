/** We only take on businesses that sell at least this much (taka) a month. */
export const MIN_MONTHLY_SALES = 400_000;

export const SALES_MINIMUM_NOTICE =
  'We currently work only with businesses making 4 lac taka or more in monthly sales.';
export const NOT_ELIGIBLE_MESSAGE =
  "Sorry, your business isn't eligible to book a call right now. We work only with businesses making 4 lac taka or more in monthly sales.";

/** unclear: no usable amount, e.g. "50" (lac? thousand?) or "depends". */
export type SalesVerdict = 'ok' | 'low' | 'unclear';

const UNITS: [RegExp, number][] = [
  [/^(?:crores?|cr|koti|কোটি)$/, 1e7],
  [/^(?:millions?|mil|mn|m)$/, 1e6],
  [/^(?:lacs?|lakhs?|laks?|lacks?|lk|l|লাখ|লক্ষ)$/, 1e5],
  [/^(?:thousands?|hajar|hazar|k|হাজার)$/, 1e3],
];
const AMOUNT =
  /(\d+(?:\.\d+)?)\s*(?:(crores?|cr|koti|millions?|mil|mn|m|lacs?|lakhs?|laks?|lacks?|lk|l|thousands?|hajar|hazar|k)(?![a-z])|(কোটি|লাখ|লক্ষ|হাজার))?/g;
const RANGE = /^\s*(?:-|–|—|~|to|theke|থেকে)\s*$/;

/** Reads a monthly sales answer as people write it: "50 lac", "3-5 lakh", "৫০,০০,০০০ টাকা". */
export function salesVerdict(answer: string): SalesVerdict {
  let text = answer
    .toLowerCase()
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/tk\.?|taka|bdt|৳|টাকা|\/-/g, ' ')
    .replace(/(?:per|a|every|\/)\s*month|monthly/g, ' ')
    // "5,00,000" and "5 00 000" are one number.
    .replace(/(\d),\s*(?=\d)/g, '$1')
    .replace(/(\d)\s(?=\d{2,3}(?!\d))/g, '$1')
    // "2 months old" isn't an amount.
    .replace(/\d+\s*(?:months?|years?|yrs?|weeks?|days?|মাস|বছর|দিন)/g, ' ');
  if (/[$€£]|usd|dollar|year|annual|week|daily|per day|a day/.test(text)) return 'unclear';
  text = text.trim();

  const found = [...text.matchAll(AMOUNT)].map((m) => ({
    n: Number(m[1]),
    unit: UNITS.find(([re]) => re.test(m[2] ?? m[3] ?? ''))?.[1] ?? 0,
    start: m.index,
    end: m.index + m[0].length,
  }));

  if (!found.length) {
    if (
      /sure|idea|know|share|tell|say|privat|confiden|discuss|fixed|var(?:y|ies)|depend/.test(text)
    )
      return 'unclear';
    return /\b(?:new|notun|start\w*|launch\w*|pre-?launch|no|not|none|nil|zero|nothing|yet|n\/a|na|nai|nei|shuru|haven'?t|don'?t)\b|নতুন|শুরু|নেই|নাই|শূন্য|হয়নি/.test(
      text,
    )
      ? 'low'
      : 'unclear';
  }

  const amounts: { value: number; unit: number }[] = [];
  for (const [i, part] of found.entries()) {
    const next = found[i + 1];
    let unit = part.unit;
    // "3-5 lac": the first number shares the second's unit.
    if (!unit && part.n < 1000 && next?.unit && RANGE.test(text.slice(part.end, next.start))) {
      unit = next.unit;
    }
    if (!unit && part.n > 0 && part.n < 1000) return 'unclear';
    const value = part.n * (unit || 1);
    const previous = amounts.at(-1);
    const gap = i ? text.slice(found[i - 1]!.end, part.start) : '';
    if (previous && unit && previous.unit > unit && /^\s*(?:and)?\s*$/.test(gap)) {
      // "1 crore 20 lac" is one amount.
      previous.value += value;
      previous.unit = unit;
    } else {
      amounts.push({ value, unit });
    }
  }
  // A range (or two months' figures) counts as its average. Rounded: 4.1 * 1e5 isn't exact.
  const average = Math.round(amounts.reduce((sum, a) => sum + a.value, 0) / amounts.length);
  // "Less than 4 lac" names the minimum but says they're under it.
  const under = /<|less than|under|below|up ?to|kom\b|কম/.test(text);
  if (average === MIN_MONTHLY_SALES && under) return 'low';
  return average >= MIN_MONTHLY_SALES ? 'ok' : 'low';
}
