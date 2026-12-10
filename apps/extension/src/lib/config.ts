/** The accounts site, whose /api the extension uses. Local testing sets VITE_ACCOUNTS_URL. */
export const ACCOUNTS_URL = (
  import.meta.env.VITE_ACCOUNTS_URL || 'https://accounts.muvance.com'
).replace(/\/$/, '');
