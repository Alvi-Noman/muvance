import { CloudOff, ShieldAlert, WifiOff } from 'lucide-react';
import { hostOf } from '../../shared/url';

function explain(code: number) {
  if (code === -106)
    return {
      Icon: WifiOff,
      title: 'You’re offline',
      body: 'Check your network connection, then try again.',
    };
  if (code <= -200 && code > -300) {
    return {
      Icon: ShieldAlert,
      title: 'Your connection isn’t private',
      body: 'The site’s security certificate could not be trusted, so Muvance Browser stopped the page from loading to protect your data.',
    };
  }
  if (code === -105 || code === -137) {
    return {
      Icon: CloudOff,
      title: 'This site can’t be reached',
      body: 'The server’s address could not be found. Check the spelling of the address.',
    };
  }
  if (code === -102)
    return {
      Icon: CloudOff,
      title: 'This site can’t be reached',
      body: 'The server refused the connection.',
    };
  if (code === -118 || code === -7)
    return {
      Icon: CloudOff,
      title: 'This site took too long to respond',
      body: 'The server may be busy. Try again in a moment.',
    };
  if (code === -300)
    return { Icon: CloudOff, title: 'Invalid address', body: 'That web address is not valid.' };
  return {
    Icon: CloudOff,
    title: 'This page isn’t working',
    body: 'Something went wrong while loading this page.',
  };
}

/** Shown in place of a page that failed to load. Has no access to the page API. */
export function ErrorPage() {
  const params = new URLSearchParams(location.search);
  const url = params.get('url') ?? '';
  const code = Number(params.get('code') ?? '0');
  const description = params.get('description') ?? '';
  const { Icon, title, body } = explain(code);
  const safeUrl = /^(https?|file):/i.test(url) ? url : '';

  return (
    <div className="aurora flex min-h-screen items-center justify-center px-6">
      <div className="max-w-lg">
        <Icon className="mb-6 size-10 text-muted" aria-hidden />
        <h1 className="font-display text-[38px] leading-tight font-semibold tracking-tight">
          {title}
        </h1>
        {safeUrl && <p className="mt-2 text-[15px] font-medium break-all">{hostOf(safeUrl)}</p>}
        <p className="mt-4 text-[15px] text-muted">{body}</p>
        <p className="mt-6 font-mono text-[12px] text-faint">{description || `Error ${code}`}</p>
        {safeUrl && (
          <button
            type="button"
            className="mt-8 h-10 rounded-xl bg-gradient-to-r from-[var(--space)] to-[var(--space-2)] px-6 text-[14px] font-semibold text-white shadow-[0_6px_24px_-8px_var(--space)] hover:brightness-110"
            onClick={() => location.replace(safeUrl)}
          >
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
