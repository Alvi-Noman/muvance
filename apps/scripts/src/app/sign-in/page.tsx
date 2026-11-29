import { redirect } from 'next/navigation';
import { signInUrl } from '@/lib/muvance-account';

// Sign-in happens on the Muvance account page (one sign-in for every Muvance app).
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const app = (process.env.APP_URL ?? 'http://localhost:3100').replace(/\/$/, '');
  redirect(
    signInUrl(next?.startsWith('/') && !next.startsWith('//') ? `${app}${next}` : undefined),
  );
}
