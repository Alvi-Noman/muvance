import { PageHeader } from '@/components/shell';
import { InviteForm, InviteRow, MemberRow, WorkspaceForm } from '@/components/settings';
import { Card } from '@/components/ui';
import { usageSummary } from '@/lib/data/usage';
import { listInvites, listMembers } from '@/lib/data/workspace';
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
  const [members, invites, usage] = await Promise.all([
    listMembers(ctx),
    owner ? listInvites(ctx) : [],
    usageSummary(ctx),
  ]);
  const total = usage.byKind.reduce((s, k) => s + k.cost, 0);
  const appUrl = process.env.APP_URL ?? 'http://localhost:3100';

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
          <h2 className="font-semibold">Members</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Owners manage members and settings. Strategists can do everything else.
          </p>
          <div className="mt-3 divide-y divide-slate-100">
            {members.map((m) => (
              <MemberRow key={m.id} member={m} canManage={owner} isMe={m.userId === ctx.userId} />
            ))}
          </div>
          {owner ? (
            <div className="mt-6">
              <h3 className="text-sm font-semibold">Invite someone</h3>
              <div className="mt-2">
                <InviteForm />
              </div>
              {invites.length ? (
                <div className="mt-4 divide-y divide-slate-100">
                  {invites.map((i) => (
                    <InviteRow
                      key={i.id}
                      invite={{
                        id: i.id,
                        email: i.email,
                        role: i.role,
                        link: `${appUrl}/invite/${i.token}`,
                      }}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
