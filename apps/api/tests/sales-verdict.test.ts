import { describe, expect, it } from 'vitest';
import { hasOwnWebsite, salesVerdict } from '@muvance/shared';

describe('monthly sales answers', () => {
  it.each([
    '50 lac',
    '50,00,000',
    '5000000',
    '50 lac taka',
    '50,00,000 tk',
    '4.5 lakh',
    '4.1 lac',
    '500k',
    '1 crore',
    '1 crore 20 lac',
    '4-5 lac',
    '3 to 6 lakh',
    '4 lac',
    '4,00,000',
    '400000',
    '৪ লাখ',
    '3-5 lac',
    '3-4 lac',
    '3 - 4 Lakh',
    '3/4 lac',
    '3 or 4 lac',
    '3 lac to 4 lac',
    '3,00,000-4,00,000',
    '৩-৪ লাখ',
    '4.00.000',
    '4lakhs',
    '4 lackh',
    '1.5 core',
    'four lac',
    'char lakh',
    'চার লাখ',
    '400 thousand',
    '4 lac+',
    'over 4 lac',
    '৫ লাখ',
    '৫,০০,০০০ টাকা',
    '5 00 000',
    'Tk.500000/-',
    '10 lac per month',
    '4,00,001',
    '1.2 million',
    '5L',
    'new business, 6 lac',
    '5, 00, 000',
  ])('%s qualifies', (v) => expect(salesVerdict(v)).toBe('ok'));

  it.each([
    '3,99,999',
    '3 lakh',
    '2-3 lac',
    '2/3 lac',
    'two lac',
    'tin lakh',
    '50-60 hazar',
    '3 lac 50 thousand',
    '50,000',
    '50k',
    '0',
    '0 taka',
    'New business',
    'just started',
    'not yet',
    'nil',
    'none',
    'নতুন ব্যবসা',
    '২ লাখ',
    '৫০ হাজার',
    'started 2 months ago',
    'less than 4 lac',
  ])('%s is too low', (v) => expect(salesVerdict(v)).toBe('low'));

  it.each([
    '50',
    '5',
    'depends',
    'not sure',
    "don't want to share",
    'good',
    '$5000',
    '60 lac a year',
    '',
  ])('"%s" is unclear', (v) => expect(salesVerdict(v)).toBe('unclear'));

  it('tells a website of their own from a social page', () => {
    expect(
      ['brand.com', 'https://www.brand.com.bd/shop', 'myfacebook.com'].every(hasOwnWebsite),
    ).toBe(true);
    expect(
      ['no', 'facebook.com/brand', 'https://m.facebook.com/x', 'instagram.com/x', ''].some(
        hasOwnWebsite,
      ),
    ).toBe(false);
  });
});
