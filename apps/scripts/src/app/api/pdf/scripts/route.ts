import { errorResponse } from '@/lib/api';
import { ownProduct, ownWinningScript } from '@/lib/data/core';
import { listVariations } from '@/lib/data/production';
import { renderPdf, pdfResponse } from '@/lib/pdf/render';
import { variationsHtml } from '@/lib/pdf/templates';
import { ctxOrThrow } from '@/lib/session';

export const dynamic = 'force-dynamic';

// GET /api/pdf/scripts?scriptId=…[&ids=v1,v2]  Without ids: the latest version of every format.
export async function GET(req: Request) {
  try {
    const ctx = await ctxOrThrow();
    const url = new URL(req.url);
    const ws = await ownWinningScript(ctx, url.searchParams.get('scriptId') ?? '');
    const { product, client } = await ownProduct(ctx, ws.productId);
    const ids = (url.searchParams.get('ids') ?? '').split(',').filter(Boolean);
    const all = await listVariations(ctx, ws.id);
    const picked = ids.length
      ? all.filter((v) => ids.includes(v.id))
      : all.filter((v, i) => all.findIndex((x) => x.formatId === v.formatId) === i);
    if (!picked.length) return Response.json({ error: 'No variations yet' }, { status: 404 });
    const pdf = await renderPdf(
      variationsHtml({
        clientName: client.name,
        productName: product.name,
        scriptTitle: ws.title,
        variations: picked,
      }),
    );
    return pdfResponse(pdf, `scripts-${product.name}.pdf`);
  } catch (err) {
    return errorResponse(err);
  }
}
