import { app, nativeTheme, session, Menu } from 'electron';
import {
  accountEvents,
  ensureSignedIn,
  focusSignInWindow,
  initAccount,
  isLocking,
  isUnlocked,
  ensureWebSession,
  setBeforeSignOut,
} from './account';
import { downloadAction, initDownloads } from './downloads';
import {
  clearPendingActivity,
  initMonitor,
  monitorEvents,
  onSignedIn,
  onSigningOut,
} from './monitor';
import { setupExtensions } from './extensions';
import { clearLauncher, initLauncher, refreshApps } from './launcher';
import { registerIpc } from './ipc';
import {
  clearAllBookmarks,
  clearHistory,
  getSettings,
  initProfile,
  profileEvents,
  saveSession,
} from './profile';
import { registerSchemes } from './protocol';
import { chromeUserAgent, configureSession } from './sessions';
import { flushAllStores } from './store';
import {
  allWindows,
  getLastFocused,
  initWindowManager,
  openStartupWindows,
  openUrls,
  openWindow,
  windowById,
  windowFor,
} from './windows';
import type { Settings } from '../shared/types';

app.setName('Muvance Browser');
// Development: a separate profile folder (e.g. to test against a local account server).
if (!app.isPackaged && process.env.MUVANCE_PROFILE_DIR) {
  app.setPath('userData', process.env.MUVANCE_PROFILE_DIR);
}
app.setAppUserModelId('com.muvance.browser');
app.userAgentFallback = chromeUserAgent();

/** URLs Windows passes when we are the default browser, or when a file is opened with us. */
function urlsFromArgs(argv: string[]): string[] {
  const args = app.isPackaged ? argv.slice(1) : argv.slice(2);
  return args
    .filter(
      (a) => !a.startsWith('-') && (/^(https?|file|muvance):/i.test(a) || /^[a-z]:\\/i.test(a)),
    )
    .map((a) => (/^[a-z]:\\/i.test(a) ? 'file:///' + a.replace(/\\/g, '/') : a));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  registerSchemes();

  /** Links that arrived while the browser was waiting for a sign-in. */
  const pendingUrls: string[] = [];

  app.on('second-instance', (_event, argv) => {
    const urls = urlsFromArgs(argv);
    if (!isUnlocked()) {
      pendingUrls.push(...urls);
      focusSignInWindow();
      return;
    }
    if (argv.includes('--new-window')) openWindow({ urls });
    else openUrls(urls);
  });

  app.on('window-all-closed', () => {
    // Signing out closes every window on purpose; the sign-in window follows.
    if (!isLocking()) app.quit();
  });

  app.on('will-quit', () => flushAllStores());

  app.whenReady().then(async () => {
    // No application menu: shortcuts are handled per window (see shortcuts.ts).
    Menu.setApplicationMenu(null);

    initProfile();
    initDownloads();
    initAccount();

    // Muvance Browser is always dark (the Muvance HUD look); the old theme setting is ignored.
    const applyTheme = (_theme: Settings['theme']) => {
      nativeTheme.themeSource = 'dark';
    };
    applyTheme(getSettings().theme);
    profileEvents.on('settings', (s: Settings) => applyTheme(s.theme));
    nativeTheme.on('updated', () => allWindows().forEach((w) => w.updateTheme()));

    configureSession(session.defaultSession, false);
    registerIpc();
    initWindowManager();
    initMonitor();
    initLauncher();
    setBeforeSignOut(onSigningOut);
    monitorEvents.on('changed', (status) => {
      for (const w of allWindows()) if (!w.ui.isDestroyed()) w.ui.send('monitor:changed', status);
    });
    monitorEvents.on('reminder', (text: string) => {
      const target = getLastFocused();
      target?.toast(text, 9000);
    });

    // Someone else signed in on this PC: don't show them the previous person's browsing.
    accountEvents.on('switched-user', () => {
      clearPendingActivity();
      clearLauncher();
      clearHistory();
      clearAllBookmarks();
      saveSession([]);
      downloadAction('', 'clear');
      void session.defaultSession.clearCache();
      // Clearing removes cookies; then sign the new person in to the Muvance apps again.
      void session.defaultSession.clearStorageData().then(() => ensureWebSession());
    });

    // Muvance Browser requires a Muvance account: nothing opens until someone is signed in.
    const signedIn = ensureSignedIn();

    const extensionsReady = setupExtensions(session.defaultSession, {
      windowFor,
      windowById,
      lastFocused: getLastFocused,
      openWindow: (urls) => openWindow({ urls }),
    }).catch((err) => console.error('Extensions failed to start', err));
    // Give extensions a moment so restored tabs get their content scripts, but never hold up the window.
    await Promise.race([extensionsReady, new Promise((resolve) => setTimeout(resolve, 1500))]);

    await signedIn;

    const argv = process.argv;
    openStartupWindows([...urlsFromArgs(argv), ...pendingUrls.splice(0)]);
    onSignedIn();
    void refreshApps();

    // After signing out and back in, bring the tabs back.
    accountEvents.on('unlocked', () => {
      openStartupWindows(pendingUrls.splice(0));
      onSignedIn();
      void refreshApps();
    });

    app.setUserTasks([
      {
        program: process.execPath,
        arguments: app.isPackaged ? '--new-window' : `${process.argv[1] ?? '.'} --new-window`,
        iconPath: process.execPath,
        iconIndex: 0,
        title: 'New window',
        description: 'Open a new Muvance Browser window',
      },
    ]);
  });
}
