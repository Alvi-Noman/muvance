import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-form';
import { OnboardingForm } from '@/components/onboarding';
import { invitesForEmail } from '@/lib/data/workspace';
import { getCtx, getUser } from '@/lib/session';

export const metadata = { title: 'Get started' };

export default async function Onboarding({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const user = await getUser();
  if (!user) redirect('/sign-in');
  const sp = await searchParams;
  if (!sp.new && (await getCtx())) redirect('/');
  const invites = await invitesForEmail(user.email);
  return (
    <AuthShell
      title={invites.length ? 'Join your team' : 'Create your workspace'}
      subtitle={
        invites.length
          ? 'You’ve been invited. Join, or start your own workspace.'
          : 'A workspace holds your clients, products and team. E.g. “Muvance”.'
      }
    >
      <OnboardingForm invites={invites} />
    </AuthShell>
  );
}
