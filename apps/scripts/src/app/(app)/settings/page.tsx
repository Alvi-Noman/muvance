import { PageHeader } from '@/components/shell';
import { WorkspaceForm } from '@/components/settings';
import { Badge, Card } from '@/components/ui';
import { usageSummary } from '@/lib/data/usage';
import { listMembers } from '@/lib/data/workspace';
import { MODEL, MODEL_FAST } from '@/lib/ai/client';
import { requireCtx } from '@/lib/session';

export const metadata = { title: 'Settings' };

const KIND_LABEL: Record<string, string> = {
  angles: 'Angles',
  dedupe: 'Duplicate checks',
  base: 'Bases',
  base_row: 'Base rows',
  intros: 'Intros',
  variation: 'Format variations',
};

export default async function SettingsPage() {
  const ctx = await requireCtx();
  const owner = ctx.role === 'owner';
  const [members, usage] = await Promise.all([listMembers(ctx), usageSummary(ctx)]);
  const total = usage.byKind.reduce((s, k) => s + k.cost, 0);

  return (
    <>
      <PageHeader title="Settings" subtitle={ctx.workspaceName} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold">Workspace</h2>
          <div className="mt-4">
            <WorkspaceForm
              name={ctx.workspaceName}
              weekStartDay={ctx.weekStartDay}
              disabled={!owner}
            />
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold">AI usage · last 30 days</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Models: {MODEL()} (writing) and {MODEL_FAST()} (duplicate checks). Billed to the Claude
            API key on the server.
          </p>
          <div className="mt-3 text-3xl font-semibold">${total.toFixed(2)}</div>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {usage.byKind.map((k) => (
                <tr key={k.kind} className="border-t border-slate-100">
                  <td className="py-1.5">{KIND_LABEL[k.kind] ?? k.kind}</td>
                  <td className="py-1.5 text-right text-slate-500">{k.runs} runs</td>
                  <td className="py-1.5 text-right text-slate-500">
                    {k.tokens.toLocaleString()} tokens
                  </td>
                  <td className="py-1.5 text-right font-medium">${k.cost.toFixed(2)}</td>
                </tr>
              ))}
              {!usage.byKind.length ? (
                <tr>
                  <td className="py-2 text-slate-500">Nothing generated yet.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
          {usage.byClient.length ? (
            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-500 uppercase">By client</div>
              {usage.byClient.map((c) => (
                <div key={c.client} className="flex justify-between py-1 text-sm">
                  <span>{c.client}</span>
                  <span>${c.cost.toFixed(2)}</span>
                </div>
              ))}
            </div>
          ) : null}
          {usage.errors ? (
            <p className="mt-3 text-xs text-amber-700">
              {usage.errors} generations failed in this period.
            </p>
          ) : null}
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold">People</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Everyone with a Muvance account can use Script Studio. Add people on the Admin CRM’s
            People page. Muvance owners and admins can change these settings.
          </p>
          <div className="mt-3 divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="text-sm font-medium">
                    {m.name}{' '}
                    {m.userId === ctx.userId ? (
                      <span className="text-xs text-slate-400">(you)</span>
                    ) : null}
                  </div>
                  <div className="text-xs text-slate-500">{m.email}</div>
                </div>
                <Badge>{m.role === 'owner' ? 'Owner' : 'Strategist'}</Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
