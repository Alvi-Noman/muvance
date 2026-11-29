import { net, protocol, type Session } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { INTERNAL_PAGES, INTERNAL_SCHEME } from '../shared/url';
import { RENDERER_DIR, UI_HOSTS } from './paths';

/** Must run before the app is ready. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: INTERNAL_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
    },
  ]);
}

const CSP =
  "default-src 'self'; img-src 'self' data: https: http: crx: chrome-extension:; " +
  "style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; " +
  "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

/**
 * Serves the browser's built-in pages (muvance://newtab, muvance://settings, …)
 * and its own UI from the bundled renderer folder.
 */
export function handleInternalProtocol(ses: Session): void {
  if (ses.protocol.isProtocolHandled(INTERNAL_SCHEME)) return;
  ses.protocol.handle(INTERNAL_SCHEME, async (request) => {
    const url = new URL(request.url);
    const host = url.hostname;
    const isUi = (Object.values(UI_HOSTS) as string[]).includes(host);
    if (!isUi && !(INTERNAL_PAGES as readonly string[]).includes(host)) {
      return new Response('Page not found', { status: 404 });
    }

    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (!rel || !path.extname(rel)) {
      const uiPages: Record<string, string> = {
        [UI_HOSTS.chrome]: 'chrome.html',
        [UI_HOSTS.overlay]: 'overlay.html',
        [UI_HOSTS.signin]: 'signin.html',
      };
      rel = uiPages[host] ?? 'pages.html';
    }

    const file = path.normalize(path.join(RENDERER_DIR, rel));
    if (!file.startsWith(RENDERER_DIR + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }

    const res = await net.fetch(pathToFileURL(file).toString());
    if (!res.ok || !file.endsWith('.html')) return res;
    const headers = new Headers(res.headers);
    headers.set('Content-Security-Policy', CSP);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    return new Response(res.body, { status: res.status, headers });
  });
}
