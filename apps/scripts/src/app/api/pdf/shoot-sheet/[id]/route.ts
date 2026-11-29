import { errorResponse } from '@/lib/api';
import { ownBase, ownProduct, ownVideoTest } from '@/lib/data/core';
import { testItems } from '@/lib/data/production';
import { renderPdf, pdfResponse } from '@/lib/pdf/render';
import { shootSheetHtml } from '@/lib/pdf/templates';
import { ctxOrThrow } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await ctxOrThrow();
    const test = await ownVideoTest(ctx, (await params).id);
    const { product, client } = await ownProduct(ctx, test.productId);
    const base = await ownBase(ctx, test.baseId);
    const items = await testItems(ctx, test.id);
    const pdf = await renderPdf(
      shootSheetHtml({
        clientName: client.name,
        productName: product.name,
        weekStart: test.weekStart,
        base,
        items,
      }),
    );
    return pdfResponse(pdf, `shoot-sheet-${product.name}-${test.weekStart}.pdf`);
  } catch (err) {
    return errorResponse(err);
  }
}
