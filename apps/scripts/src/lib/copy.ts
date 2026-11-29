// Plain text for WhatsApp / Messenger: *bold* headings, no tables.
import type { Intro, ScriptRow, VariationRow } from '@/db/schema';

type AngleLike = {
  name: string;
  oneLiner: string;
  stage: string;
  hookBn: string;
  subHeadlineBn: string;
  visualIdea: string;
  proofElement: string | null;
  ctaBadge: string;
};

export function designerBriefText(a: AngleLike, productName: string) {
  return [
    `*Designer brief: ${productName}*`,
    `Angle: ${a.name} (${a.stage})`,
    a.oneLiner,
    '',
    `*Headline:* ${a.hookBn}`,
    `*Sub-headline:* ${a.subHeadlineBn}`,
    `*CTA badge:* ${a.ctaBadge}`,
    `*Visual:* ${a.visualIdea}`,
    a.proofElement ? `*Proof to show:* ${a.proofElement}` : '',
  ]
    .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
    .join('\n')
    .trim();
}

export function rowsCopy(title: string, rows: ScriptRow[]) {
  return [
    `*${title}*`,
    ...rows.map(
      (r) => `${r.spokenLineBn}${r.onScreenText ? `\n   _On screen:_ ${r.onScreenText}` : ''}`,
    ),
  ].join('\n');
}

export function baseCopy(
  productName: string,
  version: number,
  base: ScriptRow[],
  outro: ScriptRow[],
) {
  return [
    `*${productName}: base v${version}*`,
    '',
    rowsCopy('BASE', base),
    '',
    rowsCopy('OUTRO', outro),
  ].join('\n');
}

export function introCopy(hookIndex: number, adName: string, intro: Intro) {
  return [
    `*H${hookIndex} · ${adName}*`,
    intro.spokenIntroBn,
    `_On screen (first 3 sec):_ ${intro.onScreenText}`,
    `_Visual:_ ${intro.first3SecVisual}`,
    `_Delivery:_ ${intro.deliveryNote}`,
  ].join('\n');
}

export function variationCopy(formatName: string, castLocationProps: string, rows: VariationRow[]) {
  return [
    `*${formatName}*`,
    castLocationProps,
    '',
    ...rows.map((r) =>
      [
        `*${r.time}*${r.speaker ? ` · ${r.speaker}` : ''}`,
        r.spokenLineBn ? r.spokenLineBn : '',
        r.onScreenText ? `_On screen:_ ${r.onScreenText}` : '',
        r.shot ? `_Shot:_ ${r.shot}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    ),
  ].join('\n\n');
}
