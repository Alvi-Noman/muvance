import { Shell } from '@/components/shell';
import { membershipsOf, requireCtx } from '@/lib/session';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCtx();
  const workspaces = await membershipsOf(ctx.userId);
  return (
    <Shell
      user={{ name: ctx.userName, email: ctx.email }}
      workspace={{ id: ctx.workspaceId, name: ctx.workspaceName, role: ctx.role }}
      workspaces={workspaces}
    >
      {children}
    </Shell>
  );
}
