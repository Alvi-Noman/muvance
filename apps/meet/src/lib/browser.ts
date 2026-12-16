import { Capacitor } from '@capacitor/core';

const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent);

export const isIos = () =>
  /iphone|ipad|ipod/i.test(ua()) ||
  // iPads say they're Macs; only they have a touch screen.
  (/macintosh/i.test(ua()) && navigator.maxTouchPoints > 1);
export const isAndroid = () => /android/i.test(ua());

/**
 * The app whose built-in browser this is (a link tapped inside Messenger, Instagram…), or null.
 * Many of these never let a page use the microphone, whatever the person allows.
 */
export function inAppBrowser(agent = ua()): string | null {
  if (Capacitor.isNativePlatform()) return null; // our own Android app
  if (/messenger|orca-android|MessengerForiOS/i.test(agent)) return 'Messenger';
  if (/instagram/i.test(agent)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/.test(agent)) return 'Facebook';
  if (/musical_ly|BytedanceWebview|tiktok/i.test(agent)) return 'TikTok';
  if (/LinkedInApp/i.test(agent)) return 'LinkedIn';
  if (/snapchat/i.test(agent)) return 'Snapchat';
  if (/\bLine\//.test(agent)) return 'LINE';
  if (/; wv\)/.test(agent)) return 'another app';
  return null;
}

/** A link that reopens this page in the phone's real browser, or null where there's no such link. */
export function realBrowserLink(href = window.location.href): string | null {
  const bare = href.replace(/^https?:\/\//, '');
  if (isAndroid()) {
    return `intent://${bare}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
  }
  if (isIos()) return `x-safari-https://${bare}`;
  return null;
}

/** "iPhone, Safari": tells a host what a guest with microphone trouble is using. */
export function deviceLabel(): string {
  const agent = ua();
  const device = isIos()
    ? 'iPhone or iPad'
    : isAndroid()
      ? 'Android phone'
      : /windows/i.test(agent)
        ? 'Windows computer'
        : /macintosh/i.test(agent)
          ? 'Mac'
          : 'computer';
  const app = inAppBrowser();
  const browser = Capacitor.isNativePlatform()
    ? 'Muvance Meet app'
    : app
      ? `opened inside ${app}`
      : /edg/i.test(agent)
        ? 'Edge'
        : /samsungbrowser/i.test(agent)
          ? 'Samsung Internet'
          : /firefox|fxios/i.test(agent)
            ? 'Firefox'
            : /opr\/|opera/i.test(agent)
              ? 'Opera'
              : /chrome|crios/i.test(agent)
                ? 'Chrome'
                : /safari/i.test(agent)
                  ? 'Safari'
                  : 'unknown browser';
  return `${device}, ${browser}`;
}
