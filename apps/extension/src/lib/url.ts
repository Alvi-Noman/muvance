export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const isWeb = (url: string | null | undefined): url is string =>
  !!url && /^https?:\/\//i.test(url);

/** The web address someone typed ("muvance.com", "https://…"), or null if it reads as a search. */
export function typedUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const hasScheme = isWeb(text);
  const host = text
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/, 1)[0]!
    .replace(/:\d+$/, '');
  const isLocal = host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  if (!hasScheme && !isLocal && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,63}$/i.test(host)) {
    return null;
  }
  try {
    return new URL(hasScheme ? text : `${isLocal ? 'http' : 'https'}://${text}`).href;
  } catch {
    return null;
  }
}

/** Where to go after signing in: the page that was blocked, if it was a web page. */
export function nextFromHash(hash: string): string | null {
  const next = hash.startsWith('#next=') ? hash.slice(6) : null;
  return isWeb(next) ? next : null;
}

/** Query parameters that only track where a click came from. */
const TRACKING_PARAMS = [
  /^utm_/i,
  /^(fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|twclid|ttclid|li_fat_id|igshid|mc_cid|mc_eid)$/i,
  /^(_hsenc|_hsmi|__hssc|__hstc|__hsfp|hsCtaTracking|mkt_tok|oly_enc_id|oly_anon_id|vero_id)$/i,
  /^(ref_src|ref_url|si|spm|scm|_ga|_gl)$/i,
];

/** Removes tracking parameters (utm_*, fbclid, gclid, …) from a link. */
export function cleanUrl(url: string): string {
  if (!isWeb(url)) return url;
  const u = new URL(url);
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING_PARAMS.some((re) => re.test(key))) u.searchParams.delete(key);
  }
  return u.href.replace(/\?$/, '');
}
