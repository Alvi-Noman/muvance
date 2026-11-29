import { NextResponse, type NextRequest } from 'next/server';

// Not signed in to Muvance at all: straight to the Muvance sign-in, coming back to this exact page.
// (A cookie that has expired is caught by the pages themselves.)
export function proxy(request: NextRequest) {
  if (request.cookies.get('muvance_account')?.value) return NextResponse.next();
  const app = (process.env.APP_URL ?? 'http://localhost:3100').replace(/\/$/, '');
  const accounts = (process.env.ACCOUNTS_URL ?? 'http://localhost:5178').replace(/\/$/, '');
  const url = new URL(`${accounts}/`);
  url.searchParams.set('continue', `${app}${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(url);
}

export const config = {
  // Pages only: not the API (it answers 401 itself), Next's files or the public folder.
  matcher: ['/((?!api/|_next/|fonts/|icon\\.svg|favicon\\.ico).*)'],
};
