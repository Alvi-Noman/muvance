import { StrictMode, useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { NotFound, Shell } from '@/components/Shell';
import { ApiClientError } from '@/lib/api-client';
import { accountsUrl, queryClient, useIsManager, useMe } from '@/lib/queries';
import { useIsDark } from '@/lib/theme';
import { CoursePage } from '@/pages/CoursePage';
import { LessonPage } from '@/pages/LessonPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { Button, LogoMark, Spinner } from '@/ui';
import '@/styles/globals.css';

/** Muvance accounts only: anyone signed out goes to sign in, and comes back to this page. */
function SignedIn() {
  const me = useMe();
  const signedOut = me.error instanceof ApiClientError && me.error.status === 401;
  const away = signedOut || me.data?.mustChangePassword;
  useEffect(() => {
    if (away) window.location.replace(accountsUrl());
  }, [away]);
  if (me.data && !away) return <Shell />;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
      <LogoMark className="w-14" />
      {me.isError && !signedOut ? (
        <>
          <p className="max-w-xs text-sm leading-6 text-muted">
            Academy didn’t load. Check your internet connection, then try again.
          </p>
          <Button onClick={() => void me.refetch()}>Try again</Button>
        </>
      ) : (
        <Spinner className="size-5 text-muted" />
      )}
    </div>
  );
}

/** Something broke, or a new version replaced the files this page was loading. */
function Crashed() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 p-6 text-center">
      <LogoMark className="w-14" />
      <p className="max-w-xs text-sm leading-6 text-muted">
        Something went wrong on this page. Reloading usually fixes it, and your progress is saved.
      </p>
      <Button onClick={() => window.location.reload()}>Reload</Button>
    </div>
  );
}

function ManagersOnly() {
  return useIsManager() ? <Outlet /> : <Navigate to="/" replace />;
}

const router = createBrowserRouter([
  {
    element: <SignedIn />,
    errorElement: <Crashed />,
    hydrateFallbackElement: (
      <div className="flex min-h-dvh items-center justify-center">
        <LogoMark className="w-14" />
      </div>
    ),
    children: [
      { index: true, element: <LibraryPage /> },
      { path: 'c/:id', element: <CoursePage /> },
      { path: 'c/:id/l/:lessonId', element: <LessonPage /> },
      {
        element: <ManagersOnly />,
        children: [
          {
            // Only managers need these, so only they download them.
            path: 'studio',
            lazy: async () => ({ Component: (await import('@/pages/StudioPage')).StudioPage }),
          },
          {
            path: 'studio/:id',
            lazy: async () => ({
              Component: (await import('@/pages/StudioCoursePage')).StudioCoursePage,
            }),
          },
          {
            path: 'team',
            lazy: async () => ({ Component: (await import('@/pages/TeamPage')).TeamPage }),
          },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

function App() {
  const dark = useIsDark();
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster theme={dark ? 'dark' : 'light'} position="bottom-center" />
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
