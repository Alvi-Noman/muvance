/**
 * Multi-page A4 documents in the company style (the appointment letter and the client contract).
 *
 * A document is a list of blocks (a heading, a numbered clause, a bullet…). A small script inside
 * it lays them out on A4 pages once the fonts have loaded, so the page breaks are the same in the
 * preview and in the PDF. Headings stay with the block after them, and every page but the last,
 * which is signed in full, gets boxes for initials.
 */
import { LOGO_POLYGONS, esc } from './templates';

/* ------------------------------------------------------------------ */
/* Blocks                                                              */
/* ------------------------------------------------------------------ */

export const strong = (s: string) => `<strong>${s}</strong>`;
export const block = (html: string, cls = '') => `<div class="blk ${cls}">${html}</div>`;

/** A numbered clause: its heading, then numbered sub-clauses with optional bullets under them. */
export type Part = string | { bullets: string[] } | { raw: string };

export type Clause = { title: string; parts: Part[] };

export function clauses(list: Clause[]) {
  return list
    .map(({ title, parts }, i) => {
      const n = i + 1;
      let sub = 0;
      const body = parts.map((part, j) => {
        if (typeof part === 'string') {
          sub += 1;
          // A sentence that introduces a list stays on the page with the list's first item.
          const next = parts[j + 1];
          const keep = next && typeof next === 'object' && 'bullets' in next ? 'keep' : '';
          return block(`<span class="num">${n}.${sub}</span><div>${part}</div>`, `sub ${keep}`);
        }
        if ('raw' in part) return block(part.raw, 'raw');
        return part.bullets
          .map((b) => block(`<span></span><span class="dot"></span><div>${b}</div>`, 'bullet'))
          .join('\n');
      });
      return [block(`<span class="num">${n}</span>${esc(title)}`, 'clause keep'), ...body].join(
        '\n',
      );
    })
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* The document                                                        */
/* ------------------------------------------------------------------ */

export type PagedDocument = {
  fileName: string;
  /** Right side of the running header, from page 2 on. */
  running: string;
  referenceNo: string;
  /** Who initials each page, e.g. "Employee". */
  initials: string[];
  /** The blocks, as HTML. */
  flow: string;
  /** Extra CSS for this document. */
  style?: string;
};

export function pagedDocument(d: PagedDocument) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(d.fileName)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root{ --ink:#171721; --ink-2:#4A4A5A; --muted:#80808F; --line:#E7E7EE; --soft:#F6F6F9; --accent:#5266EB; }
  @page{ size:A4; margin:0; }
  *{ box-sizing:border-box; }
  html,body{ margin:0; background:#fff; }
  body{ font-family:"Inter",-apple-system,"Segoe UI",Helvetica,Arial,sans-serif; color:var(--ink-2);
        font-size:9.6pt; line-height:1.55; -webkit-font-smoothing:antialiased; font-feature-settings:"ss01","cv11"; }
  strong{ color:var(--ink); font-weight:500; }
  @media screen{ html,body{ background:#DCDCE3; } .page + .page{ margin-top:16px; } }

  .page{ width:210mm; height:296mm; overflow:hidden; background:#fff; padding:12mm 15mm 9mm;
         display:flex; flex-direction:column; break-after:page; }
  .page.last{ break-after:auto; }
  .content{ flex:1 1 auto; min-height:0; overflow:hidden; display:flow-root; padding-top:5mm; }
  #flow{ position:absolute; left:-9999px; width:180mm; visibility:hidden; }

  /* Letterhead on page 1, a short running header after. */
  .letterhead{ display:flex; justify-content:space-between; align-items:flex-start; padding-bottom:5mm; border-bottom:1px solid var(--line); }
  .brand{ display:flex; align-items:center; gap:10px; }
  .brand .logo{ height:22px; width:auto; display:block; }
  .wordmark{ font-weight:600; font-size:15px; color:var(--ink); letter-spacing:-.01em; }
  .from{ text-align:right; font-size:8.5pt; color:var(--muted); line-height:1.55; }
  .from strong{ color:var(--ink); }
  .running{ display:flex; justify-content:space-between; align-items:center; padding-bottom:3mm; border-bottom:1px solid var(--line); font-size:8pt; color:var(--muted); }
  .running .brand{ gap:7px; }
  .running .logo{ height:13px; }
  .running .wordmark{ font-size:10.5px; }

  .foot{ display:flex; justify-content:space-between; align-items:flex-end; gap:6mm; padding-top:3mm; border-top:1px solid var(--line); font-size:7.8pt; color:var(--muted); }
  .foot .right{ display:flex; gap:7mm; align-items:flex-end; white-space:nowrap; }
  .initials{ display:flex; align-items:flex-end; gap:2mm; }
  .initials i{ display:inline-block; width:18mm; border-bottom:1px solid var(--ink-2); }
  .pno{ color:var(--ink); }

  /* Blocks */
  .blk{ margin-top:2.2mm; }
  .content > .blk:first-child{ margin-top:0; }
  .title{ font-size:24pt; font-weight:500; color:var(--ink); letter-spacing:-.025em; line-height:1.1; margin-top:2mm; }
  .subtitle{ color:var(--muted); font-size:10pt; margin:1mm 0 0; }
  .meta{ display:grid; margin-top:3mm; border-top:1px solid var(--line); border-bottom:1px solid var(--line); }
  .meta > div{ padding:9px 0; }
  .meta > div + div{ padding-left:14px; border-left:1px solid var(--line); }
  .label{ display:block; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin-bottom:2px; }
  .val{ color:var(--ink); font-weight:500; }
  .addr{ display:block; font-size:8.5pt; color:var(--muted); margin-top:2px; line-height:1.45; }
  .greet{ margin-top:5mm; color:var(--ink); }
  .para{ margin-top:2.5mm; }

  .clause{ display:flex; align-items:baseline; margin-top:5.5mm; color:var(--ink); font-weight:600; font-size:10.5pt; letter-spacing:-.005em; }
  .clause .num{ width:8mm; flex:none; color:var(--accent); font-weight:600; }
  .content > .clause:first-child{ margin-top:0; }
  .sub{ display:grid; grid-template-columns:8mm 1fr; }
  .sub .num{ color:var(--muted); font-size:8.5pt; padding-top:.6pt; font-feature-settings:"tnum"; }
  .bullet{ display:grid; grid-template-columns:8mm 5mm 1fr; margin-top:1.2mm; }
  .dot{ width:4.5px; height:4.5px; border-radius:50%; background:var(--accent); margin-top:6.2px; }
  .raw{ padding-left:8mm; }

  table{ width:100%; border-collapse:collapse; }
  .summary td{ padding:4.5px 0; border-bottom:1px solid var(--line); vertical-align:top; }
  .summary tr:first-child td{ border-top:1px solid var(--line); }
  .summary td:first-child{ width:34%; color:var(--muted); }
  .summary td:last-child{ color:var(--ink); }
  .pay th{ text-align:left; font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); padding:0 0 5px; border-bottom:1px solid var(--line); }
  .pay td{ padding:5px 0; border-bottom:1px solid var(--line); color:var(--ink); font-feature-settings:"tnum"; }
  .pay td small{ color:var(--muted); font-size:8pt; margin-left:6px; }
  .pay .r{ text-align:right; }
  .pay tr.total td{ border-bottom:none; padding-top:8px; font-weight:600; font-size:11pt; letter-spacing:-.01em; }

  .closing{ margin-top:6mm; }
  .closing p{ margin:0 0 2.5mm; }
  .accept-h{ margin-top:7mm; padding-top:4mm; border-top:1px solid var(--line); font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--accent); }
  .declare{ margin-top:2mm !important; color:var(--ink); }
  .sign{ display:grid; grid-template-columns:1fr 1fr; gap:14mm; margin-top:7mm; }
  .who{ font-size:7.5pt; font-weight:500; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); }
  .sigbox{ position:relative; height:24mm; border-bottom:1px solid var(--ink); margin-bottom:6px; }
  .sigimg{ position:absolute; bottom:-3mm; height:26mm; left:-2mm; width:auto; }
  .signame{ color:var(--ink); font-weight:500; }
  .sigmeta{ font-size:8.5pt; color:var(--muted); }
${d.style ?? ''}</style>
</head>
<body>
<div id="flow">
${d.flow}
</div>

<template id="page-template">
  <div class="page">
    <header class="letterhead">
      <div class="brand"><svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 46" fill="#111111">${LOGO_POLYGONS}</svg><div class="wordmark">Muvance Digital</div></div>
      <div class="from"><strong>Muvance Digital</strong><br>House 22, Road 2A, Nikunja 2<br>Khilkhet, Dhaka<br>muvance.com<br><span style="color:var(--accent)">Private &amp; Confidential</span></div>
    </header>
    <header class="running">
      <div class="brand"><svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 46" fill="#111111">${LOGO_POLYGONS}</svg><div class="wordmark">Muvance Digital</div></div>
      <div>${esc(d.running)}</div>
    </header>
    <div class="content"></div>
    <footer class="foot">
      <span>Ref. ${esc(d.referenceNo)} · Private &amp; Confidential</span>
      <span class="right"><span class="initials">${d.initials.map((who) => `${esc(who)} initials <i></i>`).join(' ')}</span><span class="pno"></span></span>
    </footer>
  </div>
</template>

<script>
  // Lays the blocks out on A4 pages. print.ts and the preview wait for this before printing.
  window.documentReady = (async function () {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map(function (img) {
      return img.complete ? null : img.decode().catch(function () {});
    }));
    var flow = document.getElementById('flow');
    var template = document.getElementById('page-template');
    var blocks = Array.from(flow.children);
    var pages = [];
    function newPage() {
      var page = template.content.firstElementChild.cloneNode(true);
      page.querySelector(pages.length ? '.letterhead' : '.running').remove();
      document.body.insertBefore(page, flow);
      pages.push(page);
      return page.querySelector('.content');
    }
    var box = newPage();
    blocks.forEach(function (blk) {
      box.appendChild(blk);
      if (box.scrollHeight <= box.clientHeight || box.children.length === 1) return;
      // Doesn't fit: start a new page, taking along headings that would be left at the bottom.
      var moving = [blk];
      var prev = blk.previousElementSibling;
      while (prev && prev.classList.contains('keep') && box.children.length > moving.length + 1) {
        moving.unshift(prev);
        prev = prev.previousElementSibling;
      }
      box = newPage();
      moving.forEach(function (m) { box.appendChild(m); });
    });
    flow.remove();
    pages.forEach(function (page, i) {
      page.querySelector('.pno').textContent = 'Page ' + (i + 1) + ' of ' + pages.length;
    });
    var last = pages[pages.length - 1];
    last.classList.add('last');
    // The last page is the one signed in full.
    last.querySelector('.initials').remove();
  })();
</script>
</body>
</html>`;
}
