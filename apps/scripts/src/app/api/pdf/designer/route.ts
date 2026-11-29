import { and, eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '@/db';
import { errorResponse } from '@/lib/api';
import { ownProduct } from '@/lib/data/core';
import { renderPdf, pdfResponse } from '@/lib/pdf/render';
import { designerBriefHtml } from '@/lib/pdf/templates';
import { ctxOrThrow } from '@/lib/session';

export const dynamic = 'force-dynamic';

// GET /api/pdf/designer?productId=…&ids=a,b  (or &day=YYYY-MM-DD for that day's angles)
export async function GET(req: Request) {
  try {
    const ctx = await ctxOrThrow();
    const url = new URL(req.url);
    const productId = url.searchParams.get('productId') ?? '';
    const { product, client } = await ownProduct(ctx, productId);
    const ids = (url.searchParams.get('ids') ?? '').split(',').filter(Boolean);
    const db = await getDb();
    const angles = await db
      .select()
      .from(schema.angle)
      .where(
        and(
          eq(schema.angle.productId, product.id),
          eq(schema.angle.workspaceId, ctx.workspaceId),
          ids.length ? inArray(schema.angle.id, ids) : undefined,
        ),
      );
    if (!angles.length) return Response.json({ error: 'No angles' }, { status: 404 });
    const ordered = ids.length
      ? ids.map((id) => angles.find((a) => a.id === id)!).filter(Boolean)
      : angles;
    const pdf = await renderPdf(
      designerBriefHtml({ clientName: client.name, productName: product.name, angles: ordered }),
    );
    return pdfResponse(pdf, `designer-brief-${product.name}.pdf`);
  } catch (err) {
    return errorResponse(err);
  }
}
