import { describe, expect, it } from 'vitest';
import { cleanUrl, displayUrl, internalPageOf, resolveInput, searchUrl } from './url';

const google = { searchEngine: 'google', customSearchUrl: '' } as const;

describe('resolveInput', () => {
  it('keeps full URLs', () => {
    expect(resolveInput('https://muvance.com/book', google)).toBe('https://muvance.com/book');
    expect(resolveInput('http://example.com', google)).toBe('http://example.com/');
  });

  it('adds https to bare hosts', () => {
    expect(resolveInput('muvance.com', google)).toBe('https://muvance.com/');
    expect(resolveInput('www.example.co.uk/a?b=1', google)).toBe('https://www.example.co.uk/a?b=1');
  });

  it('uses http for local addresses', () => {
    expect(resolveInput('localhost:5173', google)).toBe('http://localhost:5173/');
    expect(resolveInput('192.168.1.1', google)).toBe('http://192.168.1.1/');
  });

  it('searches for everything else', () => {
    expect(resolveInput('meta ads agency', google)).toBe(
      'https://www.google.com/search?q=meta%20ads%20agency',
    );
    expect(resolveInput('react', google)).toBe('https://www.google.com/search?q=react');
    expect(resolveInput('javascript:alert(1)', google)).toBe(
      'https://www.google.com/search?q=javascript%3Aalert(1)',
    );
  });

  it('opens internal pages and maps chrome:// links', () => {
    expect(resolveInput('muvance://settings', google)).toBe('muvance://settings');
    expect(resolveInput('chrome://extensions', google)).toBe('muvance://extensions/');
  });

  it('turns Windows paths into file URLs', () => {
    expect(resolveInput('C:\\Users\\me\\a.pdf', google)).toBe('file:///C:/Users/me/a.pdf');
  });

  it('opens a new tab for empty input', () => {
    expect(resolveInput('   ', google)).toBe('muvance://newtab/');
  });
});

describe('searchUrl', () => {
  it('uses a custom template', () => {
    expect(
      searchUrl('a b', { searchEngine: 'custom', customSearchUrl: 'https://s.example/?q=%s' }),
    ).toBe('https://s.example/?q=a%20b');
  });

  it('falls back to Google when the custom template has no %s', () => {
    expect(searchUrl('x', { searchEngine: 'custom', customSearchUrl: 'https://bad' })).toBe(
      'https://www.google.com/search?q=x',
    );
  });
});

describe('display helpers', () => {
  it('hides the new tab URL', () => {
    expect(displayUrl('muvance://newtab/')).toBe('');
    expect(displayUrl('muvance://settings/')).toBe('muvance://settings');
  });

  it('recognises internal pages', () => {
    expect(internalPageOf('muvance://history/')).toBe('history');
    expect(internalPageOf('muvance://nope/')).toBeNull();
    expect(internalPageOf('https://history.com')).toBeNull();
  });
});

describe('cleanUrl', () => {
  it('removes tracking parameters and keeps the rest', () => {
    expect(
      cleanUrl('https://muvance.com/book?utm_source=fb&utm_campaign=x&fbclid=abc&ref=home#top'),
    ).toBe('https://muvance.com/book?ref=home#top');
  });

  it('drops the question mark when nothing is left', () => {
    expect(cleanUrl('https://example.com/a?gclid=1&utm_medium=cpc')).toBe('https://example.com/a');
  });

  it('leaves other links alone', () => {
    expect(cleanUrl('muvance://settings/')).toBe('muvance://settings/');
    expect(cleanUrl('not a url')).toBe('not a url');
  });
});
