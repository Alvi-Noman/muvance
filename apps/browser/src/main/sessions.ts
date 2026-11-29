import { app, type Session } from 'electron';
import { setupDownloads } from './downloads';
import { setupPermissions } from './permissions';
import { handleInternalProtocol } from './protocol';
import { setupScreenShare } from './screen-share';

/**
 * A plain Chrome user agent. Electron's default adds "Electron/x" and the app
 * name, which makes many sites (and the Chrome Web Store) treat us as unsupported.
 */
export function chromeUserAgent(): string {
  const major = process.versions.chrome.split('.')[0];
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

export function configureSession(ses: Session, isPrivate: boolean): void {
  ses.setUserAgent(chromeUserAgent(), app.getPreferredSystemLanguages().join(',') || 'en-US');
  handleInternalProtocol(ses);
  setupPermissions(ses, isPrivate);
  setupDownloads(ses);
  setupScreenShare(ses);
  const languages = ses.availableSpellCheckerLanguages;
  const wanted = app
    .getPreferredSystemLanguages()
    .map((l) => (languages.includes(l) ? l : languages.find((a) => a.startsWith(l.split('-')[0]!))))
    .filter((l): l is string => Boolean(l));
  if (wanted.length) ses.setSpellCheckerLanguages([...new Set(wanted)].slice(0, 3));
}
