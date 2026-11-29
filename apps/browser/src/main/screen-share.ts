import {
  BrowserWindow,
  Menu,
  desktopCapturer,
  webContents,
  type MenuItemConstructorOptions,
  type Session,
} from 'electron';

/**
 * getDisplayMedia() support: shows a menu of screens and windows (with thumbnails)
 * so sites like meet.muvance.com can share the screen.
 */
export function setupScreenShare(ses: Session): void {
  ses.setDisplayMediaRequestHandler(
    async (request, callback) => {
      const sources = await desktopCapturer
        .getSources({
          types: ['screen', 'window'],
          thumbnailSize: { width: 160, height: 90 },
          fetchWindowIcons: true,
        })
        .catch(() => []);
      if (sources.length === 0) {
        callback({});
        return;
      }

      const wc = request.frame ? webContents.fromFrame(request.frame) : undefined;
      const parent = (wc && BrowserWindow.fromWebContents(wc)) ?? BrowserWindow.getFocusedWindow();
      let host = 'This site';
      try {
        host = new URL(request.securityOrigin).hostname || host;
      } catch {
        // Keep the generic label.
      }

      let answered = false;
      const choose = (source: Electron.DesktopCapturerSource) => {
        answered = true;
        const isScreen = source.id.startsWith('screen:');
        callback({
          video: source,
          // Windows can capture system sound together with a whole screen.
          ...(request.audioRequested && isScreen && process.platform === 'win32'
            ? { audio: 'loopback' as const }
            : {}),
        });
      };

      const screens = sources.filter((s) => s.id.startsWith('screen:'));
      const windows = sources.filter((s) => s.id.startsWith('window:') && s.name);
      const item = (
        s: Electron.DesktopCapturerSource,
        label: string,
      ): MenuItemConstructorOptions => ({
        label: label.length > 60 ? `${label.slice(0, 57)}…` : label,
        icon: s.thumbnail.isEmpty() ? undefined : s.thumbnail.resize({ width: 64 }),
        click: () => choose(s),
      });
      const template: MenuItemConstructorOptions[] = [
        { label: `${host} wants to share your screen`, enabled: false },
        { type: 'separator' },
        ...screens.map((s, i) =>
          item(s, screens.length > 1 ? `Entire screen ${i + 1}` : 'Entire screen'),
        ),
        ...(windows.length
          ? [{ type: 'separator' as const }, { label: 'Windows', enabled: false }]
          : []),
        ...windows.map((s) => item(s, s.name)),
        { type: 'separator' },
        { label: 'Cancel', click: () => undefined },
      ];

      Menu.buildFromTemplate(template).popup({
        window: parent ?? undefined,
        callback: () => {
          // The click handler runs right after the menu closes; give it a moment.
          setTimeout(() => {
            if (!answered) callback({});
          }, 150);
        },
      });
    },
    { useSystemPicker: false },
  );
}
