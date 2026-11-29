import type { ScriptRow, VariationRow } from '@/db/schema';
import type { Angle } from '@/lib/data/angles';
import type { Base, VideoTestItem } from '@/lib/data/production';
import { prettyDay } from '@/lib/dates';
import { getFormat } from '@/lib/formats';
import { esc, htmlDoc } from './render';

const header = (kicker: string, title: string, sub: string) => `
  <div class="brand small">MUVANCE · ${esc(kicker)}</div>
  <h1>${esc(title)}</h1>
  <div class="muted">${sub}</div>`;

// ---------- Designer brief ----------

export function designerBriefHtml(opts: {
  clientName: string;
  productName: string;
  angles: Angle[];
}) {
  const pages = opts.angles.map(
    (a, i) => `
    <section class="page">
      ${header('Designer brief', `${opts.productName}`, `${esc(opts.clientName)} · Angle ${i + 1} of ${opts.angles.length} · ${esc(a.stage)}`)}
      <h2>${esc(a.name)}</h2>
      <div class="muted">${esc(a.oneLiner)}</div>
      <div class="box"><div class="label">Headline (big)</div><div class="bn big">${esc(a.hookBn)}</div></div>
      <div class="box"><div class="label">Sub-headline</div><div class="bn" style="font-size:14pt">${esc(a.subHeadlineBn)}</div></div>
      <div class="box"><div class="label">CTA badge</div><div class="bn" style="font-size:13pt;font-weight:600">${esc(a.ctaBadge)}</div></div>
      <div class="box"><div class="label">Visual idea</div><div>${esc(a.visualIdea)}</div></div>
      ${a.proofElement ? `<div class="box"><div class="label">Proof to show</div><div class="bn">${esc(a.proofElement)}</div></div>` : ''}
      <p class="small muted">Static graphic for a daily angle test. Keep the headline readable on a phone in under a second.</p>
    </section>`,
  );
  return htmlDoc(`Designer brief ${opts.productName}`, pages.join(''));
}

// ---------- Shoot sheet ----------

function rowsTable(rows: ScriptRow[]) {
  return `<table><thead><tr><th style="width:16%">Part</th><th style="width:44%">Spoken line</th><th style="width:22%">On screen</th><th>B-roll</th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td>${esc(r.part)}</td><td class="bn" style="font-size:12pt">${esc(r.spokenLineBn)}</td><td class="bn">${esc(r.onScreenText)}</td><td class="small">${esc(r.broll)}</td></tr>`).join('')}
  </tbody></table>`;
}

export function shootSheetHtml(opts: {
  clientName: string;
  productName: string;
  weekStart: string;
  base: Base;
  items: { item: VideoTestItem; angle: Angle }[];
}) {
  const { base, items } = opts;
  const cover = `
  <section class="page">
    ${header('Shoot sheet', opts.productName, `${esc(opts.clientName)} · week of ${esc(prettyDay(opts.weekStart))} · base v${base.version}`)}
    <h2>Production note</h2>
    <div class="box" style="font-size:13pt">
      <b>Record the BASE and OUTRO once.</b><br>
      Record <b>each intro separately</b> (${items.length} intros). Only the hook changes between videos.
    </div>
    <h3>Videos in this test</h3>
    <table><thead><tr><th>#</th><th>Hook</th><th>Ad name</th></tr></thead><tbody>
    ${items.map((i) => `<tr><td>H${i.item.hookIndex}</td><td class="bn">${esc(i.angle.hookBn)}<div class="small muted">${esc(i.angle.name)}</div></td><td>${esc(i.item.adName)}</td></tr>`).join('')}
    </tbody></table>
  </section>`;

  const intros = items
    .map(
      (i) => `
  <section class="page">
    <div class="brand small">INTRO H${i.item.hookIndex} · ${esc(i.item.adName)}</div>
    <h2 style="margin-top:4pt">${esc(i.angle.name)}</h2>
    <div class="label">Say this</div>
    <div class="bn big" style="font-size:24pt">${esc(i.item.intro?.spokenIntroBn ?? '(no intro written yet)')}</div>
    <div class="box"><div class="label">On screen, first 3 seconds</div><div class="bn" style="font-size:16pt;font-weight:600">${esc(i.item.intro?.onScreenText)}</div></div>
    <div class="box"><div class="label">First 3 seconds visual</div>${esc(i.item.intro?.first3SecVisual)}</div>
    <div class="box"><div class="label">Delivery</div>${esc(i.item.intro?.deliveryNote)}</div>
    <p class="muted small">Then flow straight into the base: <span class="bn">“${esc(base.baseRows[0]?.spokenLineBn.slice(0, 40))}…”</span> · about ${esc(i.item.intro?.estDurationSec)} sec</p>
  </section>`,
    )
    .join('');

  const baseOutro = `
  <section class="page">
    <div class="brand small">BASE v${base.version} · record once</div>
    ${rowsTable(base.baseRows)}
    <h2>Outro / CTA · record once</h2>
    ${rowsTable(base.outroRows)}
    <p class="muted small">Base + outro ≈ ${base.estDurationSec} sec</p>
  </section>`;

  const editorMap = `
  <section class="page">
    <h2 style="margin-top:0">Editor map</h2>
    <table><thead><tr><th>Video</th><th>Edit</th><th>Ad name</th></tr></thead><tbody>
    ${items.map((i) => `<tr><td>Video ${i.item.hookIndex}</td><td>Intro H${i.item.hookIndex} + Base v${base.version} + Outro</td><td><b>${esc(i.item.adName)}</b></td></tr>`).join('')}
    </tbody></table>
    <p class="small muted">Same base and outro in every video. Name each ad exactly as above so results can be matched.</p>
  </section>`;

  return htmlDoc(`Shoot sheet ${opts.productName}`, cover + intros + baseOutro + editorMap);
}

// ---------- Script variations ----------

function variationTable(rows: VariationRow[]) {
  return `<table><thead><tr><th style="width:9%">Time</th><th style="width:13%">Who</th><th style="width:38%">Spoken line</th><th style="width:20%">On screen</th><th>Shot / visual</th></tr></thead><tbody>
  ${rows.map((r) => `<tr><td>${esc(r.time)}</td><td>${esc(r.speaker)}</td><td class="bn" style="font-size:11.5pt">${esc(r.spokenLineBn)}</td><td class="bn">${esc(r.onScreenText)}</td><td class="small">${esc(r.shot)}</td></tr>`).join('')}
  </tbody></table>`;
}

export function variationsHtml(opts: {
  clientName: string;
  productName: string;
  scriptTitle: string;
  variations: {
    formatId: number;
    version: number;
    castLocationProps: string;
    rows: VariationRow[];
    estDurationSec: number;
  }[];
}) {
  const pages = opts.variations.map((v) => {
    const f = getFormat(v.formatId);
    return `
    <section class="page">
      ${header(`Script variation · ${f.stage.join('/')}`, f.name, `${esc(opts.clientName)} · ${esc(opts.productName)} · from “${esc(opts.scriptTitle)}” · v${v.version} · ~${v.estDurationSec}s`)}
      <div class="box"><div class="label">Cast · Location · Props</div>${esc(v.castLocationProps)}</div>
      ${variationTable(v.rows)}
    </section>`;
  });
  return htmlDoc(`Scripts ${opts.productName}`, pages.join(''));
}
