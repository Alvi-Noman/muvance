/**
 * The address that plays a link inside the page: YouTube, Vimeo, Loom and Google Drive/Docs.
 * Anything else answers null and opens in a new tab instead.
 */
export function embedUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  const id = (value: string | null | undefined) => (value && /^[\w-]+$/.test(value) ? value : null);

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const video = id(
      host === 'youtu.be'
        ? parts[0]
        : ['embed', 'shorts', 'live'].includes(parts[0] ?? '')
          ? parts[1]
          : url.searchParams.get('v'),
    );
    const list = id(url.searchParams.get('list'));
    if (!video && !list) return null;
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${video ?? 'videoseries'}`);
    embed.searchParams.set('rel', '0');
    if (list) embed.searchParams.set('list', list);
    const start = parseInt(url.searchParams.get('t') ?? url.searchParams.get('start') ?? '', 10);
    if (start > 0) embed.searchParams.set('start', String(start));
    return embed.toString();
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const at = parts.findIndex((p) => /^\d+$/.test(p));
    if (at < 0) return null;
    // Unlisted videos carry a key after their number.
    const key = id(url.searchParams.get('h') ?? parts[at + 1]);
    return `https://player.vimeo.com/video/${parts[at]}${key ? `?h=${key}` : ''}`;
  }
  if (host === 'loom.com') {
    const video = id(parts[1]);
    return (parts[0] === 'share' || parts[0] === 'embed') && video
      ? `https://www.loom.com/embed/${video}`
      : null;
  }
  if (host === 'drive.google.com') {
    const file = id(parts[0] === 'file' ? parts[2] : url.searchParams.get('id'));
    return file ? `https://drive.google.com/file/d/${file}/preview` : null;
  }
  if (host === 'docs.google.com') {
    const file = parts[1] === 'd' ? id(parts[2]) : null;
    if (!file || !['document', 'presentation', 'spreadsheets'].includes(parts[0] ?? ''))
      return null;
    return `https://docs.google.com/${parts[0]}/d/${file}/${parts[0] === 'presentation' ? 'embed' : 'preview'}`;
  }
  return null;
}

/** "youtube.com" for showing where a link goes. */
export function hostOf(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return link;
  }
}
