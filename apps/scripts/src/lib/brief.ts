import type { product as productTable, client as clientTable } from '@/db/schema';
import { formatsUnlockedBy, type BriefInput } from './formats';

export type Product = typeof productTable.$inferSelect;
export type Client = typeof clientTable.$inferSelect;

export type BriefKey =
  | 'name'
  | 'businessType'
  | 'competitionLevel'
  | 'priceOffer'
  | 'whatItDoes'
  | 'whoBuys'
  | 'problems'
  | 'benefits'
  | 'deliveryPayment'
  | 'cpaCapTk'
  | 'provenResults'
  | 'realReviews'
  | 'realComments'
  | 'callNotes'
  | 'objections'
  | 'expertInfo'
  | 'returnPolicy'
  | 'comboDetails'
  | 'offerDeadline'
  | 'restockInfo'
  | 'milestone'
  | 'links';

export type FieldKind = 'text' | 'textarea' | 'list' | 'number' | 'select';
export type BriefField = {
  key: BriefKey;
  label: string;
  kind: FieldKind;
  level: 'required' | 'cpa' | 'unlocks' | 'recommended' | 'optional';
  placeholder?: string;
  max?: number;
  options?: { value: string; label: string }[];
};

export const BRIEF_FIELDS: BriefField[] = [
  { key: 'name', label: 'Product name', kind: 'text', level: 'required' },
  {
    key: 'businessType',
    label: 'Business type',
    kind: 'select',
    level: 'required',
    options: [
      { value: 'problem_solving', label: 'Problem solving' },
      { value: 'lifestyle', label: 'Lifestyle' },
    ],
  },
  {
    key: 'competitionLevel',
    label: 'Competition level',
    kind: 'select',
    level: 'required',
    options: [
      { value: 'has_competition', label: 'Has competition' },
      { value: 'no_competition', label: 'No competition' },
    ],
  },
  {
    key: 'priceOffer',
    label: 'Price & offer',
    kind: 'text',
    level: 'required',
    placeholder: '১২৫০ টাকা, ২টা নিলে ২২০০',
  },
  { key: 'whatItDoes', label: 'What it does', kind: 'textarea', level: 'required' },
  { key: 'whoBuys', label: 'Who buys it', kind: 'textarea', level: 'required' },
  { key: 'problems', label: 'Main problems it solves', kind: 'list', level: 'required' },
  { key: 'benefits', label: 'Key benefits / features', kind: 'list', level: 'required', max: 5 },
  {
    key: 'deliveryPayment',
    label: 'Delivery & payment',
    kind: 'text',
    level: 'required',
    placeholder: 'Cash on delivery, 2–3 days, ৳80 inside Dhaka',
  },
  { key: 'cpaCapTk', label: 'CPA cap (Tk)', kind: 'number', level: 'cpa' },
  { key: 'provenResults', label: 'Proven results / numbers', kind: 'textarea', level: 'unlocks' },
  { key: 'realReviews', label: 'Real customer reviews', kind: 'textarea', level: 'unlocks' },
  {
    key: 'realComments',
    label: 'Real customer comments / inbox messages',
    kind: 'textarea',
    level: 'unlocks',
  },
  {
    key: 'callNotes',
    label: 'Sales call notes',
    kind: 'textarea',
    level: 'unlocks',
    placeholder: 'Questions and objections from confirmation calls',
  },
  { key: 'objections', label: 'Common objections', kind: 'list', level: 'recommended' },
  { key: 'expertInfo', label: 'Expert / credentials available', kind: 'text', level: 'unlocks' },
  { key: 'returnPolicy', label: 'Return / exchange policy', kind: 'text', level: 'unlocks' },
  { key: 'comboDetails', label: 'Combo / bundle details', kind: 'text', level: 'unlocks' },
  { key: 'offerDeadline', label: 'Current offer deadline', kind: 'text', level: 'unlocks' },
  { key: 'restockInfo', label: 'Restock info', kind: 'text', level: 'unlocks' },
  {
    key: 'milestone',
    label: 'Customer milestone',
    kind: 'text',
    level: 'unlocks',
    placeholder: '10,000 customers',
  },
  { key: 'links', label: 'Links / reference notes', kind: 'textarea', level: 'optional' },
];

export function unlocksFor(key: BriefKey): string[] {
  return formatsUnlockedBy(key as BriefInput).map((f) => f.name);
}

function filled(p: Product, key: BriefKey): boolean {
  const v = p[key];
  if (Array.isArray(v)) return v.some((x) => String(x).trim());
  if (typeof v === 'number') return v > 0;
  return Boolean(v && String(v).trim());
}

export function briefCompleteness(p: Product) {
  const required = BRIEF_FIELDS.filter((f) => f.level === 'required');
  const scored = BRIEF_FIELDS.filter((f) => f.level !== 'optional');
  const missingRequired = required.filter((f) => !filled(p, f.key)).map((f) => f.label);
  const done = scored.filter((f) => filled(p, f.key)).length;
  return {
    percent: Math.round((done / scored.length) * 100),
    missingRequired,
    requiredDone: missingRequired.length === 0,
  };
}

export function briefInputsOf(p: Product): Record<BriefInput, string> {
  return {
    provenResults: p.provenResults,
    realReviews: p.realReviews,
    realComments: p.realComments,
    callNotes: p.callNotes,
    expertInfo: p.expertInfo,
    returnPolicy: p.returnPolicy,
    comboDetails: p.comboDetails,
    offerDeadline: p.offerDeadline,
    restockInfo: p.restockInfo,
    milestone: p.milestone,
  };
}

const orNone = (s: string | null | undefined) => (s && s.trim() ? s.trim() : 'none provided');
const list = (a: string[]) => {
  const items = a.map((x) => x.trim()).filter(Boolean);
  return items.length ? items.map((x) => `  - ${x}`).join('\n') : '  none provided';
};

/** The PRODUCT INFO block that goes into every prompt. */
export function productInfoBlock(p: Product, c: Pick<Client, 'name' | 'notes'>): string {
  return [
    'PRODUCT INFO',
    `Product name: ${p.name}`,
    `Client / brand: ${c.name}`,
    `Business type: ${p.businessType === 'problem_solving' ? 'problem solving' : 'lifestyle'}`,
    `Competition level: ${p.competitionLevel === 'has_competition' ? 'has competition (market already knows this kind of product)' : 'no competition (market does not know this product yet)'}`,
    `Price & offer: ${orNone(p.priceOffer)}`,
    `What it does: ${orNone(p.whatItDoes)}`,
    `Who buys it: ${orNone(p.whoBuys)}`,
    `Main problems:\n${list(p.problems)}`,
    `Key benefits:\n${list(p.benefits)}`,
    `Delivery & payment: ${orNone(p.deliveryPayment)}`,
    `Proven results: ${orNone(p.provenResults)}`,
    `Real reviews: ${orNone(p.realReviews)}`,
    `Real comments: ${orNone(p.realComments)}`,
    `Sales call notes: ${orNone(p.callNotes)}`,
    `Objections:\n${list(p.objections)}`,
    `Expert info: ${orNone(p.expertInfo)}`,
    `Return policy: ${orNone(p.returnPolicy)}`,
    `Combo: ${orNone(p.comboDetails)}`,
    `Offer deadline: ${orNone(p.offerDeadline)}`,
    `Restock: ${orNone(p.restockInfo)}`,
    `Milestone: ${orNone(p.milestone)}`,
    `Client notes / brand voice: ${orNone(c.notes)}`,
  ].join('\n');
}
