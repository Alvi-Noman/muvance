import { Package } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ClientNotes, NewProductButton } from '@/components/clients';
import { PageHeader } from '@/components/shell';
import { Badge, Card, EmptyState } from '@/components/ui';
import { briefCompleteness } from '@/lib/brief';
import { getClientWithProducts } from '@/lib/data/catalog';
import { NotFoundError } from '@/lib/data/core';
import { requireCtx } from '@/lib/session';
import { timeAgo } from '@/lib/utils';

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx();
  const { id } = await params;
  const data = await getClientWithProducts(ctx, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const { client, products } = data;
  return (
    <>
      <PageHeader
        title={client.name}
        crumbs={[{ href: '/clients', label: 'Clients' }]}
        actions={<NewProductButton clientId={client.id} />}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          <h2 className="mb-3 text-sm font-semibold text-slate-700">Products</h2>
          {!products.length ? (
            <EmptyState icon={<Package className="h-8 w-8" />} title="No products yet">
              Add the product you’re running ads for. You’ll fill in a brief (price, problems,
              proof) that every angle and script is built from.
            </EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {products.map((p) => {
                const c = briefCompleteness(p);
                return (
                  <Link
                    key={p.id}
                    href={`/products/${p.id}`}
                    className="rounded-xl border border-slate-200 bg-white p-4 hover:border-brand-500"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold">{p.name}</span>
                      <Badge tone={p.businessType === 'problem_solving' ? 'blue' : 'violet'}>
                        {p.businessType === 'problem_solving' ? 'Problem solving' : 'Lifestyle'}
                      </Badge>
                    </div>
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full ${c.requiredDone ? 'bg-emerald-500' : 'bg-amber-400'}`}
                        style={{ width: `${c.percent}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-xs text-slate-500">
                      <span>Brief {c.percent}%</span>
                      <span>Updated {timeAgo(p.updatedAt)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        <Card className="h-fit p-4">
          <ClientNotes id={client.id} name={client.name} notes={client.notes} />
        </Card>
      </div>
    </>
  );
}
