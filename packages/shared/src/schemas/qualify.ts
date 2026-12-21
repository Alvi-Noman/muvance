/** We only take on businesses that sell at least this much (taka) a month. */
export const MIN_MONTHLY_SALES = 400_000;

export const SALES_MINIMUM_NOTICE =
  'We currently work only with businesses making 4 lac taka or more in monthly sales.';
/** Shown only to someone who raised a low sales answer after Book told them the minimum. */
export const NOT_ELIGIBLE_MESSAGE =
  "You increased your monthly sales after seeing our minimum, so we take your first answer as the real one. Based on that answer, we can't accept this booking. We work only with businesses making 4 lac taka or more in monthly sales.";

/** unclear: no usable amount, e.g. "50" (lac? thousand?) or "depends". */
export type SalesVerdict = 'ok' | 'low' | 'unclear';

// Units as people spell them, slips included ("lackh", "core").
const CRORE = 'crores?|corers?|cores?|cror|cr|koti';
const MILLION = 'millions?|mil|mn|m';
const LAC = "lac'?s?|la+kh?'?s?|lackh?s?|lax|lk|l";
const THOUSAND = 'thousands?|thousends?|thousnds?|ha[jz]a+r|k';
const UNITS: [RegExp, number][] = [
  [new RegExp(`^(?:${CRORE}|কোটি)$`), 1e7],
  [new RegExp(`^(?:${MILLION})$`), 1e6],
  [new RegExp(`^(?:${LAC}|লাখ|লক্ষ|লাক)$`), 1e5],
  [new RegExp(`^(?:${THOUSAND}|হাজার)$`), 1e3],
];
const LATIN_UNIT = `(?:${CRORE}|${MILLION}|${LAC}|${THOUSAND})(?![a-z])`;
const BANGLA_UNIT = 'কোটি|লাখ|লক্ষ|লাক|হাজার';
const AMOUNT = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:(${LATIN_UNIT})|(${BANGLA_UNIT}))?`, 'g');
const RANGE = /^\s*(?:-|–|—|~|\/|to|or|theke|থেকে|বা)\s*$/;

/** Numbers written as words, read only right before a unit: "four lac", "char lakh", "চার লাখ". */
const NUMBER_WORDS: [string, number][] = [
  ['one|ek|এক', 1],
  ['two|dui|দুই', 2],
  ['three|tin|teen|তিন', 3],
  ['four|char|চার', 4],
  ['five|pach|panch|পাঁচ|পাচ', 5],
  ['six|choy|ছয়|ছয়', 6],
  ['seven|shat|sat|সাত', 7],
  ['eight|aat|আট', 8],
  ['nine|noy|নয়|নয়', 9],
  ['ten|dosh|দশ', 10],
  ['fifteen|ponero|পনেরো', 15],
  ['twenty|bish|বিশ', 20],
  ['thirty|trish|ত্রিশ', 30],
  ['forty|chollish|চল্লিশ', 40],
  ['fifty|ponchash|পঞ্চাশ', 50],
];
const WORD_AMOUNTS = NUMBER_WORDS.map(
  ([words, n]) =>
    [
      new RegExp(`(^|[\\s-])(?:${words})\\s+(?=${LATIN_UNIT}|${BANGLA_UNIT})`, 'g'),
      `$1${n} `,
    ] as const,
);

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
    // So is "4.00.000", with dots for commas.
    .replace(/\d{1,3}(?:\.\d{2,3}){2,}/g, (n) => n.replaceAll('.', ''))
    // "2 months old" isn't an amount.
    .replace(/\d+\s*(?:months?|years?|yrs?|weeks?|days?|মাস|বছর|দিন)/g, ' ');
  if (/[$€£]|usd|dollar|year|annual|week|daily|per day|a day/.test(text)) return 'unclear';
  text = text.trim();
  for (const [word, digits] of WORD_AMOUNTS) text = text.replace(word, digits);

  const found = [...text.matchAll(AMOUNT)].map((m) => ({
    n: Number(m[1]),
    unit: UNITS.find(([re]) => re.test(m[2] ?? m[3] ?? ''))?.[1] ?? 0,
    start: m.index,
    end: m.index + m[0].length,
  }));

  if (!found.length) {
    if (
      /sure|idea|know|share|tell|say|privat|confiden|discuss|fixed|exact|var(?:y|ies)|depend/.test(
        text,
      )
    )
      return 'unclear';
    return /\b(?:new|low|small|notun|start\w*|launch\w*|pre-?launch|no|not|none|nil|zero|nothing|yet|n\/a|na|nai|nei|shuru|haven'?t|don'?t)\b|নতুন|শুরু|নেই|নাই|শূন্য|হয়নি/.test(
      text,
    )
      ? 'low'
      : 'unclear';
  }

  const amounts: { value: number; unit: number }[] = [];
  for (const [i, part] of found.entries()) {
    const next = found[i + 1];
    let unit = part.unit;
    if (!unit && part.n < 1000 && next && RANGE.test(text.slice(part.end, next.start))) {
      // "3/4000000": only the full number after it says how much.
      if (!next.unit && next.n >= 1000) continue;
      // "3-5 lac": the first number shares the second's unit. But "50-1 lakh" starts lower:
      // they mean 50 thousand.
      unit = next.unit > 1e3 && part.n > next.n ? 1e3 : next.unit;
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
  // A range (or two months' figures) counts as its highest. Rounded: 4.1 * 1e5 isn't exact.
  const highest = Math.round(Math.max(...amounts.map((a) => a.value)));
  // "Less than 4 lac" names the minimum but says they're under it.
  const under = /<|less than|under|below|up ?to|kom\b|কম/.test(text);
  if (highest === MIN_MONTHLY_SALES && under) return 'low';
  return highest >= MIN_MONTHLY_SALES ? 'ok' : 'low';
}
