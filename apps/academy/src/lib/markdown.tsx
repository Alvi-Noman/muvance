import type { ReactNode } from 'react';

/**
 * Light Markdown for articles and descriptions: headings, lists, quotes, code, rules, links,
 * bold, italic. It builds React elements, so nothing typed can ever become HTML.
 */

const INLINE =
  /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+[^\s<.,;:!?)'"])/g;

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = m.index;
    if (m[1]) out.push(<code key={key}>{m[1].slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={key}>{inline(m[2].slice(2, -2))}</strong>);
    else if (m[3]) out.push(<em key={key}>{inline(m[3].slice(1, -1))}</em>);
    else {
      const href = m[5] ?? m[6]!;
      out.push(
        <a key={key} href={href} target="_blank" rel="noreferrer">
          {m[4] ?? href.replace(/^https?:\/\//, '')}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;
const SPECIAL = /^(#{1,3}\s|>|```|\s*[-*•]\s|\s*\d+[.)]\s|(-{3,}|\*{3,})\s*$)/;

export function Markdown({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  const take = (test: (line: string) => boolean) => {
    const from = i;
    while (i < lines.length && test(lines[i]!)) i++;
    return lines.slice(from, i);
  };
  while (i < lines.length) {
    const line = lines[i]!;
    const key = i;
    if (!line.trim()) {
      i++;
    } else if (line.startsWith('```')) {
      i++;
      const code = take((l) => !l.startsWith('```'));
      i++;
      blocks.push(
        <pre key={key}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
    } else if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      i++;
      blocks.push(<hr key={key} />);
    } else if (/^#{1,3}\s/.test(line)) {
      i++;
      const level = line.indexOf(' ');
      const content = inline(line.slice(level + 1));
      blocks.push(
        level === 1 ? (
          <h2 key={key}>{content}</h2>
        ) : level === 2 ? (
          <h3 key={key}>{content}</h3>
        ) : (
          <h4 key={key}>{content}</h4>
        ),
      );
    } else if (line.startsWith('>')) {
      const quote = take((l) => l.startsWith('>')).map((l) => l.replace(/^>\s?/, ''));
      blocks.push(<blockquote key={key}>{withBreaks(quote)}</blockquote>);
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const marker = BULLET.test(line) ? BULLET : NUMBER;
      const items = take((l) => marker.test(l)).map((l, n) => (
        <li key={n}>{inline(l.replace(marker, ''))}</li>
      ));
      blocks.push(marker === BULLET ? <ul key={key}>{items}</ul> : <ol key={key}>{items}</ol>);
    } else {
      i++;
      blocks.push(
        <p key={key}>
          {withBreaks([line, ...take((l) => Boolean(l.trim()) && !SPECIAL.test(l))])}
        </p>,
      );
    }
  }
  return <div className={className ?? 'prose-academy'}>{blocks}</div>;
}

const withBreaks = (lines: string[]) =>
  lines.flatMap((l, n) => (n ? [<br key={`br${n}`} />, ...wrap(l, n)] : wrap(l, n)));
const wrap = (line: string, n: number) => [<span key={`l${n}`}>{inline(line)}</span>];
