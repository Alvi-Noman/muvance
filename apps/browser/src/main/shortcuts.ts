import type { Input } from 'electron';
import type { BrowserCommand } from '../shared/types';

export type Shortcut =
  { command: BrowserCommand } | { selectTab: number } | { selectSpace: number };

/** Chrome-compatible keyboard shortcuts. */
export function shortcutFor(input: Input): Shortcut | null {
  if (input.type !== 'keyDown') return null;
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  const ctrl = input.control;
  const { shift, alt } = input;
  const cmd = (command: BrowserCommand): Shortcut => ({ command });

  if (ctrl && !alt) {
    if (/^[1-8]$/.test(key) && !shift) return { selectTab: Number(key) - 1 };
    if (key === '9' && !shift) return { selectTab: -1 };
    switch (key) {
      case 't':
        return cmd(shift ? 'reopen-closed-tab' : 'new-tab');
      case 'n':
        return cmd(shift ? 'new-private-window' : 'new-window');
      case 'w':
      case 'F4':
        return cmd('close-tab');
      case 'Tab':
        return cmd(shift ? 'previous-tab' : 'next-tab');
      case 'PageDown':
        return cmd('next-tab');
      case 'PageUp':
        return cmd('previous-tab');
      case 'r':
        return cmd(shift ? 'hard-reload' : 'reload');
      case 'F5':
        return cmd('hard-reload');
      case 'l':
        return cmd('focus-address');
      case 'f':
        return cmd(shift ? 'focus-mode' : 'find');
      case 'k':
        return shift ? null : cmd('command-palette');
      case '\\':
        return cmd('toggle-sidebar');
      case '=':
      case '+':
        return cmd('zoom-in');
      case '-':
      case '_':
        return cmd('zoom-out');
      case '0':
        return cmd('zoom-reset');
      case 'd':
        return shift ? null : cmd('bookmark-page');
      case 'b':
        return shift ? cmd('toggle-bookmarks-bar') : null;
      case 'o':
        return shift ? cmd('bookmarks') : null;
      case 'h':
        return cmd('history');
      case 'j':
        return cmd('downloads');
      case 'i':
        return shift ? cmd('devtools') : null;
      case 'p':
        return shift ? null : cmd('print');
      case 's':
        return cmd(shift ? 'split-view' : 'save-page');
      case 'u':
        return cmd('view-source');
      case ',':
        return cmd('settings');
    }
    return null;
  }

  if (alt && !ctrl && !shift && /^[1-9]$/.test(key)) return { selectSpace: Number(key) - 1 };

  if (alt && !ctrl && !shift) {
    if (key === 'ArrowLeft') return cmd('back');
    if (key === 'ArrowRight') return cmd('forward');
    if (key === 'Home') return cmd('home');
    if (key === 'd') return cmd('focus-address');
    return null;
  }

  if (!ctrl && !alt) {
    switch (key) {
      case 'F5':
        return cmd(shift ? 'hard-reload' : 'reload');
      case 'F6':
        return cmd('focus-address');
      case 'F3':
        return cmd('find');
      case 'F11':
        return cmd('fullscreen');
      case 'F12':
        return cmd('devtools');
      case 'BrowserBack':
        return cmd('back');
      case 'BrowserForward':
        return cmd('forward');
    }
  }
  return null;
}
