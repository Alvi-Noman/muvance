import { CalendarCheck, Clapperboard, Sparkles, Trophy, LineChart } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/shell';
import { DemoButton } from '@/components/demo-button';
import { prettyDay } from '@/lib/dates';
import { todayChecklist, type TodayProduct } from '@/lib/data/today';
import { requireCtx } from '@/lib/session';

export const metadata = { title: 'Today' };

function Task({
  href,
  icon,
  title,
  detail,
  done,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  detail?: string;
  done?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${done ? 'border-emerald-100 bg-emerald-50/60 text-emerald-800' : 'border-slate-200 bg-white hover:border-brand-500 hover:bg-brand-50/40'}`}
    >
      <span className={done ? 'text-emerald-600' : 'text-brand-600'}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {detail ? <span className="block text-xs text-slate-500">{detail}</span> : null}
      </span>
    </Link>
  );
}

function tasksFor(p: TodayProduct, isGenerationDay: boolean) {
  const base = `/products/${p.productId}`;
  const tasks: React.ReactNode[] = [];
  if (p.businessType === 'lifestyle') return tasks;
  if (isGenerationDay) {
    tasks.push(
      <Task
        key="gen"
        href={`${base}?tab=angles${p.anglesToday < 2 ? '&generate=1' : ''}`}
        icon={<Sparkles className="h-4 w-4" />}
        title={`Generate today’s 2 angles · ${Math.min(p.anglesToday, 2)}/2`}
        detail={p.anglesToday >= 2 ? 'Done for today' : 'New angles, never used before'}
        done={p.anglesToday >= 2}
      />,
    );
  }
  if (p.pickWinnerDay) {
    tasks.push(
      <Task
        key="pick"
        href={`${base}?tab=angles&view=list&day=${p.pickWinnerDay}`}
        icon={<Trophy className="h-4 w-4" />}
        title="Pick the daily winner"
        detail={`${p.pickWinnerCount} angles tested ${prettyDay(p.pickWinnerDay)}`}
      />,
    );
  }
  if (p.needsVideoTest) {
    tasks.push(
      <Task
        key="vt"
        href={`${base}?tab=tests&new=1`}
        icon={<Clapperboard className="h-4 w-4" />}
        title="Build this week’s video test"
        detail={`${p.weekWinners} daily winners this week`}
      />,
    );
  }
  for (const r of p.resultsDue) {
    tasks.push(
      <Task
        key={r.videoTestId}
        href={`${base}?tab=tests&test=${r.videoTestId}`}
        icon={<LineChart className="h-4 w-4" />}
        title="Enter video test results"
        detail={`Running for ${r.days} days, no winning hook yet`}
      />,
    );
  }
  return tasks;
}

export default async function TodayPage() {
  const ctx = await requireCtx();
  const t = await todayChecklist(ctx);
  const groups = new Map<
    string,
    { clientId: string; clientName: string; products: TodayProduct[] }
  >();
  for (const p of t.products) {
    const g = groups.get(p.clientId) ?? {
      clientId: p.clientId,
      clientName: p.clientName,
      products: [],
    };
    g.products.push(p);
    groups.set(p.clientId, g);
  }
  const openCount = t.products.reduce(
    (n, p) =>
      n +
      tasksFor(p, t.isGenerationDay).filter(
        (x) => !(x as React.ReactElement<{ done?: boolean }>).props.done,
      ).length,
    0,
  );

  return (
    <>
      <PageHeader
        title="Today"
        subtitle={
          <>
            {prettyDay(t.today)} ·{' '}
            {t.isGenerationDay
              ? 'Daily graphic test day: 2 new angles per product.'
              : t.isVideoTestDay
                ? 'End of the week: pick winners and build the video tests.'
                : ''}
          </>
        }
      />
      {!t.products.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8">
          <h2 className="text-lg font-semibold">Welcome to Script Studio</h2>
          <ol className="mt-3 max-w-2xl list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
            <li>Add a client and a problem-solving product, and fill in its brief.</li>
            <li>
              Every day (Sat–Wed) generate 2 new angles. The designer turns them into graphics.
            </li>
            <li>Mark one daily winner per day from the ad results.</li>
            <li>
              On Thursday, build the video test: 5–6 winning hooks on the same base and outro.
            </li>
            <li>
              Mark the winning hook, then turn that talking head script into other video formats.
            </li>
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/clients?new=1"
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white"
            >
              Add your first client
            </Link>
            {ctx.role === 'owner' ? <DemoButton /> : null}
          </div>
        </div>
      ) : (
        <>
          {openCount === 0 ? (
            <div className="mb-5 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CalendarCheck className="h-4 w-4" /> All caught up for today.
            </div>
          ) : null}
          <div className="space-y-6">
            {[...groups.values()].map((g) => (
              <section key={g.clientId}>
                <h2 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  <Link href={`/clients/${g.clientId}`} className="hover:text-slate-800">
                    {g.clientName}
                  </Link>
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {g.products.map((p) => {
                    const tasks = tasksFor(p, t.isGenerationDay);
                    return (
                      <div
                        key={p.productId}
                        className="rounded-xl border border-slate-200 bg-white p-4"
                      >
                        <Link
                          href={`/products/${p.productId}`}
                          className="text-sm font-semibold hover:text-brand-700"
                        >
                          {p.productName}
                        </Link>
                        <div className="mt-3 space-y-2">
                          {p.businessType === 'lifestyle' ? (
                            <p className="text-xs text-slate-500">
                              Lifestyle product: test visuals, not hooks.
                            </p>
                          ) : tasks.length ? (
                            tasks
                          ) : (
                            <p className="text-xs text-slate-500">
                              Nothing to do for this product today.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
