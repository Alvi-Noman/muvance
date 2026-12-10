import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { resumeLesson, startAt } from './course';
import { embedUrl } from './embed';
import { bytes, clock, duration } from './format';
import { Markdown } from './markdown';
import { byName, contentTypeOf, kindOf, titleFrom } from './media';

const file = (name: string, type = '') => new File(['x'], name, { type });

describe('links that play in Academy', () => {
  it('turns share links into players', () => {
    const youtube = 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?rel=0';
    expect(embedUrl('https://www.youtube.com/watch?v=aqz-KE-bpKQ')).toBe(youtube);
    expect(embedUrl('https://youtu.be/aqz-KE-bpKQ?si=abc')).toBe(youtube);
    expect(embedUrl('https://youtube.com/shorts/aqz-KE-bpKQ')).toBe(youtube);
    expect(embedUrl('https://youtu.be/aqz-KE-bpKQ?t=90')).toContain('start=90');
    expect(embedUrl('https://vimeo.com/123456/abcdef')).toBe(
      'https://player.vimeo.com/video/123456?h=abcdef',
    );
    expect(embedUrl('https://www.loom.com/share/abc123')).toBe('https://www.loom.com/embed/abc123');
    expect(embedUrl('https://drive.google.com/file/d/1aB_c-D/view?usp=sharing')).toBe(
      'https://drive.google.com/file/d/1aB_c-D/preview',
    );
  });

  it('leaves everything else to a new tab', () => {
    expect(embedUrl('https://example.com/watch?v=aqz-KE-bpKQ')).toBeNull();
    expect(embedUrl('https://youtube.com.evil.test/watch?v=aqz-KE-bpKQ')).toBeNull();
    expect(embedUrl('https://youtu.be/%22onload')).toBeNull();
    expect(embedUrl('not a link')).toBeNull();
  });
});

describe('uploaded files', () => {
  it('become the right kind of lesson', () => {
    expect(kindOf(file('a.mp4', 'video/mp4'))).toBe('video');
    expect(kindOf(file('a.MKV'))).toBe('video');
    expect(kindOf(file('a.m4a', 'audio/x-m4a'))).toBe('audio');
    expect(kindOf(file('a.pdf'))).toBe('pdf');
    expect(kindOf(file('a.xlsx'))).toBe('file');
    expect(contentTypeOf(file('a.mp3', 'audio/mp3'))).toBe('audio/mpeg');
    expect(contentTypeOf(file('a.bin'))).toBe('application/octet-stream');
  });

  it('get readable titles, in the order people number them', () => {
    expect(titleFrom('01 - Welcome_to the team.mp4')).toBe('Welcome to the team');
    expect(titleFrom('2. Objections.pdf')).toBe('Objections');
    expect(titleFrom('5 reasons ads fail.mp4')).toBe('5 reasons ads fail');
    expect(titleFrom('01.mp4')).toBe('01');
    const names = ['10 c.mp4', '2 b.mp4', '1 a.mp4'].map((n) => file(n)).sort(byName);
    expect(names.map((f) => f.name)).toEqual(['1 a.mp4', '2 b.mp4', '10 c.mp4']);
  });
});

describe('going on with a course', () => {
  const l = (id: string, completed = false) => ({ id, completed });
  it('opens the lesson you were on, or the next unfinished one', () => {
    expect(resumeLesson([l('a', true), l('b'), l('c')], 'b')?.id).toBe('b');
    expect(resumeLesson([l('a'), l('b', true), l('c')], 'b')?.id).toBe('c');
    expect(resumeLesson([l('a'), l('b', true)], 'b')?.id).toBe('a');
    expect(resumeLesson([l('a', true), l('b', true)], 'b')?.id).toBe('a');
    expect(resumeLesson([], null)).toBeNull();
  });
  it('starts a video over if it was left at the very end', () => {
    expect(startAt(99, 100)).toBe(0);
    expect(startAt(50, 100)).toBe(50);
  });
});

it('writes times and sizes', () => {
  expect([clock(75), clock(3723), clock(Number.NaN)]).toEqual(['1:15', '1:02:03', '0:00']);
  expect([duration(20), duration(300), duration(5400)]).toEqual(['20 sec', '5 min', '1h 30m']);
  expect([bytes(500), bytes(1536), bytes(5 * 1024 ** 3)]).toEqual(['500 B', '1.5 KB', '5.0 GB']);
});

it('formats articles without ever letting HTML or script links through', () => {
  const html = renderToStaticMarkup(
    <Markdown
      text={
        '# Title\nA **bold** line\n- one\n- two\n\n<script>x</script> [bad](javascript:alert(1)) [ok](https://a.co)'
      }
    />,
  );
  expect(html).toContain('<h2>Title</h2>');
  expect(html).toContain('<strong>bold</strong>');
  expect(html).toContain('<li>one</li><li>two</li>');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('href="javascript');
  expect(html).toContain('href="https://a.co"');
});
