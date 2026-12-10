import { muvanceTools, type LauncherAppDto } from '@muvance/shared';
import { env, isProduction } from '@/config/env';
import type { UserDoc } from '@/db/types';
import { appsOf } from './account';

/** Where each Muvance tool lives. A tool without an address here isn't offered. */
function toolUrls(): Record<string, string> {
  return {
    admin: env.ADMIN_URL,
    mail: isProduction ? `https://${env.MAIL_HOST}` : 'http://localhost:5176',
    chat: env.CHAT_URL,
    meet: env.MEET_URL,
    accounts: env.ACCOUNTS_URL,
    todo: env.TODO_URL,
    academy: env.ACADEMY_URL,
    website: env.SITE_URL,
  };
}

/** The tools this person can use, for Muvance Browser's home page. */
export function launcherAppsFor(user: UserDoc): LauncherAppDto[] {
  const access = appsOf(user);
  const urls = toolUrls();
  return muvanceTools
    .filter((tool) => (tool.access ? access[tool.access] : true) && urls[tool.id])
    .map(({ id, name, description, icon }) => ({
      id,
      name,
      description,
      icon,
      url: urls[id]!.replace(/\/$/, ''),
    }));
}
