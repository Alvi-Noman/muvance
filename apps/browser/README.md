# Muvance Browser

A Windows web browser built on Chromium (via Electron) that runs Chrome extensions.

## Muvance account (required)

The browser opens only after signing in with a Muvance account (the same one used for Admin,
Mail, Chat and Meet). People are added by a Muvance admin; there is no public sign-up.

- Sign-in goes to `POST /api/auth/browser/login` on the accounts server
  (`https://accounts.muvance.com`, or `MUVANCE_ACCOUNTS_URL` in development). The server returns a
  token (no cookie); the browser stores it encrypted with Windows' data protection (`safeStorage`).
- The token is checked at every start and every 30 minutes (`GET /api/auth/browser/me`).
  "Sign out everywhere" or disabling the person on the People page locks the browser.
- Offline, a sign-in the server confirmed within the last 7 days still opens the browser.
- Accounts still on an admin-set starting password must set their own first (the sign-in screen
  opens the accounts site in a small window for that).
- If a different account signs in on the same PC, the previous person's history, favorites, open
  tabs, cookies and site data are cleared first.
- Sign out from the account button at the bottom of the sidebar, the menu, or Settings.
- **Single sign-on:** once signed in to the browser, Admin, Mail, Chat and Meet open already signed
  in. The browser asks the server for a normal Muvance web session (`POST /api/auth/browser/web-session`)
  and keeps it in its own cookie jar; signing out of the browser ends it too.
- **Auto sign-out:** after 30 minutes without keyboard or mouse (any time of day), the browser signs
  out and shows the sign-in screen. Tabs come back after signing in again.

## Work activity monitoring

During work hours (Admin → Activity → Settings; default every day 11:00–19:00 Bangladesh time) the
browser records, every 15 seconds, what the person is doing and uploads it every minute
(`POST /api/activity/browser/segments`; kept on disk while offline):

| State     | Meaning                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| Working   | Muvance Browser in front (site + page title noted), or a video/call playing in it |
| Other app | Using the PC, but another program                                                 |
| Idle      | No keyboard or mouse anywhere for the idle limit (default 5 minutes)              |
| On break  | They pressed the break button (bottom of the sidebar, or Ctrl+K → break)          |
| PC locked | Windows locked or asleep                                                          |
| Offline   | No data: browser closed or PC off                                                 |

- Addresses are stored without their query string or #fragment. Nothing is recorded outside work
  hours. The owner is never monitored; managers can switch anyone else off.
- People get a soft reminder that activity is shared: at the start of the work day, then every 3 hours.
- Managers (Owner and Admin roles, permission `activity:view`) see Admin → Activity: who is doing what
  right now, each person's day (timeline, sites and page titles, minute-by-minute log), and alerts.
- Alerts (checked every 5 minutes): late start or not started, idle in a row, offline in a row, breaks
  over the allowance, time on "not work" sites, and at the end of the day low activity and leaving
  early. Managers get them by email as they happen (at most 6 per person per day) and a daily report
  30 minutes after work ends. Emails need the API's outgoing relay (`RELAY_USER`/`RELAY_PASSWORD`).
- Data is deleted automatically after 90 days.
- Private windows are turned off.

For development against a local API (in-memory database, dev owner `owner@muvance.local` /
`muvance-dev-password`), use a separate profile folder so your own profile is untouched:

```sh
MUVANCE_PROFILE_DIR=/tmp/muvance-test MUVANCE_ACCOUNTS_URL=http://localhost:4010 npm run start -w @muvance/browser
```

## Features

### Only in Muvance

- **Spaces**: separate sets of tabs (Personal, Work, …), each with its own colour theme. Alt+1–9 switches;
  right-click a space to rename, recolour or delete it; right-click a tab to move it to another space.
