import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="text-sm text-slate-600">
        This page doesn’t exist, or it belongs to another workspace.
      </p>
      <Link href="/" className="text-sm font-medium text-brand-600">
        Back to Today
      </Link>
    </main>
  );
}
