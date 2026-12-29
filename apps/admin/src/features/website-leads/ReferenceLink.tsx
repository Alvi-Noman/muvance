import { ExternalLink } from 'lucide-react';
import { isWebsite } from '@muvance/shared';
import { websiteLabel, websiteUrl } from '@/lib/format';

/** The site they'd like theirs to look like: a link, or just their words if it isn't one. */
export function ReferenceLink({ reference }: { reference: string }) {
  // Long links (over isWebsite's limit) still open.
  const link =
    isWebsite(reference) || /^https?:\/\/\S+$/i.test(reference) ? websiteUrl(reference) : null;
  if (!link) return <span className="break-words">{reference}</span>;
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      title={link}
      className="inline-flex max-w-full items-center gap-1 text-neutral-700 underline decoration-neutral-300 underline-offset-2 hover:decoration-neutral-700"
    >
      <span className="truncate">{websiteLabel(reference)}</span>
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
}
