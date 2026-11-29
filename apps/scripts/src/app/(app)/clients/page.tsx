import { Users } from 'lucide-react';
import Link from 'next/link';
import { NewClientButton, ClientSearch } from '@/components/clients';
import { PageHeader } from '@/components/shell';
import { EmptyState } from '@/components/ui';
import { listClients } from '@/lib/data/catalog';
import { requireCtx } from '@/lib/session';
import { timeAgo } from '@/lib/utils';

export const metadata = { title: 'Clients' };

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; new?: string }>;
}) {
  const ctx = await requireCtx();
  const sp = await searchParams;
  const clients = await listClients(ctx, sp.q);
  return (
    <>
      <PageHeader title="Clients" actions={<NewClientButton autoOpen={sp.new === '1'} />} />
      <div className="mb-4 max-w-sm">
        <ClientSearch initial={sp.q ?? ''} />
      </div>
      {!clients.length ? (
        <EmptyState
          icon={<Users className="h-8 w-8" />}
          title={sp.q ? 'No clients match' : 'No clients yet'}
        >
          {sp.q
            ? 'Try another name.'
            : 'Add a client, then their products. Each product gets a brief that feeds every angle and script.'}
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clients.map((c) => (
            <Link
              key={c.id}
              href={`/clients/${c.id}`}
              className="rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-500"
            >
              <div className="font-semibold">{c.name}</div>
              <div className="mt-1 line-clamp-2 min-h-8 text-xs text-slate-500">
                {c.notes || 'No notes yet'}
              </div>
              <div className="mt-3 flex justify-between text-xs text-slate-500">
                <span>
                  {c.productCount} product{c.productCount === 1 ? '' : 's'}
                </span>
                <span>Active {timeAgo(c.lastActivity)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