- **Split view** (Ctrl+Shift+S): two tabs side by side; click a side to work in it.
- **Command palette** (Ctrl+K): search open tabs, favorites, history and every browser action.
- **Peek**: Shift+click a link (or a favorite) to preview it in a floating card. Esc closes it; "Open as tab" keeps it.
- **Focus mode** (Ctrl+Shift+F): hides everything but the page; hover the left edge to bring the tabs back.
- **Favorites dock**: bookmarks as icon tiles at the top of the sidebar.
- **Copy clean link**: copies the page's link without tracking tags (utm\_\*, fbclid, gclid, …).
- **Screenshot to clipboard** from the menu or the command palette.
- Vertical tab sidebar (compact mode with Ctrl+\\), Windows 11 Mica glass, pages shown as floating rounded cards.

### Everyday browsing

- Tabs (drag to reorder, middle-click to close, mute, duplicate, reopen closed tab), and multiple windows (no private windows: this is a work browser)
- Address bar that searches or opens URLs, with suggestions from history, bookmarks and your search engine
- Chrome extensions: install from the Chrome Web Store ("Add to Muvance Browser"), or load an unpacked folder.
  Extensions get toolbar buttons, popups, context menus and auto-updates
- Bookmarks and bookmarks bar, history, downloads (pause/resume), find in page, zoom, print, save page, DevTools
- Session restore, site permission prompts (camera, mic, location, notifications) with per-site memory,
  screen sharing picker (for meet.muvance.com and other call sites)
- Settings: search engine, home page, startup behaviour, theme (follows Windows dark/light), downloads folder,
  clear browsing data, default browser
- Chrome keyboard shortcuts (Ctrl+T/W/L/F/H/J/D, Ctrl+Tab, Ctrl+1–9, Alt+Left/Right, F5, F11, F12, …)

## Develop

```sh
npm run dev -w @muvance/browser      # build and start
npm run start -w @muvance/browser    # start the last build
npm run test -w @muvance/browser
```

## Build the Windows installer

```sh
npm run dist:win -w @muvance/browser
```

Output: `apps/browser/release/Muvance-Browser-Setup-<version>.exe`. The installer is per-user (no admin
needed), adds Start menu and desktop shortcuts, and registers Muvance Browser with Windows so it can be
chosen in **Settings → Apps → Default apps**. Bump `version` in `package.json` for each release.

The installer is not code-signed, so Windows SmartScreen warns on first run ("More info → Run anyway").
To remove the warning, buy a code-signing certificate and set `CSC_LINK` / `CSC_KEY_PASSWORD` before building.

## How it fits together

```
src/main/       Electron main process
  index.ts        app start, single instance, links passed by Windows
  shell-window.ts a browser window: tab views, layout, commands, address-bar suggestions, menus
  tab.ts          one tab (a WebContentsView) and its state
  extensions.ts   Chrome extension APIs + Chrome Web Store installs (electron-chrome-extensions / -web-store)
  protocol.ts     serves built-in pages on muvance:// (newtab, settings, history, …)
  ipc.ts          messages from the browser UI and built-in pages (sender-checked)
  permissions.ts, downloads.ts, screen-share.ts, profile.ts (settings, history, bookmarks, session)
src/preload/    ui.ts (browser UI), tab.ts (built-in pages only), extension-compat.ts
src/renderer/   React UI: chrome/ (tab strip + toolbar), overlay/ (suggestions), pages/ (built-in pages)
src/shared/     types and URL helpers used by all of the above
build/          icon and the NSIS script that registers the browser with Windows
```

Security: tabs are sandboxed with context isolation and no Node access. Web pages get no browser APIs,
cannot open or frame `muvance://` pages, and every IPC handler checks which page sent the message.

Profile data lives in `%APPDATA%\Muvance Browser`.

## Known limits

- Chrome extension support comes from `electron-chrome-extensions`; most extensions work, but a few
  Chrome APIs are missing (for example `chrome.userScripts` and `chrome.sidePanel`).
- Some Google sign-in pages may refuse embedded Chromium browsers.
- No built-in sync or auto-update yet.
