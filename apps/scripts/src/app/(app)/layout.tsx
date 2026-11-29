import { Shell } from '@/components/shell';
import { accountsUrl } from '@/lib/muvance-account';
import { requireCtx } from '@/lib/session';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCtx();
  return (
    <Shell
      user={{ name: ctx.userName, email: ctx.email }}
      role={ctx.role}
      accountsUrl={`${accountsUrl()}/`}
    >
      {children}
    </Shell>
  );
}
