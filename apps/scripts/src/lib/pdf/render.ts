import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';

// HTML rendered by headless Chromium. Chromium shapes Bengali conjuncts correctly (ক্ষ, ন্ত্র, স্ট্র, জ্ঞ),
// which PDF libraries like pdfkit or react-pdf don't.

const FONT_DIR = path.join(process.cwd(), 'public', 'fonts');

function fontFace(family: string, file: string, weight: string, range?: string) {
  const data = fs.readFileSync(path.join(FONT_DIR, file)).toString('base64');
  return `@font-face{font-family:'${family}';src:url(data:font/woff2;base64,${data}) format('woff2');font-weight:${weight};font-display:block;${range ? `unicode-range:${range};` : ''}}`;
}

let fontsCss: string | undefined;
function fonts() {
  fontsCss ??= [
    fontFace('Inter', 'inter-latin-wght-normal.woff2', '100 900'),
    ...(['400', '500', '600', '700'] as const).map((w) =>
      fontFace(
        'Noto Sans Bengali',
        `noto-sans-bengali-bengali-${w}-normal.woff2`,
        w,
        'U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0,U+1CD2,U+1CD5-1CD6,U+1CD8,U+1CE1,U+1CEA,U+1CED,U+1CF2,U+1CF5-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1',
      ),
    ),
  ].join('\n');
  return fontsCss;
}

function findChrome(): string | undefined {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return candidates.find((p) => fs.existsSync(p));
}

const holder = globalThis as unknown as { __pdfBrowser?: Promise<Browser> };
function browser() {
  if (!holder.__pdfBrowser) {
    const executablePath = findChrome();
    if (!executablePath) throw new Error('No Chromium found for PDFs. Set CHROMIUM_PATH.');
    holder.__pdfBrowser = chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
    });
    holder.__pdfBrowser
      .then((b) => b.on('disconnected', () => (holder.__pdfBrowser = undefined)))
      .catch(() => (holder.__pdfBrowser = undefined));
  }
  return holder.__pdfBrowser;
}

export const BASE_CSS = `
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:'Inter','Noto Sans Bengali',sans-serif;color:#111827;font-size:11pt;line-height:1.5}
.bn{font-family:'Noto Sans Bengali','Inter',sans-serif;line-height:1.7}
h1{font-size:22pt;margin:0 0 4pt}
h2{font-size:15pt;margin:18pt 0 6pt}
h3{font-size:12pt;margin:12pt 0 4pt}
.muted{color:#6b7280}
.small{font-size:9pt}
.page{page-break-after:always;break-after:page}
.page:last-child{page-break-after:auto;break-after:auto}
.chip{display:inline-block;border:1px solid #d1d5db;border-radius:99px;padding:1pt 7pt;font-size:8.5pt;margin-right:4pt;color:#374151}
.brand{color:#121212;font-weight:700;letter-spacing:.08em}
table{width:100%;border-collapse:collapse;margin-top:6pt}
th,td{border:1px solid #e5e7eb;padding:5pt 6pt;vertical-align:top;text-align:left}
th{background:#f3f4f6;font-size:8.5pt;text-transform:uppercase;letter-spacing:.04em;color:#4b5563}
td{font-size:10pt}
.big{font-size:20pt;line-height:1.75;font-weight:500}
.box{border:1px solid #e5e7eb;border-radius:8pt;padding:10pt 12pt;margin:8pt 0}
.label{font-size:8.5pt;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;margin-bottom:2pt}
`;

export function esc(s: string | number | null | undefined) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}

export function htmlDoc(title: string, body: string) {
  return `<!doctype html><html lang="bn"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${fonts()}${BASE_CSS}</style></head><body>${body}</body></html>`;
}

export async function renderPdf(html: string): Promise<Uint8Array> {
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="font-size:7pt;color:#9ca3af;width:100%;text-align:center;font-family:sans-serif">Muvance Script Studio · <span class="pageNumber"></span>/<span class="totalPages"></span></div>',
    });
    return new Uint8Array(pdf);
  } finally {
    await page.close();
  }
}

export function pdfResponse(pdf: Uint8Array, filename: string) {
  const safe = filename.replace(/[^\w.-]+/g, '_');
  return new Response(pdf as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${safe}"`,
      'Cache-Control': 'no-store',
    },
  });
}
