import { redirect } from 'next/navigation';
import { AuthForm, AuthShell } from '@/components/auth-form';
import { getUser } from '@/lib/session';

export const metadata = { title: 'Create account' };

export default async function SignUp({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const sp = await searchParams;
  if (await getUser()) redirect(sp.next?.startsWith('/') ? sp.next : '/');
  return (
    <AuthShell
      title="Create your account"
      subtitle="Then create a workspace, or accept your invite."
    >
      <AuthForm mode="sign-up" next={sp.next} email={sp.email} />
    </AuthShell>
  );
}
