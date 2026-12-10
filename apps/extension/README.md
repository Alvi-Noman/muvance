# Muvance for Chrome

Muvance Browser's features as an extension for the real Google Chrome, where Google sign-in works:
required Muvance sign-in, the home page with every Muvance tool, single sign-on, breaks, work
activity for managers (Admin → Activity), reminders and clean links.

## Try it

1. `npm run build -w @muvance/extension` builds `apps/extension/dist`.
2. In Chrome, make a **separate profile** for it: without a Muvance sign-in it blocks every website
   in the profile it is installed in.
3. In that profile open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**
   and choose `apps/extension/dist`. Keep the folder: Chrome runs the extension from it.
4. After a new build, click the reload arrow on the extension's card.

The API only accepts this extension's ID (`muvanceExtensionId` in `@muvance/shared`), which comes
from `key` in `public/manifest.json`. The private key is not in the repo.

To use a local API: `VITE_ACCOUNTS_URL=http://localhost:4000 npm run build -w @muvance/extension`.

## How it works

- `src/background/gate.ts`: while signed out, a Chrome rule sends every page except the accounts
  site to the sign-in page, which then continues to the page that was asked for.
- `src/background/monitor.ts`: work activity, recorded during work hours only. Chrome stops the
  background between events, so its state is in `chrome.storage` and a 30-second alarm keeps it
  going. Owners are not monitored (the API decides).
- `src/background/account.ts`: the sign-in, checked every 30 minutes, and the web session that signs
  the person in to Admin, Mail, Chat and Meet.

## Limits

- Loaded in Developer mode, anyone can turn it off or remove it, and it doesn't run in Incognito.
  Company-managed Chrome (Chrome Enterprise Core) is needed to prevent both.
- When a different person signs in, the previous person's Muvance data is cleared, but not Chrome's
  own history, bookmarks and website sign-ins. Give each person their own Chrome profile.
- Other Chrome profiles and other browsers count as "Working in another app".
