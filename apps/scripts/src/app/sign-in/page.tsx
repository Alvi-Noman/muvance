import { redirect } from 'next/navigation';
import { AuthForm, AuthShell } from '@/components/auth-form';
import { getUser } from '@/lib/session';

export const metadata = { title: 'Sign in' };

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const sp = await searchParams;
  if (await getUser()) redirect(sp.next?.startsWith('/') ? sp.next : '/');
  return (
    <AuthShell title="Sign in" subtitle="Welcome back.">
      <AuthForm mode="sign-in" next={sp.next} email={sp.email} />
    </AuthShell>
  );
}
