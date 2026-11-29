import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AnglesTab } from '@/components/product/angles-tab';
import { BasesTab } from '@/components/product/bases-tab';
import { BriefTab } from '@/components/product/brief-tab';
import { ScriptsTab } from '@/components/product/scripts-tab';
import { VideoTestsTab } from '@/components/product/video-tests-tab';
import { PageHeader } from '@/components/shell';
import { Badge } from '@/components/ui';
import { briefCompleteness, briefInputsOf } from '@/lib/brief';
import { listAngles } from '@/lib/data/angles';
import { NotFoundError, ownProduct } from '@/lib/data/core';
import {
  listBases,
  listVariations,
  listVideoTests,
  listWinningScripts,
} from '@/lib/data/production';
import { todayDhaka, weekStartOf } from '@/lib/dates';
import { requireCtx } from '@/lib/session';
import { cn, formatTk } from '@/lib/utils';

const TABS = [
  { id: 'brief', label: 'Brief' },
  { id: 'angles', label: 'Angles' },
  { id: 'bases', label: 'Bases' },
  { id: 'tests', label: 'Video Tests' },
  { id: 'scripts', label: 'Scripts' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireCtx();
  const row = await ownProduct(ctx, (await params).id).catch(() => null);
  return { title: row?.product.name ?? 'Product' };
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await requireCtx();
  const { id } = await params;
  const sp = await searchParams;
  const row = await ownProduct(ctx, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const { product, client } = row;
  const completeness = briefCompleteness(product);
  const tab: Tab = (
    TABS.some((t) => t.id === sp.tab) ? sp.tab : completeness.requiredDone ? 'angles' : 'brief'
  ) as Tab;

  let body: React.ReactNode = null;
  if (tab === 'brief') body = <BriefTab product={product} />;
  if (tab === 'angles') {
    const angles = await listAngles(ctx, id);
    body = (
      <AnglesTab
        product={{
          id,
          name: product.name,
          cpaCapTk: product.cpaCapTk,
          businessType: product.businessType,
        }}
        initialAngles={angles}
        briefReady={completeness.requiredDone}
      />
    );
  }
  if (tab === 'bases') {
    const bases = await listBases(ctx, id);
    body = (
      <BasesTab
        product={{ id, name: product.name }}
        bases={bases}
        briefReady={completeness.requiredDone}
      />
    );
  }
  if (tab === 'tests') {
    const [tests, angles, bases] = await Promise.all([
      listVideoTests(ctx, id),
      listAngles(ctx, id),
      listBases(ctx, id),
    ]);
    body = (
      <VideoTestsTab
        product={{ id, name: product.name, cpaCapTk: product.cpaCapTk }}
        tests={tests}
        winners={angles.filter((a) => a.status === 'daily_winner')}
        bases={bases}
        thisWeek={weekStartOf(todayDhaka(), ctx.weekStartDay)}
        openNew={sp.new === '1'}
        openTest={sp.test}
      />
    );
  }
  if (tab === 'scripts') {
    const scripts = await listWinningScripts(ctx, id);
    const selected = scripts.find((s) => s.id === sp.script) ?? scripts[0];
    const variations = selected ? await listVariations(ctx, selected.id) : [];
    body = (
      <ScriptsTab
        key={selected?.id ?? 'none'}
        product={{ id, name: product.name, competitionLevel: product.competitionLevel }}
        brief={briefInputsOf(product)}
        scripts={scripts}
        selectedScriptId={selected?.id}
        variations={variations}
      />
    );
  }

  return (
    <>
      <PageHeader
        crumbs={[
          { href: '/clients', label: 'Clients' },
          { href: `/clients/${client.id}`, label: client.name },
        ]}
        title={product.name}
        subtitle={
          <span className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge tone={product.businessType === 'problem_solving' ? 'blue' : 'violet'}>
              {product.businessType === 'problem_solving' ? 'Problem solving' : 'Lifestyle'}
            </Badge>
            <Badge>
              {product.competitionLevel === 'has_competition'
                ? 'Has competition'
                : 'No competition'}
            </Badge>
            <Badge tone={product.cpaCapTk ? 'slate' : 'amber'}>
              CPA cap {product.cpaCapTk ? formatTk(product.cpaCapTk) : 'not set'}
            </Badge>
            <Badge tone={completeness.requiredDone ? 'green' : 'amber'}>
              Brief {completeness.percent}%
            </Badge>
          </span>
        }
      />
      <nav className="-mx-4 mb-6 overflow-x-auto border-b border-slate-200 px-4">
        <div className="flex min-w-max gap-1">
          {TABS.map((t) => (
            <Link
              key={t.id}
              href={`/products/${id}?tab=${t.id}`}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
                tab === t.id
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800',
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
      </nav>
      {body}
    </>
  );
}
